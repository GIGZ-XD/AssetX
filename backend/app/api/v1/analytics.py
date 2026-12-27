from datetime import datetime
from fastapi import APIRouter, Depends
from fastapi.responses import Response
from sqlalchemy.orm import Session

from app.core.business_context import get_active_business
from app.database.connection import get_db
from app.models.business import Business
from app.models.product import Product
from app.models.sale import Sale
from app.schemas.analytics import (
    CategorySalesItem,
    DashboardSummary,
    ProductPerformanceItem,
    PurchaseVsSalesPoint,
    RevenuePoint,
    StockMovementPoint,
)
from app.services import analytics_service
from app.utils.csv_export import generate_csv_bytes
from app.utils.pdf_export import generate_pdf_bytes

router = APIRouter(prefix="/analytics", tags=["Analytics & Reports"])


@router.get("/dashboard", response_model=DashboardSummary)
def get_dashboard(
    start_date: datetime | None = None,
    end_date: datetime | None = None,
    db: Session = Depends(get_db),
    biz: Business = Depends(get_active_business),
):
    return analytics_service.get_dashboard_summary(db, biz.id, start_date=start_date, end_date=end_date)


@router.get("/revenue", response_model=list[RevenuePoint])
def get_revenue_series(
    days: int = 30,
    start_date: datetime | None = None,
    end_date: datetime | None = None,
    db: Session = Depends(get_db),
    biz: Business = Depends(get_active_business),
):
    return analytics_service.get_revenue_series(db, biz.id, days=days, start_date=start_date, end_date=end_date)


@router.get("/top-products", response_model=list[ProductPerformanceItem])
def get_top_products(
    limit: int = 10,
    start_date: datetime | None = None,
    end_date: datetime | None = None,
    db: Session = Depends(get_db),
    biz: Business = Depends(get_active_business),
):
    return analytics_service.get_product_performance(
        db, biz.id, limit=limit, ascending=False, start_date=start_date, end_date=end_date
    )


@router.get("/slow-products", response_model=list[ProductPerformanceItem])
def get_slow_products(
    limit: int = 10,
    start_date: datetime | None = None,
    end_date: datetime | None = None,
    db: Session = Depends(get_db),
    biz: Business = Depends(get_active_business),
):
    return analytics_service.get_product_performance(
        db, biz.id, limit=limit, ascending=True, start_date=start_date, end_date=end_date
    )


@router.get("/sales-by-category", response_model=list[CategorySalesItem])
def get_sales_by_category(
    start_date: datetime | None = None,
    end_date: datetime | None = None,
    db: Session = Depends(get_db),
    biz: Business = Depends(get_active_business),
):
    return analytics_service.get_sales_by_category(db, biz.id, start_date=start_date, end_date=end_date)


@router.get("/stock-movements", response_model=list[StockMovementPoint])
def get_stock_movements(
    start_date: datetime | None = None,
    end_date: datetime | None = None,
    db: Session = Depends(get_db),
    biz: Business = Depends(get_active_business),
):
    return analytics_service.get_stock_movements_series(db, biz.id, start_date=start_date, end_date=end_date)


@router.get("/purchases-vs-sales", response_model=list[PurchaseVsSalesPoint])
def get_purchases_vs_sales(
    start_date: datetime | None = None,
    end_date: datetime | None = None,
    db: Session = Depends(get_db),
    biz: Business = Depends(get_active_business),
):
    return analytics_service.get_purchases_vs_sales_series(db, biz.id, start_date=start_date, end_date=end_date)


@router.get("/export/inventory")
def export_inventory(
    format: str = "csv",
    db: Session = Depends(get_db),
    biz: Business = Depends(get_active_business),
):
    products = (
        db.query(Product)
        .filter(Product.business_id == biz.id, Product.is_archived.is_(False))
        .order_by(Product.name.asc())
        .all()
    )
    headers = ["ID", "Name", "SKU", "Stock", "Min Threshold", "Purchase Price", "Selling Price"]
    rows = [
        [p.id, p.name, p.sku, p.current_stock, p.min_stock_threshold, str(p.purchase_price), str(p.selling_price)]
        for p in products
    ]
    if format == "pdf":
        content = generate_pdf_bytes(f"{biz.name} — Inventory Report", headers, rows)
        return Response(
            content=content,
            media_type="application/pdf",
            headers={"Content-Disposition": "attachment; filename=inventory_report.pdf"},
        )
    content = generate_csv_bytes(headers, rows)
    return Response(
        content=content,
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=inventory_report.csv"},
    )


@router.get("/export/sales")
def export_sales(
    format: str = "csv",
    db: Session = Depends(get_db),
    biz: Business = Depends(get_active_business),
):
    sales = db.query(Sale).filter(Sale.business_id == biz.id).order_by(Sale.sale_date.desc()).limit(500).all()
    headers = ["Invoice", "Date", "Subtotal", "Discount", "Tax", "Total", "Payment", "Status"]
    rows = [
        [
            s.invoice_number,
            s.sale_date.strftime("%Y-%m-%d %H:%M"),
            str(s.subtotal),
            str(s.discount_amount),
            str(s.tax_amount),
            str(s.total_amount),
            s.payment_method,
            s.status,
        ]
        for s in sales
    ]
    if format == "pdf":
        content = generate_pdf_bytes(f"{biz.name} — Sales Report", headers, rows)
        return Response(
            content=content,
            media_type="application/pdf",
            headers={"Content-Disposition": "attachment; filename=sales_report.pdf"},
        )
    content = generate_csv_bytes(headers, rows)
    return Response(
        content=content,
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=sales_report.csv"},
    )
