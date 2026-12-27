from datetime import datetime
from decimal import Decimal
from pydantic import BaseModel, ConfigDict, Field


class ExpenseCreate(BaseModel):
    expense_date: datetime | None = None
    category: str = Field(min_length=2, max_length=64)
    description: str = Field(min_length=2, max_length=255)
    amount: Decimal = Field(gt=0)
    payment_method: str = Field(default="cash", pattern="^(cash|card|upi|bank_transfer)$")
    related_sale_id: int | None = None
    reference_number: str | None = Field(default=None, max_length=64)
    notes: str | None = None


class ExpenseUpdate(BaseModel):
    expense_date: datetime | None = None
    category: str | None = Field(default=None, min_length=2, max_length=64)
    description: str | None = Field(default=None, min_length=2, max_length=255)
    amount: Decimal | None = Field(default=None, gt=0)
    payment_method: str | None = Field(default=None, pattern="^(cash|card|upi|bank_transfer)$")
    notes: str | None = None


class ExpenseOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    business_id: int
    expense_date: datetime
    category: str
    description: str
    amount: Decimal
    payment_method: str
    related_sale_id: int | None
    reference_number: str | None
    notes: str | None
    is_voided: bool
    created_at: datetime
