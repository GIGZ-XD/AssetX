from datetime import datetime
from decimal import Decimal
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.models.expense import Expense
from app.models.product import Product
from app.models.sale import Sale, SaleItem


def calculate_cogs_and_profit(
    db: Session,
    business_id: int,
    start_date: datetime | None = None,
    end_date: datetime | None = None,
) -> dict:
    """Centralized financial calculation using historical SaleItem.unit_cost when available."""
    q = (
        db.query(
            func.coalesce(func.sum(SaleItem.total_price), 0).label("gross_sales"),
            func.coalesce(
                func.sum(SaleItem.quantity * func.coalesce(SaleItem.unit_cost, Product.purchase_price)),
                0,
            ).label("cogs"),
        )
        .join(Sale, Sale.id == SaleItem.sale_id)
        .join(Product, Product.id == SaleItem.product_id)
        .filter(Sale.business_id == business_id, Sale.status == "completed")
    )
    if start_date:
        q = q.filter(Sale.sale_date >= start_date)
    if end_date:
        q = q.filter(Sale.sale_date <= end_date)
    row = q.first()

    gross_sales = Decimal(str(row.gross_sales or 0)).quantize(Decimal("0.01"))
    cogs = Decimal(str(row.cogs or 0)).quantize(Decimal("0.01"))

    disc_q = db.query(func.coalesce(func.sum(Sale.discount_amount), 0)).filter(
        Sale.business_id == business_id, Sale.status == "completed"
    )
    if start_date:
        disc_q = disc_q.filter(Sale.sale_date >= start_date)
    if end_date:
        disc_q = disc_q.filter(Sale.sale_date <= end_date)
    discounts = Decimal(str(disc_q.scalar() or 0)).quantize(Decimal("0.01"))

    net_sales = (gross_sales - discounts).quantize(Decimal("0.01"))
    gross_profit = (net_sales - cogs).quantize(Decimal("0.01"))
    gp_margin = float((gross_profit / net_sales * 100).quantize(Decimal("0.01"))) if net_sales > 0 else 0.0

    exp_q = db.query(func.coalesce(func.sum(Expense.amount), 0)).filter(
        Expense.business_id == business_id, Expense.is_voided.is_(False)
    )
    if start_date:
        exp_q = exp_q.filter(Expense.expense_date >= start_date)
    if end_date:
        exp_q = exp_q.filter(Expense.expense_date <= end_date)
    operating_expenses = Decimal(str(exp_q.scalar() or 0)).quantize(Decimal("0.01"))

    net_operating_profit = (gross_profit - operating_expenses).quantize(Decimal("0.01"))

    return {
        "gross_sales": gross_sales,
        "discounts": discounts,
        "net_sales_revenue": net_sales,
        "cogs": cogs,
        "gross_profit": gross_profit,
        "gross_profit_margin_pct": gp_margin,
        "operating_expenses": operating_expenses,
        "net_operating_profit": net_operating_profit,
    }
