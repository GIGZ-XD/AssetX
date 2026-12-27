from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session

from app.core.business_context import get_active_business
from app.database.connection import get_db
from app.models.business import Business
from app.schemas.supplier import SupplierCreate, SupplierOut, SupplierUpdate
from app.services import supplier_service

router = APIRouter(prefix="/suppliers", tags=["Suppliers"])


@router.get("", response_model=list[SupplierOut])
def list_suppliers(
    search: str | None = None,
    active_only: bool = False,
    db: Session = Depends(get_db),
    biz: Business = Depends(get_active_business),
):
    return supplier_service.list_suppliers(db, biz.id, search=search, active_only=active_only)


@router.post("", response_model=SupplierOut, status_code=status.HTTP_201_CREATED)
def create_supplier(
    payload: SupplierCreate,
    db: Session = Depends(get_db),
    biz: Business = Depends(get_active_business),
):
    return supplier_service.create_supplier(db, biz.id, payload)


@router.get("/{supplier_id}", response_model=SupplierOut)
def get_supplier(
    supplier_id: int,
    db: Session = Depends(get_db),
    biz: Business = Depends(get_active_business),
):
    return supplier_service.get_supplier(db, biz.id, supplier_id)


@router.put("/{supplier_id}", response_model=SupplierOut)
def update_supplier(
    supplier_id: int,
    payload: SupplierUpdate,
    db: Session = Depends(get_db),
    biz: Business = Depends(get_active_business),
):
    return supplier_service.update_supplier(db, biz.id, supplier_id, payload)
