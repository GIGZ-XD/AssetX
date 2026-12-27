from datetime import datetime, timedelta, timezone
import math
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.ml.demand_prediction import predict_product_demand
from app.models.product import Product
from app.models.purchase import Purchase, PurchaseItem
from app.models.supplier import Supplier


def generate_restock_recommendations(db: Session, business_id: int) -> list[dict]:
    """Generate explainable V3 inventory restocking recommendations for a specific business."""
    forecast = predict_product_demand(db, business_id, horizon_days=7)
    pred_map = {p["product_id"]: p for p in forecast.get("predictions", [])}

    products = (
        db.query(Product)
        .filter(Product.business_id == business_id, Product.is_archived.is_(False))
        .all()
    )
    today = datetime.now(timezone.utc).date()
    recommendations = []

    for product in products:
        pred = pred_map.get(product.id)
        predicted_7d = float(pred["predicted_next_7_days"]) if pred else 0.0

        pending_qty = (
            db.query(func.coalesce(func.sum(PurchaseItem.quantity), 0))
            .join(Purchase, Purchase.id == PurchaseItem.purchase_id)
            .filter(
                Purchase.business_id == business_id,
                PurchaseItem.product_id == product.id,
                Purchase.status == "pending",
            )
            .scalar()
        )
        pending_qty = int(pending_qty or 0)

        lead_time = 3
        if product.supplier_id:
            sup = (
                db.query(Supplier)
                .filter(Supplier.id == product.supplier_id, Supplier.business_id == business_id)
                .first()
            )
            if sup and sup.lead_time_days:
                lead_time = int(sup.lead_time_days)

        effective_stock = int(product.current_stock) + pending_qty
        avg_daily_demand = predicted_7d / 7.0 if predicted_7d > 0 else 0.0
        lead_time_demand = avg_daily_demand * lead_time
        safety_stock = max(float(product.min_stock_threshold), avg_daily_demand * 2.0)
        reorder_point = lead_time_demand + safety_stock

        if avg_daily_demand > 0:
            est_days_remaining = round(effective_stock / avg_daily_demand, 1)
            est_stockout_date = (today + timedelta(days=int(round(est_days_remaining)))).isoformat()
        else:
            est_days_remaining = None
            est_stockout_date = None

        target_cover_qty = predicted_7d * 2.0 + safety_stock
        if product.current_stock == 0 or effective_stock <= product.min_stock_threshold:
            status_label = "Restock immediately"
            suggested_qty = max(
                int(math.ceil(target_cover_qty - effective_stock)),
                int(product.min_stock_threshold),
                1,
            )
            reason = (
                f"Current stock ({product.current_stock}) and effective stock ({effective_stock} incl. {pending_qty} pending) "
                f"are at/below minimum threshold ({product.min_stock_threshold}). "
                f"Reorder point is {reorder_point:.1f} units (lead time {lead_time}d + safety stock {safety_stock:.1f})."
            )
        elif predicted_7d > 0 and effective_stock < max(reorder_point, predicted_7d + lead_time_demand):
            status_label = "Restock soon"
            suggested_qty = max(int(math.ceil(target_cover_qty - effective_stock)), 1)
            days_txt = f"{est_days_remaining:.1f} days" if est_days_remaining is not None else "unknown days"
            reason = (
                f"Effective stock ({effective_stock}) is below reorder point ({reorder_point:.1f} units; "
                f"~{days_txt} of cover at {avg_daily_demand:.2f} units/day with {lead_time}-day supplier lead time)."
            )
        elif predicted_7d > 0:
            status_label = "Stock sufficient"
            suggested_qty = 0
            days_txt = f"{est_days_remaining:.1f} days" if est_days_remaining is not None else "sufficient"
            reason = (
                f"Effective stock ({effective_stock}) exceeds reorder point ({reorder_point:.1f} units) "
                f"and covers ~{days_txt} at {avg_daily_demand:.2f} units/day."
            )
        else:
            status_label = "No immediate action required"
            suggested_qty = 0
            reason = (
                f"Stock ({effective_stock}) is above minimum threshold ({product.min_stock_threshold}) "
                f"with zero predicted 7-day demand."
            )

        est_purchase_cost = round(max(suggested_qty, 0) * float(product.purchase_price), 2)

        recommendations.append(
            {
                "product_id": product.id,
                "product_name": product.name,
                "sku": product.sku,
                "current_stock": int(product.current_stock),
                "min_stock_threshold": int(product.min_stock_threshold),
                "pending_purchase_qty": pending_qty,
                "predicted_7d_demand": round(predicted_7d, 2),
                "average_daily_demand": round(avg_daily_demand, 2),
                "lead_time_days": lead_time,
                "safety_stock": round(safety_stock, 2),
                "reorder_point": round(reorder_point, 2),
                "estimated_days_remaining": est_days_remaining,
                "estimated_stockout_date": est_stockout_date,
                "recommendation": status_label,
                "suggested_order_qty": max(suggested_qty, 0),
                "estimated_purchase_cost": est_purchase_cost,
                "reason": reason,
            }
        )

    priority = {
        "Restock immediately": 0,
        "Restock soon": 1,
        "Stock sufficient": 2,
        "No immediate action required": 3,
    }
    recommendations.sort(key=lambda r: (priority.get(r["recommendation"], 4), -r["predicted_7d_demand"]))
    return recommendations
