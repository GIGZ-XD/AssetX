from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session

from app.core.business_context import get_active_business
from app.core.dependencies import get_current_user
from app.database.connection import get_db
from app.models.business import Business
from app.models.user import User
from app.schemas.inventory import InventoryMovementOut, StockAdjustmentRequest
from app.services import inventory_service

router = APIRouter(prefix="/inventory", tags=["Inventory"])


@router.get("/movements", response_model=list[InventoryMovementOut])
def list_movements(
    product_id: int | None = None,
    movement_type: str | None = None,
    limit: int = 100,
    db: Session = Depends(get_db),
    biz: Business = Depends(get_active_business),
):
    return inventory_service.list_movements(db, biz.id, product_id=product_id, movement_type=movement_type, limit=limit)


@router.post("/adjust", response_model=InventoryMovementOut, status_code=status.HTTP_201_CREATED)
def adjust_stock(
    payload: StockAdjustmentRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    biz: Business = Depends(get_active_business),
):
    return inventory_service.adjust_stock(db, biz.id, payload, user_id=current_user.id)
