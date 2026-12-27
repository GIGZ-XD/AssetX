import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.database.base import Base
from app.database.connection import get_db
from app.main import app


@pytest.fixture(scope="module")
def inv_client():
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
            },
        )
        token = c.post(
            "/api/v1/auth/login-json",
            json={"username": "admin", "password": "password123"},
        ).json()["access_token"]
        c.headers.update({"Authorization": f"Bearer {token}"})
        yield c
    app.dependency_overrides.clear()


def test_supplier_product_and_inventory_flow(inv_client):
    # Create supplier
    sup = inv_client.post(
        "/api/v1/suppliers",
        json={"name": "Acme Wholesale", "lead_time_days": 4},
    )
    assert sup.status_code == 201
    sup_id = sup.json()["id"]

    # Create category
    cat = inv_client.post("/api/v1/products/categories", json={"name": "Beverages"})
    assert cat.status_code == 201
    cat_id = cat.json()["id"]

    # Create product with initial stock 20
    prod = inv_client.post(
        "/api/v1/products",
        json={
            "name": "Green Tea 500ml",
            "sku": "GT-500",
            "category_id": cat_id,
            "supplier_id": sup_id,
            "purchase_price": 1.20,
            "selling_price": 2.50,
            "current_stock": 20,
            "min_stock_threshold": 5,
        },
    )
    assert prod.status_code == 201
    prod_id = prod.json()["id"]
    assert prod.json()["current_stock"] == 20

    # Adjust stock: reduction of 5
    adj = inv_client.post(
        "/api/v1/inventory/adjust",
        json={
            "product_id": prod_id,
            "movement_type": "reduction",
            "quantity": 5,
            "notes": "Sample test",
        },
    )
    assert adj.status_code == 201
    assert adj.json()["stock_before"] == 20
    assert adj.json()["stock_after"] == 15

    # Verify movements list
    movs = inv_client.get(f"/api/v1/inventory/movements?product_id={prod_id}")
    assert movs.status_code == 200
    assert len(movs.json()) == 2
