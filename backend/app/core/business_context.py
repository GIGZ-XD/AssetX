from fastapi import Depends, Header, HTTPException, status
from sqlalchemy.orm import Session

from app.core.dependencies import get_current_user
from app.database.connection import get_db
from app.models.business import Business
from app.models.business_membership import BusinessMembership
from app.models.user import User


def get_active_business(
    x_business_id: int | None = Header(default=None, alias="X-Business-Id"),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Business:
    """Resolve and authorize the active business for the authenticated user."""
    if x_business_id is not None:
        membership = (
            db.query(BusinessMembership)
            .filter(
                BusinessMembership.user_id == current_user.id,
                BusinessMembership.business_id == x_business_id,
            )
            .first()
        )
        if not membership:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You do not have access to the requested business.",
            )
        biz = db.query(Business).filter(Business.id == x_business_id).first()
        if not biz:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Business not found.")
        return biz

    # Fallback: user's default or first membership
    membership = (
        db.query(BusinessMembership)
        .filter(BusinessMembership.user_id == current_user.id)
        .order_by(BusinessMembership.is_default.desc(), BusinessMembership.id.asc())
        .first()
    )
    if membership:
        biz = db.query(Business).filter(Business.id == membership.business_id).first()
        if biz:
            return biz

    raise HTTPException(
        status_code=status.HTTP_404_NOT_FOUND,
        detail="No business associated with this user.",
    )
