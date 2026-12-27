from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.models.business import Business
from app.models.business_membership import BusinessMembership
from app.schemas.business import BusinessCreate, BusinessUpdate


def list_user_businesses(db: Session, user_id: int) -> list[Business]:
    return (
        db.query(Business)
        .join(BusinessMembership, BusinessMembership.business_id == Business.id)
        .filter(BusinessMembership.user_id == user_id)
        .order_by(Business.id.asc())
        .all()
    )


def create_business(db: Session, user_id: int, payload: BusinessCreate) -> Business:
    biz = Business(**payload.model_dump(), owner_id=user_id)
    db.add(biz)
    db.flush()

    membership = BusinessMembership(
        user_id=user_id,
        business_id=biz.id,
        role="owner",
        is_default=False,
    )
    db.add(membership)
    db.commit()
    db.refresh(biz)
    return biz


def get_authorized_business(db: Session, user_id: int, business_id: int) -> Business:
    membership = (
        db.query(BusinessMembership)
        .filter(BusinessMembership.user_id == user_id, BusinessMembership.business_id == business_id)
        .first()
    )
    if not membership:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not authorized for this business.")
    biz = db.query(Business).filter(Business.id == business_id).first()
    if not biz:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Business not found.")
    return biz


def update_business(db: Session, user_id: int, business_id: int, payload: BusinessUpdate) -> Business:
    biz = get_authorized_business(db, user_id, business_id)
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(biz, field, value)
    db.commit()
    db.refresh(biz)
    return biz


def activate_business(db: Session, user_id: int, business_id: int) -> Business:
    biz = get_authorized_business(db, user_id, business_id)
    db.query(BusinessMembership).filter(BusinessMembership.user_id == user_id).update({"is_default": False})
    db.query(BusinessMembership).filter(
        BusinessMembership.user_id == user_id,
        BusinessMembership.business_id == business_id,
    ).update({"is_default": True})
    db.commit()
    return biz
