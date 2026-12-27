from fastapi import APIRouter, Depends, status
from sqlalchemy.orm import Session

from app.core.business_context import get_active_business
from app.core.dependencies import get_current_user
from app.database.connection import get_db
from app.models.business import Business
from app.models.user import User
from app.schemas.business import BusinessCreate, BusinessOut, BusinessUpdate
from app.services import business_service

router = APIRouter(prefix="/businesses", tags=["Businesses"])


@router.get("", response_model=list[BusinessOut])
def list_businesses(db: Session = Depends(get_db), current_user: User = Depends(get_current_user)):
    return business_service.list_user_businesses(db, current_user.id)


@router.post("", response_model=BusinessOut, status_code=status.HTTP_201_CREATED)
def create_business(
    payload: BusinessCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return business_service.create_business(db, current_user.id, payload)


@router.get("/active", response_model=BusinessOut)
def get_active(active_business: Business = Depends(get_active_business)):
    return active_business


@router.get("/{business_id}", response_model=BusinessOut)
def get_business(
    business_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return business_service.get_authorized_business(db, current_user.id, business_id)


@router.patch("/{business_id}", response_model=BusinessOut)
def update_business(
    business_id: int,
    payload: BusinessUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return business_service.update_business(db, current_user.id, business_id, payload)


@router.post("/{business_id}/activate", response_model=BusinessOut)
def activate_business(
    business_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return business_service.activate_business(db, current_user.id, business_id)
