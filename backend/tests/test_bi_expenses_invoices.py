import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.database.base import Base
from app.database.connection import get_db
from app.main import app


@pytest.fixture(scope="module")
def bi_client():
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
        c.post(
            "/api/v1/auth/setup",
            json={
                "username": "admin",
                "email": "admin@assetx.com",
                "full_name": "Admin",
                "password": "password123",
                "business_name": "BI Store",
            },
        )
        token = c.post(
            "/api/v1/auth/login-json",
            json={"username": "admin", "password": "password123"},
        ).json()["access_token"]
        c.headers.update({"Authorization": f"Bearer {token}"})
        yield c
    app.dependency_overrides.clear()


def test_expenses_invoices_and_insights(bi_client):
    prod = bi_client.post(
        "/api/v1/products",
        json={"name": "Tea", "sku": "TEA-1", "purchase_price": 20, "selling_price": 50, "current_stock": 20},
    ).json()

    sale = bi_client.post(
        "/api/v1/sales",
        json={"items": [{"product_id": prod["id"], "quantity": 2}]},
    ).json()
    sale_id = sale["id"]

    # Customer receipt must NOT expose cost or profit
    cust = bi_client.get(f"/api/v1/invoices/{sale_id}/customer")
    assert cust.status_code == 200
    cust_json = cust.json()
    assert "unit_cost" not in cust_json["items"][0]
    assert "gross_profit" not in cust_json["items"][0]

    # Customer & Owner PDFs
    cust_pdf = bi_client.get(f"/api/v1/invoices/{sale_id}/customer/pdf?paper=a4")
    assert cust_pdf.status_code == 200 and cust_pdf.content.startswith(b"%PDF")

    owner_pdf = bi_client.get(f"/api/v1/invoices/{sale_id}/owner/pdf")
    assert owner_pdf.status_code == 200 and owner_pdf.content.startswith(b"%PDF")

    # Expense creation & insights
    exp = bi_client.post(
        "/api/v1/expenses",
        json={"category": "Rent", "description": "Shop Rent", "amount": 15},
    )
    assert exp.status_code == 201

    perf = bi_client.get("/api/v1/insights/performance").json()
    assert perf["kpis"]["revenue"] == 100.0
    assert perf["kpis"]["gross_profit"] == 60.0
    assert perf["kpis"]["operating_expenses"] == 15.0
    assert perf["kpis"]["net_operating_profit"] == 45.0
