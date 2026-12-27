from pydantic import BaseModel, EmailStr, Field


class Token(BaseModel):
    access_token: str
    token_type: str = "bearer"


class LoginRequest(BaseModel):
    username: str
    password: str


class SetupAdminRequest(BaseModel):
    username: str = Field(min_length=3, max_length=64)
    email: EmailStr
    full_name: str = Field(min_length=2, max_length=120)
    password: str = Field(min_length=6, max_length=128)
    business_name: str = Field(min_length=2, max_length=200)
    currency_symbol: str = Field(default="$", max_length=10)
    default_tax_rate: float = Field(default=0.0, ge=0.0, le=100.0)


class SetupStatusResponse(BaseModel):
    is_initialized: bool
