from datetime import datetime
from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session

from app.core.business_context import get_active_business
from app.core.dependencies import get_current_user
from app.database.connection import get_db
from app.models.business import Business
from app.models.user import User
from app.schemas.expense import ExpenseCreate, ExpenseOut, ExpenseUpdate
from app.services import expense_service

router = APIRouter(prefix="/expenses", tags=["Expenses"])


@router.get("", response_model=list[ExpenseOut])
def list_expenses(
    category: str | None = None,
    start_date: datetime | None = None,
    end_date: datetime | None = None,
    include_voided: bool = False,
    db: Session = Depends(get_db),
    biz: Business = Depends(get_active_business),
):
    return expense_service.list_expenses(
        db, biz.id, category=category, start_date=start_date, end_date=end_date, include_voided=include_voided
    )


@router.post("", response_model=ExpenseOut, status_code=status.HTTP_201_CREATED)
def create_expense(
    payload: ExpenseCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    biz: Business = Depends(get_active_business),
):
    return expense_service.create_expense(db, biz.id, payload, user_id=current_user.id)


@router.put("/{expense_id}", response_model=ExpenseOut)
def update_expense(
    expense_id: int,
    payload: ExpenseUpdate,
    db: Session = Depends(get_db),
    biz: Business = Depends(get_active_business),
):
    return expense_service.update_expense(db, biz.id, expense_id, payload)


@router.post("/{expense_id}/void", response_model=ExpenseOut)
def void_expense(
    expense_id: int,
    db: Session = Depends(get_db),
    biz: Business = Depends(get_active_business),
):
    return expense_service.void_expense(db, biz.id, expense_id)
