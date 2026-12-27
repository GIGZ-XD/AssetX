from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.models.supplier import Supplier
from app.schemas.supplier import SupplierCreate, SupplierUpdate


def list_suppliers(db: Session, business_id: int, search: str | None = None, active_only: bool = False) -> list[Supplier]:
    query = db.query(Supplier).filter(Supplier.business_id == business_id)
    if active_only:
        query = query.filter(Supplier.is_active.is_(True))
    if search:
        pattern = f"%{search}%"
        query = query.filter(Supplier.name.ilike(pattern) | Supplier.contact_person.ilike(pattern))
    return query.order_by(Supplier.name.asc()).all()


def get_supplier(db: Session, business_id: int, supplier_id: int) -> Supplier:
    supplier = db.query(Supplier).filter(Supplier.id == supplier_id, Supplier.business_id == business_id).first()
    if not supplier:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Supplier not found")
    return supplier


def create_supplier(db: Session, business_id: int, payload: SupplierCreate) -> Supplier:
    supplier = Supplier(**payload.model_dump(), business_id=business_id)
    db.add(supplier)
    db.commit()
    db.refresh(supplier)
    return supplier


def update_supplier(db: Session, business_id: int, supplier_id: int, payload: SupplierUpdate) -> Supplier:
    supplier = get_supplier(db, business_id, supplier_id)
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(supplier, field, value)
    db.commit()
    db.refresh(supplier)
    return supplier
