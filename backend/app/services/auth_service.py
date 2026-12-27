from decimal import Decimal
from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.core.security import create_access_token, get_password_hash, verify_password
from app.models.business import Business
from app.models.business_membership import BusinessMembership
from app.models.user import User
from app.schemas.auth import SetupAdminRequest
from app.schemas.user import BusinessUpdate, UserCreate


def is_system_initialized(db: Session) -> bool:
    return db.query(User).filter(User.role == "admin").first() is not None


def setup_initial_admin(db: Session, payload: SetupAdminRequest) -> User:
    if is_system_initialized(db):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="System is already initialized with an administrator.",
        )

    user = User(
        username=payload.username,
        email=payload.email,
        full_name=payload.full_name,
        hashed_password=get_password_hash(payload.password),
        role="admin",
        is_active=True,
    )
    db.add(user)

    business = Business(
        name=payload.business_name,
        owner_id=user.id,
        currency_symbol=payload.currency_symbol,
        default_tax_rate=Decimal(str(payload.default_tax_rate)),
    )
    db.add(business)
    db.flush()

    db.add(BusinessMembership(user_id=user.id, business_id=business.id, role="owner", is_default=True))
    db.commit()
    db.refresh(user)
    return user


def authenticate_user(db: Session, username: str, password: str) -> str:
    user = db.query(User).filter(User.username == username).first()
    if not user or not verify_password(password, user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Incorrect username or password",
            headers={"WWW-Authenticate": "Bearer"},
        )
    if not user.is_active:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="User account is inactive")
    return create_access_token(subject=str(user.id))


def create_user(db: Session, payload: UserCreate) -> User:
    existing = db.query(User).filter(
        (User.username == payload.username) | (User.email == payload.email)
    ).first()
    if existing:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Username or email already exists")

    user = User(
        username=payload.username,
        email=payload.email,
        full_name=payload.full_name,
        hashed_password=get_password_hash(payload.password),
        role=payload.role,
        is_active=True,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return user


def get_business_profile(db: Session) -> Business:
    business = db.query(Business).first()
    if not business:
        business = Business(name="My Business", currency_symbol="$", default_tax_rate=Decimal("0.00"))
        db.add(business)
        db.commit()
        db.refresh(business)
    return business


def update_business_profile(db: Session, payload: BusinessUpdate) -> Business:
    business = get_business_profile(db)
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(business, field, value)
    db.commit()
    db.refresh(business)
    return business
