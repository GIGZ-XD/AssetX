from unittest.mock import patch
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.database.base import Base
from app.database.connection import get_db
from app.main import app


@pytest.fixture(scope="module")
def corr_client():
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
                "business_name": "Shop One",
            },
        )
        token = c.post(
            "/api/v1/auth/login-json",
            json={"username": "admin", "password": "password123"},
        ).json()["access_token"]
        c.headers.update({"Authorization": f"Bearer {token}"})
        yield c
    app.dependency_overrides.clear()


def test_cross_business_import_and_preview_binding(corr_client):
    p1 = corr_client.post(
        "/api/v1/products",
        json={"name": "Item One", "sku": "ONE-1", "purchase_price": 10, "selling_price": 20, "current_stock": 10},
        headers={"X-Business-Id": "1"},
    ).json()

    b2_id = corr_client.post("/api/v1/businesses", json={"name": "Shop Two"}).json()["id"]

    # Attempting to execute historical_sales in Business 2 using Business 1's product_id must fail (400)
    bad_sales = corr_client.post(
        "/api/v1/imports/execute",
        json={
            "import_type": "historical_sales",
            "valid_rows": [{"date": "2026-12-01T10:00:00", "product_id": p1["id"], "quantity": 2, "selling_price": 20}],
            "affect_stock": False,
        },
        headers={"X-Business-Id": str(b2_id)},
    )
    assert bad_sales.status_code == 400

    # Attempting to execute inventory_adjustments in Business 2 using Business 1's product_id must fail (400)
    bad_adj = corr_client.post(
        "/api/v1/imports/execute",
        json={
            "import_type": "inventory_adjustments",
            "valid_rows": [{"product_id": p1["id"], "movement_type": "addition", "quantity": 5}],
        },
        headers={"X-Business-Id": str(b2_id)},
    )
    assert bad_adj.status_code == 400

    # Preview bound to Business 1 cannot be executed in Business 2 (409)
    csv_data = "Product Name,SKU,Purchase Price,Selling Price,Stock\nItem Two,TWO-1,15,30,5\n"
    prev = corr_client.post(
        "/api/v1/imports/preview",
        files={"file": ("p.csv", csv_data.encode(), "text/csv")},
        headers={"X-Business-Id": "1"},
    ).json()
    cross_exec = corr_client.post(
        "/api/v1/imports/execute",
        json={
            "import_type": "products",
            "valid_rows": prev["valid_rows"],
            "preview_id": prev["preview_id"],
            "filename": "p.csv",
            "file_hash": prev["file_hash"],
        },
        headers={"X-Business-Id": str(b2_id)},
    )
    assert cross_exec.status_code == 409


def test_historical_profit_preserved_after_cost_change(corr_client):
    prod = corr_client.post(
        "/api/v1/products",
        json={"name": "Coffee", "sku": "COF-1", "purchase_price": 20, "selling_price": 50, "current_stock": 20},
        headers={"X-Business-Id": "1"},
    ).json()

    # Complete sale at cost=20, price=50, qty=2 => rev=100, cogs=40, gp=60
    corr_client.post(
        "/api/v1/sales",
        json={"items": [{"product_id": prod["id"], "quantity": 2}]},
        headers={"X-Business-Id": "1"},
    )

    # Update product's current purchase_price to 45
    corr_client.put(
        f"/api/v1/products/{prod['id']}",
        json={"purchase_price": 45},
        headers={"X-Business-Id": "1"},
    )

    dash = corr_client.get("/api/v1/analytics/dashboard", headers={"X-Business-Id": "1"}).json()
    perf = corr_client.get("/api/v1/insights/performance", headers={"X-Business-Id": "1"}).json()
    assert float(dash["gross_profit"]) == 60.0
    assert perf["kpis"]["gross_profit"] == 60.0


def test_assistant_new_handlers_end_to_end(corr_client):
    # 1. inventory_movement_history (deterministic)
    movs = corr_client.post("/api/v1/assistant/chat", json={"message": "Show inventory movement history"}, headers={"X-Business-Id": "1"})
    assert movs.status_code == 200
    assert movs.json()["type"] == "result"

    # 2. get_model_status (deterministic)
    ms = corr_client.post("/api/v1/assistant/chat", json={"message": "Show model status"}, headers={"X-Business-Id": "1"})
    assert ms.status_code == 200
    assert ms.json()["type"] == "result"

    # 3. create_expense (requires confirmation)
    with (
        patch("app.assistant.ollama_client.ollama_client.check_status", return_value={"available": True, "model": "qwen2.5:1.5b"}),
        patch("app.assistant.ollama_client.ollama_client.chat_json", return_value='{"action": "create_expense", "parameters": {"category": "Electricity", "description": "Power Bill", "amount": 500}}'),
    ):
        chat_res = corr_client.post("/api/v1/assistant/chat", json={"message": "Add electricity expense 500"}, headers={"X-Business-Id": "1"}).json()
        assert chat_res["type"] == "confirmation_required"
        conf = corr_client.post("/api/v1/assistant/confirm", json={"action_id": chat_res["action_id"]}, headers={"X-Business-Id": "1"})
        assert conf.status_code == 200
        assert conf.json()["data"]["amount"] == 500.0
