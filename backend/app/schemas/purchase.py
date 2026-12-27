from datetime import datetime
from decimal import Decimal
from pydantic import BaseModel, ConfigDict, Field


class PurchaseItemCreate(BaseModel):
    product_id: int
    quantity: int = Field(gt=0)
    unit_cost: Decimal = Field(ge=0)


class PurchaseCreate(BaseModel):
    supplier_id: int
    items: list[PurchaseItemCreate] = Field(min_length=1)
    status: str = Field(default="received", pattern="^(pending|received)$")
    notes: str | None = None


class PurchaseItemOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    product_id: int
    quantity: int
    unit_cost: Decimal
    total_cost: Decimal


class PurchaseOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    reference_number: str
    supplier_id: int
    user_id: int | None
    total_amount: Decimal
    status: str
    notes: str | None
    purchase_date: datetime
    items: list[PurchaseItemOut]
