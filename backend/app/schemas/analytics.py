from decimal import Decimal
from pydantic import BaseModel


class DashboardSummary(BaseModel):
    total_products: int
    total_stock_quantity: int
    total_inventory_valuation: Decimal
    low_stock_count: int
    out_of_stock_count: int
    total_sales_count: int
    total_revenue: Decimal
    today_revenue: Decimal


class RevenuePoint(BaseModel):
    date: str
    revenue: Decimal
    sales_count: int


class ProductPerformanceItem(BaseModel):
    product_id: int
    name: str
    sku: str
    total_sold: int
    total_revenue: Decimal
    current_stock: int
