from datetime import datetime
from decimal import Decimal
from pydantic import BaseModel, ConfigDict, Field


class BusinessCreate(BaseModel):
    name: str = Field(min_length=2, max_length=200)
    business_type: str = Field(default="Retail", min_length=2, max_length=100)
    address: str | None = None
    city: str | None = Field(default=None, max_length=120)
    description: str | None = None
    phone: str | None = Field(default=None, max_length=50)
    email: str | None = Field(default=None, max_length=255)
    tax_id: str | None = Field(default=None, max_length=100)
    currency_symbol: str = Field(default="₹", max_length=10)
    timezone: str = Field(default="Asia/Kolkata", max_length=64)
    default_tax_rate: Decimal = Field(default=Decimal("0.00"), ge=0, le=100)
    operating_hours: str | None = Field(default=None, max_length=255)
    restocking_preferences: str | None = None
    ai_instructions: str | None = None


class BusinessUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=200)
    business_type: str | None = Field(default=None, min_length=2, max_length=100)
    address: str | None = None
    city: str | None = Field(default=None, max_length=120)
    description: str | None = None
    phone: str | None = Field(default=None, max_length=50)
    email: str | None = Field(default=None, max_length=255)
    tax_id: str | None = Field(default=None, max_length=100)
    currency_symbol: str | None = Field(default=None, max_length=10)
    timezone: str | None = Field(default=None, max_length=64)
    default_tax_rate: Decimal | None = Field(default=None, ge=0, le=100)
    operating_hours: str | None = Field(default=None, max_length=255)
    restocking_preferences: str | None = None
    ai_instructions: str | None = None


class BusinessOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    business_type: str
    owner_id: int | None = None
    address: str | None = None
    city: str | None = None
    description: str | None = None
    phone: str | None = None
    email: str | None = None
    tax_id: str | None = None
    currency_symbol: str
    timezone: str
    default_tax_rate: Decimal
    operating_hours: str | None = None
    restocking_preferences: str | None = None
    ai_instructions: str | None = None
    created_at: datetime
    updated_at: datetime
