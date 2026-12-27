from sqlalchemy import func
from sqlalchemy.orm import Session

from app.ml.demand_prediction import predict_product_demand
from app.models.product import Product
from app.models.purchase import Purchase, PurchaseItem
from app.models.supplier import Supplier


def generate_restock_recommendations(db: Session, business_id: int) -> list[dict]:
    """Generate explainable inventory restocking recommendations for a specific business."""
    forecast = predict_product_demand(db, business_id, horizon_days=7)
    pred_map = {p["product_id"]: p for p in forecast.get("predictions", [])}

    products = db.query(Product).filter(Product.business_id == business_id, Product.is_archived.is_(False)).all()
    recommendations = []

    for product in products:
        pred = pred_map.get(product.id)
        predicted_7d = pred["predicted_next_7_days"] if pred else 0.0

        pending_qty = (
            db.query(func.coalesce(func.sum(PurchaseItem.quantity), 0))
            .join(Purchase, Purchase.id == PurchaseItem.purchase_id)
            .filter(PurchaseItem.product_id == product.id, Purchase.status == "pending")
            .scalar()
        )
        pending_qty = int(pending_qty or 0)

        lead_time = 3
        if product.supplier_id:
            sup = db.query(Supplier).filter(Supplier.id == product.supplier_id).first()
            if sup:
                lead_time = sup.lead_time_days

        effective_stock = product.current_stock + pending_qty
        daily_velocity = predicted_7d / 7.0 if predicted_7d > 0 else 0.0
        lead_time_demand = daily_velocity * lead_time

        if product.current_stock == 0 or effective_stock <= product.min_stock_threshold:
            status_label = "Restock immediately"
            suggested_qty = max(int(round(predicted_7d * 2 + product.min_stock_threshold - effective_stock)), product.min_stock_threshold)
            reason = f"Current stock ({product.current_stock}) is at or below minimum threshold ({product.min_stock_threshold})."
        elif predicted_7d > 0 and effective_stock < (predicted_7d + lead_time_demand):
            status_label = "Restock soon"
            suggested_qty = max(int(round(predicted_7d * 2 - effective_stock)), 1)
            reason = f"Predicted 7-day demand ({predicted_7d:.1f}) plus {lead_time}-day supplier lead time exceeds effective stock ({effective_stock})."
        elif predicted_7d > 0:
            status_label = "Stock sufficient"
            suggested_qty = 0
            reason = f"Effective stock ({effective_stock}) covers predicted 7-day demand ({predicted_7d:.1f})."
        else:
            status_label = "No immediate action required"
            suggested_qty = 0
            reason = "Stock is above minimum threshold with no immediate demand spike."

        recommendations.append(
            {
                "product_id": product.id,
                "product_name": product.name,
                "sku": product.sku,
                "current_stock": product.current_stock,
                "min_stock_threshold": product.min_stock_threshold,
                "pending_purchase_qty": pending_qty,
                "predicted_7d_demand": round(predicted_7d, 2),
                "recommendation": status_label,
                "suggested_order_qty": max(suggested_qty, 0),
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
