from datetime import datetime
from decimal import Decimal
from pydantic import BaseModel, ConfigDict, Field


class SaleItemCreate(BaseModel):
    product_id: int
    quantity: int = Field(gt=0)
    unit_price: Decimal | None = Field(default=None, ge=0)


class SaleCreate(BaseModel):
    customer_id: int | None = None
    items: list[SaleItemCreate] = Field(min_length=1)
    discount_amount: Decimal = Field(default=Decimal("0.00"), ge=0)
    tax_rate: Decimal | None = Field(default=None, ge=0, le=100)
    payment_method: str = Field(default="cash", pattern="^(cash|card|upi|bank_transfer)$")
    notes: str | None = None


class SaleReturnRequest(BaseModel):
    product_id: int
    quantity: int = Field(gt=0)
    reason: str | None = None


class SaleItemOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    product_id: int
    quantity: int
    unit_price: Decimal
    total_price: Decimal


class SaleOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    invoice_number: str
    customer_id: int | None
    user_id: int | None
    subtotal: Decimal
    discount_amount: Decimal
    tax_amount: Decimal
    total_amount: Decimal
    payment_method: str
    status: str
    notes: str | None
    sale_date: datetime
    items: list[SaleItemOut]
