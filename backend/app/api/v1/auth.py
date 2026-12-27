from fastapi import APIRouter, Depends, status
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy.orm import Session

from app.core.dependencies import get_current_user, require_admin
from app.database.connection import get_db
from app.models.user import User
from app.schemas.auth import LoginRequest, SetupAdminRequest, SetupStatusResponse, Token
from app.schemas.user import BusinessOut, BusinessUpdate, UserCreate, UserOut
from app.services import auth_service

router = APIRouter(prefix="/auth", tags=["Authentication"])


@router.get("/setup-status", response_model=SetupStatusResponse)
def get_setup_status(db: Session = Depends(get_db)):
    return SetupStatusResponse(is_initialized=auth_service.is_system_initialized(db))


@router.post("/setup", response_model=UserOut, status_code=status.HTTP_201_CREATED)
def setup_admin(payload: SetupAdminRequest, db: Session = Depends(get_db)):
    return auth_service.setup_initial_admin(db, payload)


@router.post("/login", response_model=Token)
def login_form(form_data: OAuth2PasswordRequestForm = Depends(), db: Session = Depends(get_db)):
    token = auth_service.authenticate_user(db, form_data.username, form_data.password)
    return Token(access_token=token)


@router.post("/login-json", response_model=Token)
def login_json(payload: LoginRequest, db: Session = Depends(get_db)):
    token = auth_service.authenticate_user(db, payload.username, payload.password)
    return Token(access_token=token)


@router.get("/me", response_model=UserOut)
def get_me(current_user: User = Depends(get_current_user)):
    return current_user


@router.post("/users", response_model=UserOut, status_code=status.HTTP_201_CREATED)
def create_user(
    payload: UserCreate,
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    return auth_service.create_user(db, payload)


@router.get("/users", response_model=list[UserOut])
def list_users(
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    return db.query(User).order_by(User.id.asc()).all()


@router.get("/business", response_model=BusinessOut)
def get_business(
    db: Session = Depends(get_db),
    _: User = Depends(get_current_user),
):
    return auth_service.get_business_profile(db)


@router.put("/business", response_model=BusinessOut)
def update_business(
    payload: BusinessUpdate,
    db: Session = Depends(get_db),
    _: User = Depends(require_admin),
):
    return auth_service.update_business_profile(db, payload)
