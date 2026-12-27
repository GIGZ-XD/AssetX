from typing import Any, Literal
from pydantic import BaseModel, ConfigDict, Field

SUPPORTED_ACTIONS = {
    "search_products",
    "list_products",
    "create_product",
    "update_selling_price",
    "update_purchase_price",
    "update_min_stock_threshold",
    "assign_category",
    "assign_supplier",
    "list_categories",
    "create_category",
    "check_stock",
    "add_stock",
    "deduct_stock",
    "set_stock",
    "record_damaged_stock",
    "low_stock_products",
    "out_of_stock_products",
    "inventory_movement_history",
    "create_sale",
    "sales_history",
    "create_purchase_order",
    "list_purchase_orders",
    "receive_purchase_order",
    "estimate_purchase_cost",
    "create_supplier",
    "list_suppliers",
    "get_revenue",
    "get_gross_profit",
    "get_operating_profit",
    "get_profit_margin",
    "get_expenses",
    "create_expense",
    "top_products",
    "inventory_valuation",
    "get_forecast",
    "get_recommendations",
    "get_model_status",
    "train_model",
    "clarify",
    "unsupported",
}

MUTATING_ACTIONS = {
    "create_product",
    "update_selling_price",
    "update_purchase_price",
    "update_min_stock_threshold",
    "assign_category",
    "assign_supplier",
    "create_category",
    "add_stock",
    "deduct_stock",
    "set_stock",
    "record_damaged_stock",
    "create_sale",
    "create_purchase_order",
    "receive_purchase_order",
    "create_supplier",
    "create_expense",
    "train_model",
}


class IntentPayload(BaseModel):
    model_config = ConfigDict(extra="forbid")

    action: Literal[
        "search_products",
        "list_products",
        "create_product",
        "update_selling_price",
        "update_purchase_price",
        "update_min_stock_threshold",
        "assign_category",
        "assign_supplier",
        "list_categories",
        "create_category",
        "check_stock",
        "add_stock",
        "deduct_stock",
        "set_stock",
        "record_damaged_stock",
        "low_stock_products",
        "out_of_stock_products",
        "inventory_movement_history",
        "create_sale",
        "sales_history",
        "create_purchase_order",
        "list_purchase_orders",
        "receive_purchase_order",
        "estimate_purchase_cost",
        "create_supplier",
        "list_suppliers",
        "get_revenue",
        "get_gross_profit",
        "get_operating_profit",
        "get_profit_margin",
        "get_expenses",
        "create_expense",
        "top_products",
        "inventory_valuation",
        "get_forecast",
        "get_recommendations",
        "get_model_status",
        "train_model",
        "clarify",
        "unsupported",
    ]
    parameters: dict[str, Any] = Field(default_factory=dict)


class ChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=2000)


class ActionConfirmRequest(BaseModel):
    action_id: str
    override_params: dict[str, Any] | None = None
