from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session

from app.core.business_context import get_active_business
from app.core.dependencies import get_current_user
from app.database.connection import get_db
from app.models.business import Business
from app.models.user import User
from app.schemas.product import CategoryCreate, CategoryOut, ProductCreate, ProductOut, ProductUpdate
from app.services import product_service

router = APIRouter(prefix="/products", tags=["Products & Categories"])


@router.get("/categories", response_model=list[CategoryOut])
def list_categories(db: Session = Depends(get_db), biz: Business = Depends(get_active_business)):
    return product_service.list_categories(db, biz.id)


@router.post("/categories", response_model=CategoryOut, status_code=status.HTTP_201_CREATED)
def create_category(
    payload: CategoryCreate,
    db: Session = Depends(get_db),
    biz: Business = Depends(get_active_business),
):
    return product_service.create_category(db, biz.id, payload)


@router.get("", response_model=list[ProductOut])
def list_products(
    search: str | None = None,
    category_id: int | None = None,
    supplier_id: int | None = None,
    low_stock_only: bool = False,
    include_archived: bool = False,
    db: Session = Depends(get_db),
    biz: Business = Depends(get_active_business),
):
    return product_service.list_products(
        db,
        biz.id,
        search=search,
        category_id=category_id,
        supplier_id=supplier_id,
        low_stock_only=low_stock_only,
        include_archived=include_archived,
    )


@router.post("", response_model=ProductOut, status_code=status.HTTP_201_CREATED)
def create_product(
    payload: ProductCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    biz: Business = Depends(get_active_business),
):
    return product_service.create_product(db, biz.id, payload, user_id=current_user.id)


@router.get("/{product_id}", response_model=ProductOut)
def get_product(
    product_id: int,
    db: Session = Depends(get_db),
    biz: Business = Depends(get_active_business),
):
    return product_service.get_product(db, biz.id, product_id)


@router.put("/{product_id}", response_model=ProductOut)
def update_product(
    product_id: int,
    payload: ProductUpdate,
    db: Session = Depends(get_db),
    biz: Business = Depends(get_active_business),
):
    return product_service.update_product(db, biz.id, product_id, payload)


@router.delete("/{product_id}", response_model=ProductOut)
def archive_product(
    product_id: int,
    db: Session = Depends(get_db),
    biz: Business = Depends(get_active_business),
):
    return product_service.archive_product(db, biz.id, product_id)
