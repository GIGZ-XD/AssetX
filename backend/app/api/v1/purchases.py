from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session

from app.core.business_context import get_active_business
from app.core.dependencies import get_current_user
from app.database.connection import get_db
from app.models.business import Business
from app.models.user import User
from app.schemas.purchase import PurchaseCreate, PurchaseOut
from app.services import purchase_service

router = APIRouter(prefix="/purchases", tags=["Purchases"])


@router.get("", response_model=list[PurchaseOut])
def list_purchases(
    supplier_id: int | None = None,
    limit: int = 100,
    db: Session = Depends(get_db),
    biz: Business = Depends(get_active_business),
):
    return purchase_service.list_purchases(db, biz.id, supplier_id=supplier_id, limit=limit)


@router.post("", response_model=PurchaseOut, status_code=status.HTTP_201_CREATED)
def create_purchase(
    payload: PurchaseCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    biz: Business = Depends(get_active_business),
):
    return purchase_service.create_purchase(db, biz.id, payload, user_id=current_user.id)


@router.post("/{purchase_id}/receive", response_model=PurchaseOut)
def receive_purchase(
    purchase_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    biz: Business = Depends(get_active_business),
):
    return purchase_service.receive_purchase(db, biz.id, purchase_id, user_id=current_user.id)
