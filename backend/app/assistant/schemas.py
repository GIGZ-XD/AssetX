from typing import Any, Literal
from pydantic import BaseModel, ConfigDict, Field

SUPPORTED_ACTIONS = {
    "search_products",
    "list_products",
    "create_product",
    "create_category",
    "check_stock",
    "add_stock",
    "deduct_stock",
    "low_stock_products",
    "create_sale",
    "sales_history",
    "create_supplier",
    "get_revenue",
    "top_products",
    "inventory_valuation",
    "get_forecast",
    "get_recommendations",
    "train_model",
    "clarify",
}

MUTATING_ACTIONS = {
    "create_product",
    "create_category",
    "add_stock",
    "deduct_stock",
    "create_sale",
    "create_supplier",
    "train_model",
}


class IntentPayload(BaseModel):
    model_config = ConfigDict(extra="forbid")

    action: Literal[
        "search_products",
        "list_products",
        "create_product",
        "create_category",
        "check_stock",
        "add_stock",
        "deduct_stock",
        "low_stock_products",
        "create_sale",
        "sales_history",
        "create_supplier",
        "get_revenue",
        "top_products",
        "inventory_valuation",
        "get_forecast",
        "get_recommendations",
        "train_model",
        "clarify",
    ]
    parameters: dict[str, Any] = Field(default_factory=dict)


class ChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=2000)


class ActionConfirmRequest(BaseModel):
    action_id: str
