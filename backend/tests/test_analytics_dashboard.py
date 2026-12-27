import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.database.base import Base
from app.database.connection import get_db
from app.main import app


@pytest.fixture(scope="module")
def dash_client():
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
                "business_name": "Analytics Store",
            },
        )
        token = c.post(
            "/api/v1/auth/login-json",
            json={"username": "admin", "password": "password123"},
        ).json()["access_token"]
        c.headers.update({"Authorization": f"Bearer {token}"})
        yield c
    app.dependency_overrides.clear()


def test_dashboard_analytics_and_isolation(dash_client):
    # Create category and 2 products (one categorized, one unassigned)
    cat_id = dash_client.post("/api/v1/products/categories", json={"name": "Snacks"}).json()["id"]
    p1 = dash_client.post(
        "/api/v1/products",
        json={"name": "Chips", "sku": "CHP-1", "category_id": cat_id, "purchase_price": 10, "selling_price": 20, "current_stock": 50},
    ).json()
    p2 = dash_client.post(
        "/api/v1/products",
        json={"name": "Water", "sku": "WTR-1", "purchase_price": 5, "selling_price": 15, "current_stock": 30},
    ).json()

    # Complete a sale: 2 Chips (rev 40, cost 20, gp 20) + 1 Water (rev 15, cost 5, gp 10) => rev 55, gp 30
    dash_client.post(
        "/api/v1/sales",
        json={"items": [{"product_id": p1["id"], "quantity": 2}, {"product_id": p2["id"], "quantity": 1}]},
    )

    summary = dash_client.get("/api/v1/analytics/dashboard").json()
    assert float(summary["total_revenue"]) == 55.0
    assert float(summary["gross_profit"]) == 30.0
    assert summary["total_sales_count"] == 1
    assert float(summary["average_order_value"]) == 55.0

    cats = dash_client.get("/api/v1/analytics/sales-by-category").json()
    cat_map = {c["category"]: float(c["revenue"]) for c in cats}
    assert cat_map["Snacks"] == 40.0
    assert cat_map["Unassigned"] == 15.0

    movs = dash_client.get("/api/v1/analytics/stock-movements").json()
    assert len(movs) >= 1
    assert movs[0]["additions"] == 80
    assert movs[0]["reductions"] == 3

    # Empty future period returns 0s
    empty_sum = dash_client.get("/api/v1/analytics/dashboard?start_date=2099-01-01T00:00:00Z&end_date=2099-01-31T23:59:59Z").json()
    assert float(empty_sum["total_revenue"]) == 0.0
    assert empty_sum["total_sales_count"] == 0

    # Second business is isolated
    b2_id = dash_client.post("/api/v1/businesses", json={"name": "Empty Shop"}).json()["id"]
    b2_sum = dash_client.get("/api/v1/analytics/dashboard", headers={"X-Business-Id": str(b2_id)}).json()
    assert float(b2_sum["total_revenue"]) == 0.0
    assert b2_sum["total_products"] == 0
