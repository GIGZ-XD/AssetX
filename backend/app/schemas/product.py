from datetime import datetime
from decimal import Decimal
from pydantic import BaseModel, ConfigDict, Field


class CategoryCreate(BaseModel):
    name: str = Field(min_length=2, max_length=100)
    description: str | None = None


class CategoryOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    description: str | None
    created_at: datetime


class ProductCreate(BaseModel):
    name: str = Field(min_length=1, max_length=200)
    description: str | None = None
    sku: str = Field(min_length=1, max_length=64)
    barcode: str | None = Field(default=None, max_length=64)
    category_id: int | None = None
    supplier_id: int | None = None
    purchase_price: Decimal = Field(ge=0)
    selling_price: Decimal = Field(ge=0)
    current_stock: int = Field(default=0, ge=0)
    min_stock_threshold: int = Field(default=5, ge=0)
    unit: str = Field(default="pcs", max_length=32)


class ProductUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=200)
    description: str | None = None
    sku: str | None = Field(default=None, min_length=1, max_length=64)
    barcode: str | None = Field(default=None, max_length=64)
    category_id: int | None = None
    supplier_id: int | None = None
    purchase_price: Decimal | None = Field(default=None, ge=0)
    selling_price: Decimal | None = Field(default=None, ge=0)
    min_stock_threshold: int | None = Field(default=None, ge=0)
    unit: str | None = Field(default=None, max_length=32)
    is_archived: bool | None = None


class ProductOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    description: str | None
    sku: str
    barcode: str | None
    category_id: int | None
    supplier_id: int | None
    purchase_price: Decimal
    selling_price: Decimal
    current_stock: int
    min_stock_threshold: int
    unit: str
    is_archived: bool
    created_at: datetime
    updated_at: datetime
