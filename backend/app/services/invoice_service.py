from decimal import Decimal
from fastapi import HTTPException, status
from sqlalchemy.orm import Session, joinedload

from app.models.business import Business
from app.models.product import Product
from app.models.sale import Sale


def _get_sale_for_business(db: Session, business_id: int, sale_id: int) -> tuple[Sale, Business]:
    sale = (
        db.query(Sale)
        .options(joinedload(Sale.items))
        .filter(Sale.id == sale_id, Sale.business_id == business_id)
        .first()
    )
    if not sale:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Sale not found for this business")
    biz = db.query(Business).filter(Business.id == business_id).first()
    return sale, biz


def get_customer_receipt_data(db: Session, business_id: int, sale_id: int) -> dict:
    """Return strictly customer-facing receipt data (no costs, profits, margins, or internal notes)."""
    sale, biz = _get_sale_for_business(db, business_id, sale_id)
    prod_ids = [i.product_id for i in sale.items]
    prods = {p.id: p for p in db.query(Product).filter(Product.id.in_(prod_ids)).all()} if prod_ids else {}

    items = []
    for idx, item in enumerate(sale.items, start=1):
        p = prods.get(item.product_id)
        items.append({
            "sr": idx,
            "product_name": p.name if p else f"Product #{item.product_id}",
            "quantity": item.quantity,
            "unit": p.unit if p else "pcs",
            "unit_price": float(item.unit_price),
            "line_total": float(item.total_price),
        })

    return {
        "document_type": "CUSTOMER_RECEIPT",
        "business": {
            "name": biz.name if biz else "AssetX Store",
            "address": biz.address if biz else None,
            "phone": biz.phone if biz else None,
            "email": biz.email if biz else None,
            "tax_id": biz.tax_id if biz else None,
            "currency_symbol": biz.currency_symbol if biz else "₹",
        },
        "invoice_number": sale.invoice_number,
        "sale_date": sale.sale_date.isoformat(),
        "payment_method": sale.payment_method,
        "status": sale.status,
        "items": items,
        "subtotal": float(sale.subtotal),
        "discount_amount": float(sale.discount_amount),
        "tax_amount": float(sale.tax_amount),
        "total_amount": float(sale.total_amount),
    }


def get_owner_invoice_data(db: Session, business_id: int, sale_id: int) -> dict:
    """Return confidential internal profitability statement for authorized owners/managers."""
    sale, biz = _get_sale_for_business(db, business_id, sale_id)
    prod_ids = [i.product_id for i in sale.items]
    prods = {p.id: p for p in db.query(Product).filter(Product.id.in_(prod_ids)).all()} if prod_ids else {}

    items = []
    total_cogs = Decimal("0.00")
    has_estimated_cost = False

    for idx, item in enumerate(sale.items, start=1):
        p = prods.get(item.product_id)
        if item.unit_cost is not None:
            u_cost = item.unit_cost
            cost_source = "recorded"
        else:
            u_cost = p.purchase_price if p else Decimal("0.00")
            cost_source = "estimated"
            has_estimated_cost = True

        line_cost = (u_cost * item.quantity).quantize(Decimal("0.01"))
        line_rev = item.total_price
        line_gp = (line_rev - line_cost).quantize(Decimal("0.01"))
        margin_pct = float((line_gp / line_rev * 100).quantize(Decimal("0.01"))) if line_rev > 0 else 0.0
        total_cogs += line_cost

        items.append({
            "sr": idx,
            "product_name": p.name if p else f"Product #{item.product_id}",
            "sku": p.sku if p else "-",
            "quantity": item.quantity,
            "unit_cost": float(u_cost),
            "cost_source": cost_source,
            "unit_price": float(item.unit_price),
            "total_cost": float(line_cost),
            "total_sales": float(line_rev),
            "gross_profit": float(line_gp),
            "margin_pct": margin_pct,
        })

    net_sales = (sale.subtotal - sale.discount_amount).quantize(Decimal("0.01"))
    gross_profit = (net_sales - total_cogs).quantize(Decimal("0.01"))
    gp_margin = float((gross_profit / net_sales * 100).quantize(Decimal("0.01"))) if net_sales > 0 else 0.0

    return {
        "document_type": "INTERNAL_OWNER_INVOICE",
        "title": "Internal Sales & Profitability Statement",
        "classification": "CONFIDENTIAL — INTERNAL BUSINESS USE ONLY",
        "business": {
            "name": biz.name if biz else "AssetX Store",
            "address": biz.address if biz else None,
            "currency_symbol": biz.currency_symbol if biz else "₹",
        },
        "invoice_number": sale.invoice_number,
        "sale_date": sale.sale_date.isoformat(),
        "payment_method": sale.payment_method,
        "status": sale.status,
        "has_estimated_cost": has_estimated_cost,
        "items": items,
        "summary": {
            "gross_sales": float(sale.subtotal),
            "discounts": float(sale.discount_amount),
            "net_sales_revenue": float(net_sales),
            "tax_collected": float(sale.tax_amount),
            "total_cogs": float(total_cogs),
            "gross_profit": float(gross_profit),
            "gross_profit_margin_pct": gp_margin,
        },
    }
