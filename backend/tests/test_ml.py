from datetime import date, datetime, timedelta, timezone
from decimal import Decimal
import pandas as pd
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.config import settings
from app.database.base import Base
from app.database.connection import get_db
from app.main import app
from app.ml.feature_engineering import FEATURE_COLUMNS, build_features
from app.ml.forecast_snapshots import reconcile_forecast_snapshots
from app.models.business import Business
from app.models.business_membership import BusinessMembership
from app.models.forecast_snapshot import ForecastSnapshot
from app.models.product import Product
from app.models.sale import Sale, SaleItem

ALL_V3_CANDIDATES = {
    "LinearRegression",
    "Ridge",
    "DecisionTreeRegressor",
    "RandomForestRegressor",
    "ExtraTreesRegressor",
    "GradientBoostingRegressor",
    "HistGradientBoostingRegressor",
    "Baseline_PrevDay",
    "Baseline_MA7",
    "Baseline_MA14",
    "Baseline_SeasonalNaive7",
}


@pytest.fixture(scope="module")
def ml_env(tmp_path_factory):
    orig_models_dir = settings.MODELS_DIR
    settings.MODELS_DIR = str(tmp_path_factory.mktemp("ml_models"))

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

    # Seed 45 days of sales history across 2 products in Business 1
    db = TestingSessionLocal()
    biz = Business(name="ML Store")
    biz2 = Business(name="Empty Biz")
    db.add_all([biz, biz2])
    db.flush()
    biz_id = biz.id
    biz2_id = biz2.id

    prod1 = Product(
        business_id=biz.id,
        name="Milk 1L",
        sku="MLK-1L",
        purchase_price=Decimal("1.00"),
        selling_price=Decimal("2.00"),
        current_stock=4,
        min_stock_threshold=10,
    )
    prod2 = Product(
        business_id=biz.id,
        name="Bread",
        sku="BRD-01",
        purchase_price=Decimal("1.50"),
        selling_price=Decimal("3.00"),
        current_stock=100,
        min_stock_threshold=10,
    )
    db.add_all([prod1, prod2])
    db.commit()
    db.refresh(prod1)
    db.refresh(prod2)
    prod1_id = prod1.id

    now = datetime.now(timezone.utc)
    for day_offset in range(45, 0, -1):
        sale_dt = now - timedelta(days=day_offset)
        q1 = 5 + (day_offset % 4)
        q2 = 2 + (day_offset % 3)
        subtotal = Decimal(str(q1 * 2.0 + q2 * 3.0))
        sale = Sale(
            business_id=biz_id,
            invoice_number=f"INV-TEST-{day_offset}",
            subtotal=subtotal,
            discount_amount=Decimal("0.00"),
            tax_amount=Decimal("0.00"),
            total_amount=subtotal,
            payment_method="cash",
            status="completed",
            sale_date=sale_dt,
        )
        db.add(sale)
        db.flush()
        db.add_all([
            SaleItem(
                sale_id=sale.id,
                product_id=prod1.id,
                quantity=q1,
                unit_price=Decimal("2.00"),
                total_price=Decimal(str(q1 * 2.0)),
            ),
            SaleItem(
                sale_id=sale.id,
                product_id=prod2.id,
                quantity=q2,
                unit_price=Decimal("3.00"),
                total_price=Decimal(str(q2 * 3.0)),
            ),
        ])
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

        db2 = TestingSessionLocal()
        db2.add(BusinessMembership(user_id=1, business_id=biz_id, role="owner", is_default=True))
        db2.add(BusinessMembership(user_id=1, business_id=biz2_id, role="owner", is_default=False))
        db2.commit()
        db2.close()

        yield {
            "client": c,
            "SessionLocal": TestingSessionLocal,
            "biz_id": biz_id,
            "biz2_id": biz2_id,
            "prod1_id": prod1_id,
        }

    app.dependency_overrides.clear()
    settings.MODELS_DIR = orig_models_dir


def test_ml_train_forecast_and_recommendations(ml_env):
    c = ml_env["client"]
    train_res = c.post("/api/v1/ai/train")
    assert train_res.status_code == 200
    data = train_res.json()
    assert data["trained"] is True
    assert data["best_algorithm"] in ALL_V3_CANDIDATES
    assert "wape" in data and "mase" in data and "bias" in data
    assert len(data["candidates"]) == len(ALL_V3_CANDIDATES)

    forecast_res = c.get("/api/v1/ai/forecast?horizon_days=7")
    assert forecast_res.status_code == 200
    f_data = forecast_res.json()
    assert f_data["model_available"] is True
    assert len(f_data["predictions"]) == 2
    p0 = f_data["predictions"][0]
    assert p0["predicted_next_7_days"] >= 0
    assert "projected_cogs_7d" in p0 and "projected_profit_7d" in p0
    assert len(p0["daily_schedule"]) == 30

    rec_res = c.get("/api/v1/ai/recommendations")
    assert rec_res.status_code == 200
    recs = rec_res.json()
    assert len(recs) == 2
    milk_rec = next(r for r in recs if r["product_name"] == "Milk 1L")
    assert milk_rec["recommendation"] == "Restock immediately"
    assert milk_rec["reorder_point"] >= milk_rec["safety_stock"] > 0
    assert milk_rec["estimated_purchase_cost"] > 0


def test_v3_sufficiency_and_comparison_endpoints(ml_env):
    c = ml_env["client"]
    suf = c.get("/api/v1/ai/sufficiency").json()
    assert suf["sufficient"] is True
    assert suf["distinct_dates"] >= 45
    assert suf["tier"] == "standard"

    comp = c.get("/api/v1/ai/comparison").json()
    assert comp["model_ready"] is True
    assert len(comp["candidates"]) == len(ALL_V3_CANDIDATES)
    for cand in comp["candidates"]:
        for key in ("algorithm", "mae", "rmse", "r2", "wape", "mase", "bias", "training_time_ms"):
            assert key in cand


def test_v3_feature_engineering_no_leakage_and_calendar():
    dates = pd.date_range("2026-01-01", periods=10, freq="D")
    # Leave a gap on 2026-01-05 to verify zero-padding
    rows = []
    for i, d in enumerate(dates):
        if i == 4:
            continue
        rows.append({"date": d, "product_id": 1, "product_name": "Milk", "quantity": float(i + 1)})
    df = pd.DataFrame(rows)
    feat = build_features(df)

    assert len(feat) == 10
    for col in FEATURE_COLUMNS:
        assert col in feat.columns

    # On day index 1 (2026-01-02, qty=2.0), lag_1 must be day 0 qty (1.0), not 2.0
    row_day1 = feat.iloc[1]
    assert row_day1["quantity"] == 2.0
    assert row_day1["lag_1"] == 1.0
    # Gap day (2026-01-05) should be padded as 0.0
    row_gap = feat.iloc[4]
    assert row_gap["quantity"] == 0.0
    assert feat.iloc[5]["days_since_last_sale"] >= 1


def test_v3_horizon_monotonicity_and_totals(ml_env):
    c = ml_env["client"]
    f_data = c.get("/api/v1/ai/forecast?horizon_days=30").json()
    for p in f_data["predictions"]:
        assert 0.0 <= p["predicted_next_day"] <= p["predicted_next_7_days"] + 1e-6
        assert p["predicted_next_7_days"] <= p["predicted_next_14_days"] + 1e-6
        assert p["predicted_next_14_days"] <= p["predicted_next_30_days"] + 1e-6

    sum_rev_30 = round(sum(p["projected_revenue_30d"] for p in f_data["predictions"]), 2)
    assert abs(f_data["totals"]["projected_revenue_30d"] - sum_rev_30) < 0.05


def test_v3_snapshots_deduplication_and_reconciliation(ml_env):
    c = ml_env["client"]
    snap1 = c.post("/api/v1/ai/snapshots?horizon_days=7").json()
    assert snap1["model_available"] is True
    assert snap1["saved"] == 14  # 2 products * 7 days

    snap2 = c.post("/api/v1/ai/snapshots?horizon_days=7").json()
    assert snap2["saved"] == 0
    assert snap2["skipped_duplicates"] == 14

    listed = c.get("/api/v1/ai/snapshots").json()
    assert len(listed["snapshots"]) >= 14

    # Insert a past snapshot matching an existing sale date and verify reconciliation
    db = ml_env["SessionLocal"]()
    past_date = (datetime.now(timezone.utc) - timedelta(days=2)).replace(hour=0, minute=0, second=0, microsecond=0)
    db.add(
        ForecastSnapshot(
            business_id=ml_env["biz_id"],
            product_id=ml_env["prod1_id"],
            target_date=past_date,
            predicted_quantity=6.0,
            model_version="test_reconcile_v3",
        )
    )
    db.commit()
    rec = reconcile_forecast_snapshots(db, ml_env["biz_id"])
    db.close()

    assert rec["reconciled_count"] >= 1
    assert rec["mae"] is not None and rec["rmse"] is not None


def test_v3_history_and_rollback(ml_env):
    c = ml_env["client"]
    first_status = c.get("/api/v1/ai/status").json()
    v1 = first_status["version"]

    retrain = c.post("/api/v1/ai/train").json()
    v2 = retrain["version"]
    assert v2 != v1

    hist = c.get("/api/v1/ai/history").json()
    versions = [v["version"] for v in hist["versions"]]
    assert v1 in versions and v2 in versions

    rb = c.post(f"/api/v1/ai/rollback/{v1}")
    assert rb.status_code == 200
    assert rb.json()["rolled_back"] is True

    after = c.get("/api/v1/ai/status").json()
    assert after["version"] == v1


def test_v3_business_isolation(ml_env):
    c = ml_env["client"]
    biz2_headers = {"X-Business-Id": str(ml_env["biz2_id"])}

    status2 = c.get("/api/v1/ai/status", headers=biz2_headers).json()
    assert status2["model_ready"] is False

    suf2 = c.get("/api/v1/ai/sufficiency", headers=biz2_headers).json()
    assert suf2["sufficient"] is False

    forecast2 = c.get("/api/v1/ai/forecast", headers=biz2_headers).json()
    assert forecast2["model_available"] is False
