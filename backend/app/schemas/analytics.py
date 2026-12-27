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
    gross_profit: Decimal
    average_order_value: Decimal


class RevenuePoint(BaseModel):
    date: str
    revenue: Decimal
    gross_profit: Decimal
    sales_count: int


class ProductPerformanceItem(BaseModel):
    product_id: int
    name: str
    sku: str
    total_sold: int
    total_revenue: Decimal
    current_stock: int


class CategorySalesItem(BaseModel):
    category: str
    revenue: Decimal
    units_sold: int


class StockMovementPoint(BaseModel):
    date: str
    additions: int
    reductions: int


class PurchaseVsSalesPoint(BaseModel):
    date: str
    sales_revenue: Decimal
    purchase_spending: Decimal
