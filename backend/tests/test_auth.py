import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.database.base import Base
from app.database.connection import get_db
from app.main import app


@pytest.fixture(scope="module")
def auth_client():
    engine = create_engine(
        "sqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)
    Base.metadata.create_all(bind=engine)

    def override_get_db():
        db = TestingSessionLocal()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as c:
        yield c
    app.dependency_overrides.clear()


def test_setup_and_login_flow(auth_client):
    # 1. Not initialized initially
    res = auth_client.get("/api/v1/auth/setup-status")
    assert res.status_code == 200
    assert res.json()["is_initialized"] is False

    # 2. Setup initial admin
    res = auth_client.post(
        "/api/v1/auth/setup",
        json={
            "username": "admin",
            "email": "admin@assetx.com",
            "full_name": "System Admin",
            "password": "securepassword123",
            "business_name": "AssetX Demo Store",
            "currency_symbol": "$",
            "default_tax_rate": 5.0,
        },
    )
    assert res.status_code == 201
    assert res.json()["username"] == "admin"
    assert res.json()["role"] == "admin"

    # 3. Setup status is now True
    res = auth_client.get("/api/v1/auth/setup-status")
    assert res.json()["is_initialized"] is True

    # 4. Login
    res = auth_client.post(
        "/api/v1/auth/login-json",
        json={"username": "admin", "password": "securepassword123"},
    )
    assert res.status_code == 200
    token = res.json()["access_token"]
    assert token

    # 5. Access /me
    res = auth_client.get(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert res.status_code == 200
    assert res.json()["email"] == "admin@assetx.com"

    # 6. Access business profile
    res = auth_client.get(
        "/api/v1/auth/business",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert res.status_code == 200
    assert res.json()["name"] == "AssetX Demo Store"
