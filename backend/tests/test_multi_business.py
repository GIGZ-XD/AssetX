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
def mb_client():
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
                "username": "owner1",
                "email": "owner1@assetx.com",
                "full_name": "Owner One",
                "password": "password123",
                "business_name": "Shop Alpha",
            },
        )
        token = c.post(
            "/api/v1/auth/login-json",
            json={"username": "owner1", "password": "password123"},
        ).json()["access_token"]
        c.headers.update({"Authorization": f"Bearer {token}"})
        yield c
    app.dependency_overrides.clear()


def test_multi_business_isolation_and_switching(mb_client):
    # 1. Create second business
    b2 = mb_client.post(
        "/api/v1/businesses",
        json={
            "name": "Shop Beta",
            "business_type": "Electronics",
            "city": "Pune",
            "description": "Sells cables and chargers",
            "currency_symbol": "₹",
        },
    )
    assert b2.status_code == 201
    b2_id = b2.json()["id"]

    # 2. Both businesses can have the same SKU independently
    p1 = mb_client.post(
        "/api/v1/products",
        json={"name": "Alpha Rice", "sku": "SHARED-001", "purchase_price": 40, "selling_price": 50, "current_stock": 20},
        headers={"X-Business-Id": "1"},
    )
    assert p1.status_code == 201

    p2 = mb_client.post(
        "/api/v1/products",
        json={"name": "Beta Cable", "sku": "SHARED-001", "purchase_price": 100, "selling_price": 150, "current_stock": 10},
        headers={"X-Business-Id": str(b2_id)},
    )
    assert p2.status_code == 201

    # 3. Products and dashboard are isolated
    list1 = mb_client.get("/api/v1/products", headers={"X-Business-Id": "1"}).json()
    list2 = mb_client.get("/api/v1/products", headers={"X-Business-Id": str(b2_id)}).json()
    assert len(list1) == 1 and list1[0]["name"] == "Alpha Rice"
    assert len(list2) == 1 and list2[0]["name"] == "Beta Cable"

    # 4. Unauthorized business returns 403
    unauth = mb_client.get("/api/v1/products", headers={"X-Business-Id": "999"})
    assert unauth.status_code == 403

    # 5. Assistant confirmation bound to business_id (cannot confirm in another business)
    with (
        patch("app.assistant.ollama_client.ollama_client.check_status", return_value={"available": True, "model": "qwen2.5:1.5b"}),
        patch("app.assistant.ollama_client.ollama_client.chat_json", return_value='{"action": "add_stock", "parameters": {"product_name": "Alpha Rice", "quantity": 5}}'),
    ):
        chat_res = mb_client.post(
            "/api/v1/assistant/chat",
            json={"message": "Add 5 Alpha Rice"},
            headers={"X-Business-Id": "1"},
        ).json()
        action_id = chat_res["action_id"]

        cross_confirm = mb_client.post(
            "/api/v1/assistant/confirm",
            json={"action_id": action_id},
            headers={"X-Business-Id": str(b2_id)},
        )
        assert cross_confirm.status_code == 409

    # 6. Same CSV uploaded to two different businesses is not blocked as cross-business duplicate
    csv_data = "Product Name,SKU,Purchase Price,Selling Price,Stock\nItem X,ITX-1,10,20,5\n"
    prev1 = mb_client.post("/api/v1/imports/preview", files={"file": ("items.csv", csv_data.encode(), "text/csv")}, headers={"X-Business-Id": "1"}).json()
    mb_client.post("/api/v1/imports/execute", json={"import_type": "products", "valid_rows": prev1["valid_rows"], "filename": "items.csv", "file_hash": prev1["file_hash"]}, headers={"X-Business-Id": "1"})

    prev2 = mb_client.post("/api/v1/imports/preview", files={"file": ("items.csv", csv_data.encode(), "text/csv")}, headers={"X-Business-Id": str(b2_id)}).json()
    assert prev2["duplicate_file"] is False

    # 7. Product edit, category assignment, duplicate SKU, and cross-business rejection
    cat2 = mb_client.post(
        "/api/v1/products/categories",
        json={"name": "Electronics Accessories"},
        headers={"X-Business-Id": str(b2_id)},
    )
    assert cat2.status_code == 201
    cat2_id = cat2.json()["id"]

    p2_id = p2.json()["id"]
    upd = mb_client.put(
        f"/api/v1/products/{p2_id}",
        json={"name": "Beta Cable Pro", "category_id": cat2_id, "selling_price": 175},
        headers={"X-Business-Id": str(b2_id)},
    )
    assert upd.status_code == 200
    assert upd.json()["id"] == p2_id
    assert upd.json()["category_id"] == cat2_id
    assert upd.json()["name"] == "Beta Cable Pro"

    # Cross-business category assignment must be rejected
    cross_cat = mb_client.put(
        f"/api/v1/products/{p1.json()['id']}",
        json={"category_id": cat2_id},
        headers={"X-Business-Id": "1"},
    )
    assert cross_cat.status_code == 400

    # Duplicate SKU within same business must be rejected
    p2_extra = mb_client.post(
        "/api/v1/products",
        json={"name": "Beta Charger", "sku": "CHG-001", "purchase_price": 50, "selling_price": 90, "current_stock": 5},
        headers={"X-Business-Id": str(b2_id)},
    ).json()
    dup_sku2 = mb_client.put(
        f"/api/v1/products/{p2_extra['id']}",
        json={"sku": "SHARED-001"},
        headers={"X-Business-Id": str(b2_id)},
    )
    assert dup_sku2.status_code == 400
