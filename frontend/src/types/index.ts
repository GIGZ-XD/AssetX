export interface User {
  id: number;
  username: string;
  email: string;
  full_name: string;
  role: 'admin' | 'manager' | 'staff';
  is_active: boolean;
}

export interface Business {
  id: number;
  name: string;
  business_type: string;
  address?: string;
  city?: string;
  description?: string;
  phone?: string;
  email?: string;
  tax_id?: string;
  currency_symbol: string;
  timezone: string;
  default_tax_rate: number;
  operating_hours?: string;
  restocking_preferences?: string;
  ai_instructions?: string;
}

export interface Category {
  id: number;
  name: string;
  description?: string;
}

export interface Supplier {
  id: number;
  name: string;
  contact_person?: string;
  phone?: string;
  email?: string;
  address?: string;
  lead_time_days: number;
  is_active: boolean;
}

export interface Product {
  id: number;
  name: string;
  description?: string;
  sku: string;
  barcode?: string;
  category_id?: number;
  supplier_id?: number;
  purchase_price: number;
  selling_price: number;
  current_stock: number;
  min_stock_threshold: number;
  unit: string;
  is_archived: boolean;
}

export interface InventoryMovement {
  id: number;
  product_id: number;
  movement_type: string;
  quantity_change: number;
  stock_before: number;
  stock_after: number;
  reference_type?: string;
  notes?: string;
  created_at: string;
}

export interface SaleItem {
  id: number;
  product_id: number;
  quantity: number;
  unit_price: number;
  total_price: number;
}

export interface Sale {
  id: number;
  invoice_number: string;
  subtotal: number;
  discount_amount: number;
  tax_amount: number;
  total_amount: number;
  payment_method: string;
  status: string;
  sale_date: string;
  items: SaleItem[];
}

export interface PurchaseItem {
  id: number;
  product_id: number;
  quantity: number;
  unit_cost: number;
  total_cost: number;
}

export interface Purchase {
  id: number;
  reference_number: string;
  supplier_id: number;
  total_amount: number;
  status: string;
  purchase_date: string;
  items: PurchaseItem[];
}

export interface DashboardSummary {
  total_products: number;
  total_stock_quantity: number;
  total_inventory_valuation: number;
  low_stock_count: number;
  out_of_stock_count: number;
  total_sales_count: number;
  total_revenue: number;
  today_revenue: number;
  gross_profit: number;
  average_order_value: number;
}

export interface RevenuePoint {
  date: string;
  revenue: number;
  gross_profit: number;
  sales_count: number;
}

export interface CategorySalesItem {
  category: string;
  revenue: number;
  units_sold: number;
}

export interface StockMovementPoint {
  date: string;
  additions: number;
  reductions: number;
}

export interface PurchaseVsSalesPoint {
  date: string;
  sales_revenue: number;
  purchase_spending: number;
}

export interface ProductPerformanceItem {
  product_id: number;
  name: string;
  sku: string;
  total_sold: number;
  total_revenue: number;
  current_stock: number;
}
