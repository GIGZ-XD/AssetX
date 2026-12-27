from datetime import datetime, timezone
from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.models.expense import Expense
from app.schemas.expense import ExpenseCreate, ExpenseUpdate


def list_expenses(
    db: Session,
    business_id: int,
    category: str | None = None,
    start_date: datetime | None = None,
    end_date: datetime | None = None,
    include_voided: bool = False,
) -> list[Expense]:
    q = db.query(Expense).filter(Expense.business_id == business_id)
    if not include_voided:
        q = q.filter(Expense.is_voided.is_(False))
    if category:
        q = q.filter(Expense.category == category)
    if start_date:
        q = q.filter(Expense.expense_date >= start_date)
    if end_date:
        q = q.filter(Expense.expense_date <= end_date)
    return q.order_by(Expense.expense_date.desc(), Expense.id.desc()).all()


def create_expense(db: Session, business_id: int, payload: ExpenseCreate, user_id: int | None = None) -> Expense:
    data = payload.model_dump()
    if data.get("expense_date") is None:
        data["expense_date"] = datetime.now(timezone.utc)
    exp = Expense(**data, business_id=business_id, created_by=user_id)
    db.add(exp)
    db.commit()
    db.refresh(exp)
    return exp


def update_expense(db: Session, business_id: int, expense_id: int, payload: ExpenseUpdate) -> Expense:
    exp = db.query(Expense).filter(Expense.id == expense_id, Expense.business_id == business_id).first()
    if not exp:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Expense not found")
    if exp.is_voided:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Cannot edit a voided expense")
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(exp, field, value)
    db.commit()
    db.refresh(exp)
    return exp


def void_expense(db: Session, business_id: int, expense_id: int) -> Expense:
    exp = db.query(Expense).filter(Expense.id == expense_id, Expense.business_id == business_id).first()
    if not exp:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Expense not found")
    exp.is_voided = True
    db.commit()
    db.refresh(exp)
    return exp
