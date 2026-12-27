import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.database.base import Base
from app.database.connection import get_db
from app.main import app


@pytest.fixture(scope="module")
def v2_client():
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
                "business_name": "ByteHub Electronics",
                "currency_symbol": "₹",
            },
        )
        token = c.post(
            "/api/v1/auth/login-json",
            json={"username": "admin", "password": "password123"},
        ).json()["access_token"]
        c.headers.update({"Authorization": f"Bearer {token}"})

        sup = c.post("/api/v1/suppliers", json={"name": "ByteHub Wholesale Demo"}).json()
        c.post("/api/v1/products/categories", json={"name": "Electronics Accessories"})
        c.post(
            "/api/v1/products",
            json={
                "name": "20W Phone Chargers",
                "sku": "ELEC-CHG-001",
                "supplier_id": sup["id"],
                "purchase_price": 350,
                "selling_price": 599,
                "current_stock": 3,
                "min_stock_threshold": 5,
            },
        )
        yield c
    app.dependency_overrides.clear()


def test_order_20w_chargers_creates_pending_po(v2_client):
    res = v2_client.post("/api/v1/assistant/chat", json={"message": "Order 50 20W Phone Chargers"})
    assert res.status_code == 200
    body = res.json()
    assert body["type"] == "confirmation_required"
    assert body["preview"]["action"] == "create_purchase_order"
    item = body["preview"]["items"][0]
    assert item["quantity"] == 50
    assert item["unit_cost"] == 350.0
    assert item["total"] == 17500.0
    assert item["current_stock"] == 3
    assert item["expected_stock_after_receipt"] == 53

    # Confirm creates pending PO and preserves stock at 3
    conf = v2_client.post("/api/v1/assistant/confirm", json={"action_id": body["action_id"]})
    assert conf.status_code == 200
    assert conf.json()["data"]["status"] == "pending"
    prod = v2_client.get("/api/v1/products").json()[0]
    assert prod["current_stock"] == 3


def test_negation_hypothetical_and_deterministic_routes(v2_client):
    neg = v2_client.post("/api/v1/assistant/chat", json={"message": "Do not order 50 chargers"})
    assert neg.status_code == 200
    assert neg.json()["type"] == "message"

    hyp = v2_client.post("/api/v1/assistant/chat", json={"message": "How much would ordering 50 20W Phone Chargers cost?"})
    assert hyp.status_code == 200
    assert hyp.json()["data"]["estimated_total"] == 17500.0

    pos = v2_client.post("/api/v1/assistant/chat", json={"message": "Show me my purchase orders"})
    assert pos.status_code == 200
    assert pos.json()["type"] == "result"

    assign = v2_client.post("/api/v1/assistant/chat", json={"message": "Assign 20W Phone Chargers to Electronics Accessories"})
    assert assign.status_code == 200
    assert assign.json()["type"] == "confirmation_required"
    assert assign.json()["preview"]["action"] == "assign_category"

    price_upd = v2_client.post("/api/v1/assistant/chat", json={"message": "Change the selling price of 20W Phone Chargers to 650"})
    assert price_upd.status_code == 200
    assert price_upd.json()["preview"]["action"] == "update_selling_price"
