import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.database.base import Base
from app.database.connection import get_db
from app.main import app


@pytest.fixture(scope="module")
def sp_client():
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
                "business_name": "Test Store",
                "default_tax_rate": 10.0,
            },
        )
        token = c.post(
            "/api/v1/auth/login-json",
            json={"username": "admin", "password": "password123"},
        ).json()["access_token"]
        c.headers.update({"Authorization": f"Bearer {token}"})
        yield c
    app.dependency_overrides.clear()


def test_sales_and_purchases_flow(sp_client):
    sup_id = sp_client.post("/api/v1/suppliers", json={"name": "Global Supply"}).json()["id"]
    prod = sp_client.post(
        "/api/v1/products",
        json={
            "name": "Coffee Beans 1kg",
            "sku": "CB-1KG",
            "supplier_id": sup_id,
            "purchase_price": 10.00,
            "selling_price": 20.00,
            "current_stock": 10,
        },
    ).json()
    prod_id = prod["id"]

    # Complete a sale of 3 units
    sale_res = sp_client.post(
        "/api/v1/sales",
        json={
            "items": [{"product_id": prod_id, "quantity": 3}],
            "discount_amount": 0,
            "payment_method": "card",
        },
    )
    assert sale_res.status_code == 201
    sale = sale_res.json()
    assert sale["invoice_number"].startswith("INV-")
    assert float(sale["subtotal"]) == 60.0
    assert float(sale["tax_amount"]) == 6.0
    assert float(sale["total_amount"]) == 66.0

    # Verify stock reduced to 7
    p_after_sale = sp_client.get(f"/api/v1/products/{prod_id}").json()
    assert p_after_sale["current_stock"] == 7

    # Create a received purchase of 15 units
    po_res = sp_client.post(
        "/api/v1/purchases",
        json={
            "supplier_id": sup_id,
            "items": [{"product_id": prod_id, "quantity": 15, "unit_cost": 9.50}],
            "status": "received",
        },
    )
    assert po_res.status_code == 201
    assert po_res.json()["reference_number"].startswith("PO-")

    # Verify stock increased to 22
    p_after_po = sp_client.get(f"/api/v1/products/{prod_id}").json()
    assert p_after_po["current_stock"] == 22
