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
def ai_client():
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
                "business_name": "Assistant Store",
            },
        )
        token = c.post(
            "/api/v1/auth/login-json",
            json={"username": "admin", "password": "password123"},
        ).json()["access_token"]
        c.headers.update({"Authorization": f"Bearer {token}"})
        c.post(
            "/api/v1/products",
            json={
                "name": "Rice",
                "sku": "RICE-001",
                "purchase_price": 45.0,
                "selling_price": 55.0,
                "current_stock": 20,
                "min_stock_threshold": 5,
            },
        )
        yield c
    app.dependency_overrides.clear()


def test_ollama_unavailable_graceful(ai_client):
    with patch("app.assistant.ollama_client.ollama_client.check_status", return_value={"available": False, "model": "qwen2.5:1.5b"}):
        res = ai_client.post("/api/v1/assistant/chat", json={"message": "Add 10 Rice"})
        assert res.status_code == 200
        assert res.json()["ollama_available"] is False


def test_assistant_add_stock_confirm_and_idempotency(ai_client):
    with (
        patch("app.assistant.ollama_client.ollama_client.check_status", return_value={"available": True, "model": "qwen2.5:1.5b"}),
        patch("app.assistant.ollama_client.ollama_client.chat_json", return_value='{"action": "add_stock", "parameters": {"product_name": "Rice", "quantity": 15}}'),
    ):
        chat_res = ai_client.post("/api/v1/assistant/chat", json={"message": "Add 15 units of Rice"})
        assert chat_res.status_code == 200
        body = chat_res.json()
        assert body["type"] == "confirmation_required"
        action_id = body["action_id"]

        # Confirm
        conf = ai_client.post("/api/v1/assistant/confirm", json={"action_id": action_id})
        assert conf.status_code == 200
        assert conf.json()["data"]["stock_after"] == 35

        # Duplicate confirm must fail with 409
        dup = ai_client.post("/api/v1/assistant/confirm", json={"action_id": action_id})
        assert dup.status_code == 409


def test_csv_import_preview_and_execute(ai_client):
    csv_content = "Product Name,SKU,Purchase Price,Selling Price,Stock\nSugar,SUG-001,35,42,50\nBadRow,,10,20,5\n"
    res = ai_client.post(
        "/api/v1/imports/preview",
        files={"file": ("products.csv", csv_content.encode("utf-8"), "text/csv")},
    )
    assert res.status_code == 200
    data = res.json()
    assert data["import_type"] == "products"
    assert data["valid_count"] == 1
    assert data["invalid_count"] == 1

    exec_res = ai_client.post(
        "/api/v1/imports/execute",
        json={
            "import_type": "products",
            "valid_rows": data["valid_rows"],
            "affect_stock": False,
            "filename": "products.csv",
            "file_hash": data["file_hash"],
        },
    )
    assert exec_res.status_code == 200
    assert exec_res.json()["imported_count"] == 1

    # Repeated upload of exact same file should be flagged in preview and blocked in execute (409)
    rep_prev = ai_client.post(
        "/api/v1/imports/preview",
        files={"file": ("products.csv", csv_content.encode("utf-8"), "text/csv")},
    ).json()
    assert rep_prev["duplicate_file"] is True

    rep_exec = ai_client.post(
        "/api/v1/imports/execute",
        json={
            "import_type": "products",
            "valid_rows": data["valid_rows"],
            "affect_stock": False,
            "filename": "products.csv",
            "file_hash": data["file_hash"],
        },
    )
    assert rep_exec.status_code == 409


def test_historical_sales_potential_duplicate_detection(ai_client):
    sales_csv = "Date,Product,Quantity,Selling Price\n2026-12-01,Rice,5,55\n"
    prev1 = ai_client.post(
        "/api/v1/imports/preview",
        files={"file": ("sales1.csv", sales_csv.encode("utf-8"), "text/csv")},
    ).json()
    assert prev1["valid_count"] == 1
    assert prev1["potential_duplicate_count"] == 0

    exec1 = ai_client.post(
        "/api/v1/imports/execute",
        json={
            "import_type": "historical_sales",
            "valid_rows": prev1["valid_rows"],
            "affect_stock": False,
            "filename": "sales1.csv",
            "file_hash": prev1["file_hash"],
        },
    )
    assert exec1.status_code == 200

    # Different file with overlapping (Date, Product, Quantity, Selling Price)
    sales_csv_2 = "Date,Product,Quantity,Selling Price\n2026-12-01,Rice,5,55\n2026-12-02,Rice,3,55\n"
    prev2 = ai_client.post(
        "/api/v1/imports/preview",
        files={"file": ("sales2.csv", sales_csv_2.encode("utf-8"), "text/csv")},
    ).json()
    assert prev2["duplicate_file"] is False
    assert prev2["potential_duplicate_count"] == 1

    hist = ai_client.get("/api/v1/imports/history").json()
    assert len(hist) >= 2


def test_forecast_and_recommendation_intents(ai_client):
    with (
        patch("app.assistant.ollama_client.ollama_client.check_status", return_value={"available": True, "model": "qwen2.5:1.5b"}),
        patch("app.assistant.ollama_client.ollama_client.chat_json", return_value='{"action": "get_recommendations", "parameters": {}}'),
    ):
        res = ai_client.post("/api/v1/assistant/chat", json={"message": "Which products should I restock based on predicted demand for the next 7 days?"})
        assert res.status_code == 200
        assert res.json()["type"] == "result"
        assert "recommendations" in res.json()["reply"].lower()

    with (
        patch("app.assistant.ollama_client.ollama_client.check_status", return_value={"available": True, "model": "qwen2.5:1.5b"}),
        patch("app.assistant.ollama_client.ollama_client.chat_json", return_value='{"action": "get_forecast", "parameters": {"horizon_days": 7}}'),
    ):
        res = ai_client.post("/api/v1/assistant/chat", json={"message": "Predict demand for all products for the next 7 days."})
        assert res.status_code == 200
        assert res.json()["type"] == "result"


def test_historical_purchases_import_affect_stock_modes(ai_client):
    sup = ai_client.post("/api/v1/suppliers", json={"name": "TechSupply"}).json()
    prod_before = ai_client.get("/api/v1/products").json()[0]
    stock_before = prod_before["current_stock"]

    po_csv = f"date,supplier,product,quantity,unit_cost,invoice_number\n2026-12-10,{sup['name']},{prod_before['sku']},10,40,PO-IMP-1\n"
    prev = ai_client.post("/api/v1/imports/preview", files={"file": ("purchases.csv", po_csv.encode(), "text/csv")}).json()
    assert prev["import_type"] == "historical_purchases"
    assert prev["valid_count"] == 1

    # 1. affect_stock=False preserves stock
    ex1 = ai_client.post(
        "/api/v1/imports/execute",
        json={"import_type": "historical_purchases", "valid_rows": prev["valid_rows"], "affect_stock": False, "filename": "purchases.csv", "file_hash": prev["file_hash"]},
    )
    assert ex1.status_code == 200
    prod_after_false = ai_client.get(f"/api/v1/products/{prod_before['id']}").json()
    assert prod_after_false["current_stock"] == stock_before

    # 2. Verify purchase spending appears in dashboard analytics
    pvs = ai_client.get("/api/v1/analytics/purchases-vs-sales?start_date=2026-12-01T00:00:00Z&end_date=2026-12-31T23:59:59Z").json()
    assert any(float(p["purchase_spending"]) == 400.0 for p in pvs)

    # 3. Duplicate file blocked (409)
    dup = ai_client.post(
        "/api/v1/imports/execute",
        json={"import_type": "historical_purchases", "valid_rows": prev["valid_rows"], "affect_stock": False, "filename": "purchases.csv", "file_hash": prev["file_hash"]},
    )
    assert dup.status_code == 409
