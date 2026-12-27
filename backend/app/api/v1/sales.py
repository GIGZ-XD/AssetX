from datetime import datetime
from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session

from app.core.business_context import get_active_business
from app.core.dependencies import get_current_user
from app.database.connection import get_db
from app.models.business import Business
from app.models.user import User
from app.schemas.sale import SaleCreate, SaleOut, SaleReturnRequest
from app.services import sales_service

router = APIRouter(prefix="/sales", tags=["Sales & POS"])


@router.get("", response_model=list[SaleOut])
def list_sales(
    search: str | None = None,
    start_date: datetime | None = None,
    end_date: datetime | None = None,
    limit: int = 100,
    db: Session = Depends(get_db),
    biz: Business = Depends(get_active_business),
):
    return sales_service.list_sales(db, biz.id, search=search, start_date=start_date, end_date=end_date, limit=limit)


@router.post("", response_model=SaleOut, status_code=status.HTTP_201_CREATED)
def create_sale(
    payload: SaleCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    biz: Business = Depends(get_active_business),
):
    return sales_service.create_sale(db, biz.id, payload, user_id=current_user.id)


@router.get("/{sale_id}", response_model=SaleOut)
def get_sale(
    sale_id: int,
    db: Session = Depends(get_db),
    biz: Business = Depends(get_active_business),
):
    return sales_service.get_sale(db, biz.id, sale_id)


@router.post("/{sale_id}/return", response_model=SaleOut)
def return_sale_item(
    sale_id: int,
    payload: SaleReturnRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    biz: Business = Depends(get_active_business),
):
    return sales_service.return_sale_item(db, biz.id, sale_id, payload, user_id=current_user.id)
