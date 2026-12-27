from datetime import datetime, timedelta, timezone
from decimal import Decimal
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.models.category import Category
from app.models.inventory import InventoryMovement
from app.models.product import Product
from app.models.purchase import Purchase
from app.models.sale import Sale, SaleItem
from app.schemas.analytics import (
    CategorySalesItem,
    DashboardSummary,
    ProductPerformanceItem,
    PurchaseVsSalesPoint,
    RevenuePoint,
    StockMovementPoint,
)


def _resolve_range(start_date: datetime | None, end_date: datetime | None, days: int = 30) -> tuple[datetime, datetime]:
    now = datetime.now(timezone.utc)
    end = end_date if end_date is not None else now
    start = start_date if start_date is not None else (end - timedelta(days=days))
    return start, end


def get_dashboard_summary(
    db: Session,
    business_id: int,
    start_date: datetime | None = None,
    end_date: datetime | None = None,
) -> DashboardSummary:
    products = db.query(Product).filter(Product.business_id == business_id, Product.is_archived.is_(False)).all()
    total_products = len(products)
    total_stock_quantity = sum(p.current_stock for p in products)
    total_inventory_valuation = sum(
        (Decimal(p.current_stock) * p.purchase_price for p in products), Decimal("0.00")
    )
    low_stock_count = sum(1 for p in products if 0 < p.current_stock <= p.min_stock_threshold)
    out_of_stock_count = sum(1 for p in products if p.current_stock == 0)

    sales_q = db.query(Sale).filter(Sale.business_id == business_id, Sale.status == "completed")
    if start_date:
        sales_q = sales_q.filter(Sale.sale_date >= start_date)
    if end_date:
        sales_q = sales_q.filter(Sale.sale_date <= end_date)

    total_sales_count = sales_q.count()
    total_revenue = Decimal(str(sales_q.with_entities(func.coalesce(func.sum(Sale.total_amount), 0)).scalar()))

    # Gross profit = sum(sale_item.total_price - sale_item.quantity * product.purchase_price)
    gp_q = (
        db.query(
            func.coalesce(func.sum(SaleItem.total_price - (SaleItem.quantity * Product.purchase_price)), 0)
        )
        .join(Sale, Sale.id == SaleItem.sale_id)
        .join(Product, Product.id == SaleItem.product_id)
        .filter(Sale.business_id == business_id, Sale.status == "completed")
    )
    if start_date:
        gp_q = gp_q.filter(Sale.sale_date >= start_date)
    if end_date:
        gp_q = gp_q.filter(Sale.sale_date <= end_date)
    gross_profit = Decimal(str(gp_q.scalar() or 0))

    avg_order_value = (total_revenue / total_sales_count) if total_sales_count > 0 else Decimal("0.00")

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
        total_revenue=total_revenue.quantize(Decimal("0.01")),
        today_revenue=Decimal(str(today_revenue)).quantize(Decimal("0.01")),
        gross_profit=gross_profit.quantize(Decimal("0.01")),
        average_order_value=avg_order_value.quantize(Decimal("0.01")),
    )


def get_revenue_series(
    db: Session,
    business_id: int,
    days: int = 30,
    start_date: datetime | None = None,
    end_date: datetime | None = None,
) -> list[RevenuePoint]:
    since, until = _resolve_range(start_date, end_date, days)
    rows = (
        db.query(
            func.date(Sale.sale_date).label("day"),
            func.coalesce(func.sum(SaleItem.total_price), 0).label("rev"),
            func.coalesce(func.sum(SaleItem.total_price - (SaleItem.quantity * Product.purchase_price)), 0).label("gp"),
            func.count(func.distinct(Sale.id)).label("cnt"),
        )
        .join(SaleItem, SaleItem.sale_id == Sale.id)
        .join(Product, Product.id == SaleItem.product_id)
        .filter(
            Sale.business_id == business_id,
            Sale.status == "completed",
            Sale.sale_date >= since,
            Sale.sale_date <= until,
        )
        .group_by(func.date(Sale.sale_date))
        .order_by(func.date(Sale.sale_date).asc())
        .all()
    )
    return [
        RevenuePoint(
            date=str(r.day),
            revenue=Decimal(str(r.rev)).quantize(Decimal("0.01")),
            gross_profit=Decimal(str(r.gp)).quantize(Decimal("0.01")),
            sales_count=int(r.cnt),
        )
        for r in rows
    ]


def get_product_performance(
    db: Session,
    business_id: int,
    limit: int = 10,
    ascending: bool = False,
    start_date: datetime | None = None,
    end_date: datetime | None = None,
) -> list[ProductPerformanceItem]:
    order_expr = (
        func.coalesce(func.sum(SaleItem.quantity), 0).asc()
        if ascending
        else func.coalesce(func.sum(SaleItem.quantity), 0).desc()
    )
    q = (
        db.query(
            Product.id,
            Product.name,
            Product.sku,
            Product.current_stock,
            func.coalesce(func.sum(SaleItem.quantity), 0).label("total_sold"),
            func.coalesce(func.sum(SaleItem.total_price), 0).label("total_revenue"),
        )
        .join(SaleItem, SaleItem.product_id == Product.id)
        .join(Sale, Sale.id == SaleItem.sale_id)
        .filter(
            Product.business_id == business_id,
            Product.is_archived.is_(False),
            Sale.status == "completed",
        )
    )
    if start_date:
        q = q.filter(Sale.sale_date >= start_date)
    if end_date:
        q = q.filter(Sale.sale_date <= end_date)

    rows = q.group_by(Product.id).order_by(order_expr).limit(limit).all()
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


def get_sales_by_category(
    db: Session,
    business_id: int,
    start_date: datetime | None = None,
    end_date: datetime | None = None,
) -> list[CategorySalesItem]:
    since, until = _resolve_range(start_date, end_date, 30)
    rows = (
        db.query(
            func.coalesce(Category.name, "Unassigned").label("cat"),
            func.coalesce(func.sum(SaleItem.total_price), 0).label("rev"),
            func.coalesce(func.sum(SaleItem.quantity), 0).label("units"),
        )
        .join(Product, Product.id == SaleItem.product_id)
        .join(Sale, Sale.id == SaleItem.sale_id)
        .outerjoin(Category, Category.id == Product.category_id)
        .filter(
            Sale.business_id == business_id,
            Sale.status == "completed",
            Sale.sale_date >= since,
            Sale.sale_date <= until,
        )
        .group_by(func.coalesce(Category.name, "Unassigned"))
        .order_by(func.sum(SaleItem.total_price).desc())
        .all()
    )
    return [
        CategorySalesItem(
            category=str(r.cat),
            revenue=Decimal(str(r.rev)).quantize(Decimal("0.01")),
            units_sold=int(r.units),
        )
        for r in rows
    ]


def get_stock_movements_series(
    db: Session,
    business_id: int,
    start_date: datetime | None = None,
    end_date: datetime | None = None,
) -> list[StockMovementPoint]:
    since, until = _resolve_range(start_date, end_date, 30)
    rows = (
        db.query(
            func.date(InventoryMovement.created_at).label("day"),
            InventoryMovement.quantity_change,
        )
        .filter(
            InventoryMovement.business_id == business_id,
            InventoryMovement.created_at >= since,
            InventoryMovement.created_at <= until,
        )
        .order_by(func.date(InventoryMovement.created_at).asc())
        .all()
    )
    agg: dict[str, dict[str, int]] = {}
    for r in rows:
        d = str(r.day)
        if d not in agg:
            agg[d] = {"additions": 0, "reductions": 0}
        if r.quantity_change >= 0:
            agg[d]["additions"] += int(r.quantity_change)
        else:
            agg[d]["reductions"] += abs(int(r.quantity_change))
    return [
        StockMovementPoint(date=d, additions=v["additions"], reductions=v["reductions"])
        for d, v in sorted(agg.items())
    ]


def get_purchases_vs_sales_series(
    db: Session,
    business_id: int,
    start_date: datetime | None = None,
    end_date: datetime | None = None,
) -> list[PurchaseVsSalesPoint]:
    since, until = _resolve_range(start_date, end_date, 30)
    sales_rows = (
        db.query(func.date(Sale.sale_date).label("day"), func.coalesce(func.sum(Sale.total_amount), 0).label("amt"))
        .filter(
            Sale.business_id == business_id,
            Sale.status == "completed",
            Sale.sale_date >= since,
            Sale.sale_date <= until,
        )
        .group_by(func.date(Sale.sale_date))
        .all()
    )
    purch_rows = (
        db.query(func.date(Purchase.purchase_date).label("day"), func.coalesce(func.sum(Purchase.total_amount), 0).label("amt"))
        .filter(
            Purchase.business_id == business_id,
            Purchase.status != "cancelled",
            Purchase.purchase_date >= since,
            Purchase.purchase_date <= until,
        )
        .group_by(func.date(Purchase.purchase_date))
        .all()
    )
    agg: dict[str, dict[str, Decimal]] = {}
    for r in sales_rows:
        d = str(r.day)
        agg.setdefault(d, {"sales": Decimal("0.00"), "purchases": Decimal("0.00")})
        agg[d]["sales"] = Decimal(str(r.amt)).quantize(Decimal("0.01"))
    for r in purch_rows:
        d = str(r.day)
        agg.setdefault(d, {"sales": Decimal("0.00"), "purchases": Decimal("0.00")})
        agg[d]["purchases"] = Decimal(str(r.amt)).quantize(Decimal("0.01"))

    return [
        PurchaseVsSalesPoint(date=d, sales_revenue=v["sales"], purchase_spending=v["purchases"])
        for d, v in sorted(agg.items())
    ]
