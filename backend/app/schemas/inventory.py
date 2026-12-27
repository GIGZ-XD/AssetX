from datetime import datetime
from pydantic import BaseModel, ConfigDict, Field


class StockAdjustmentRequest(BaseModel):
    product_id: int
    movement_type: str = Field(pattern="^(addition|reduction|adjustment|damaged)$")
    quantity: int = Field(gt=0)
    notes: str | None = None


class InventoryMovementOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    product_id: int
    movement_type: str
    quantity_change: int
    stock_before: int
    stock_after: int
    reference_type: str | None
    reference_id: int | None
    notes: str | None
    created_by: int | None
    created_at: datetime
