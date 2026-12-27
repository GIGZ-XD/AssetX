from datetime import datetime, timedelta, timezone
from decimal import Decimal
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.models.product import Product
from app.models.sale import Sale, SaleItem
from app.schemas.analytics import DashboardSummary, ProductPerformanceItem, RevenuePoint


def get_dashboard_summary(db: Session, business_id: int) -> DashboardSummary:
    products = db.query(Product).filter(Product.business_id == business_id, Product.is_archived.is_(False)).all()
    total_products = len(products)
    total_stock_quantity = sum(p.current_stock for p in products)
    total_inventory_valuation = sum(
        (Decimal(p.current_stock) * p.purchase_price for p in products), Decimal("0.00")
    )
    low_stock_count = sum(1 for p in products if 0 < p.current_stock <= p.min_stock_threshold)
    out_of_stock_count = sum(1 for p in products if p.current_stock == 0)

    completed_sales = db.query(Sale).filter(Sale.business_id == business_id, Sale.status == "completed")
    total_sales_count = completed_sales.count()
    total_revenue = (
        db.query(func.coalesce(func.sum(Sale.total_amount), 0))
        .filter(Sale.business_id == business_id, Sale.status == "completed")
        .scalar()
    )

    today_start = datetime.now(timezone.utc).replace(hour=0, minute=0, second=0, microsecond=0)
    today_revenue = (
        db.query(func.coalesce(func.sum(Sale.total_amount), 0))
        .filter(Sale.business_id == business_id, Sale.status == "completed", Sale.sale_date >= today_start)
        .scalar()
    )

    return DashboardSummary(
        total_products=total_products,
        total_stock_quantity=total_stock_quantity,
        total_inventory_valuation=Decimal(str(total_inventory_valuation)).quantize(Decimal("0.01")),
        low_stock_count=low_stock_count,
        out_of_stock_count=out_of_stock_count,
        total_sales_count=total_sales_count,
        total_revenue=Decimal(str(total_revenue)).quantize(Decimal("0.01")),
        today_revenue=Decimal(str(today_revenue)).quantize(Decimal("0.01")),
    )


def get_revenue_series(db: Session, business_id: int, days: int = 30) -> list[RevenuePoint]:
    since = datetime.now(timezone.utc) - timedelta(days=days)
    rows = (
        db.query(
            func.date(Sale.sale_date).label("day"),
            func.coalesce(func.sum(Sale.total_amount), 0).label("rev"),
            func.count(Sale.id).label("cnt"),
        )
        .filter(Sale.business_id == business_id, Sale.status == "completed", Sale.sale_date >= since)
        .group_by(func.date(Sale.sale_date))
        .order_by(func.date(Sale.sale_date).asc())
        .all()
    )
    return [
        RevenuePoint(
            date=str(r.day),
            revenue=Decimal(str(r.rev)).quantize(Decimal("0.01")),
            sales_count=int(r.cnt),
        )
        for r in rows
    ]


def get_product_performance(db: Session, business_id: int, limit: int = 10, ascending: bool = False) -> list[ProductPerformanceItem]:
    order_expr = func.coalesce(func.sum(SaleItem.quantity), 0).asc() if ascending else func.coalesce(func.sum(SaleItem.quantity), 0).desc()
    rows = (
        db.query(
            Product.id,
            Product.name,
            Product.sku,
            Product.current_stock,
            func.coalesce(func.sum(SaleItem.quantity), 0).label("total_sold"),
            func.coalesce(func.sum(SaleItem.total_price), 0).label("total_revenue"),
        )
        .outerjoin(SaleItem, SaleItem.product_id == Product.id)
        .filter(Product.business_id == business_id, Product.is_archived.is_(False))
        .group_by(Product.id)
        .order_by(order_expr)
        .limit(limit)
        .all()
    )
    return [
        ProductPerformanceItem(
            product_id=r.id,
            name=r.name,
            sku=r.sku,
            total_sold=int(r.total_sold),
            total_revenue=Decimal(str(r.total_revenue)).quantize(Decimal("0.01")),
            current_stock=r.current_stock,
        )
        for r in rows
    ]
