from datetime import datetime, timedelta, timezone
from decimal import Decimal
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.database.base import Base
from app.database.connection import get_db
from app.main import app
from app.models.business import Business
from app.models.product import Product
from app.models.sale import Sale, SaleItem


@pytest.fixture(scope="module")
def ml_client():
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

    # Seed 30 days of sales history directly in test DB
    db = TestingSessionLocal()
    biz = Business(name="ML Store")
    db.add(biz)
    db.flush()
    biz_id = biz.id
    prod = Product(
        business_id=biz.id,
        name="Milk 1L",
        sku="MLK-1L",
        purchase_price=Decimal("1.00"),
        selling_price=Decimal("2.00"),
        current_stock=4,
        min_stock_threshold=10,
    )
    db.add(prod)
    db.commit()
    db.refresh(prod)

    now = datetime.now(timezone.utc)
    for day_offset in range(30, 0, -1):
        sale_dt = now - timedelta(days=day_offset)
        sale = Sale(
            invoice_number=f"INV-TEST-{day_offset}",
            subtotal=Decimal("10.00"),
            discount_amount=Decimal("0.00"),
            tax_amount=Decimal("0.00"),
            total_amount=Decimal("10.00"),
            payment_method="cash",
            status="completed",
            sale_date=sale_dt,
        )
        db.add(sale)
        db.flush()
        db.add(
            SaleItem(
                sale_id=sale.id,
                product_id=prod.id,
                quantity=5 + (day_offset % 3),
                unit_price=Decimal("2.00"),
                total_price=Decimal("10.00"),
            )
        )
    db.commit()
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
                "business_name": "ML Store",
            },
        )
        token = c.post(
            "/api/v1/auth/login-json",
            json={"username": "admin", "password": "password123"},
        ).json()["access_token"]
        c.headers.update({"Authorization": f"Bearer {token}", "X-Business-Id": str(biz_id)})
        # Grant admin membership to biz_id
        from app.models.business_membership import BusinessMembership
        db2 = TestingSessionLocal()
        db2.add(BusinessMembership(user_id=1, business_id=biz_id, role="owner", is_default=True))
        db2.commit()
        db2.close()
        yield c
    app.dependency_overrides.clear()


def test_ml_train_forecast_and_recommendations(ml_client):
    train_res = ml_client.post("/api/v1/ai/train")
    assert train_res.status_code == 200
    data = train_res.json()
    assert data["trained"] is True
    assert data["best_algorithm"] in {
        "LinearRegression",
        "DecisionTreeRegressor",
        "RandomForestRegressor",
        "GradientBoostingRegressor",
    }

    forecast_res = ml_client.get("/api/v1/ai/forecast?horizon_days=7")
    assert forecast_res.status_code == 200
    f_data = forecast_res.json()
    assert f_data["model_available"] is True
    assert len(f_data["predictions"]) == 1
    assert f_data["predictions"][0]["predicted_next_7_days"] >= 0

    rec_res = ml_client.get("/api/v1/ai/recommendations")
    assert rec_res.status_code == 200
    recs = rec_res.json()
    assert len(recs) == 1
    assert recs[0]["recommendation"] == "Restock immediately"
