from datetime import datetime, timedelta, timezone
from decimal import Decimal
from fastapi import APIRouter, Depends
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.core.business_context import get_active_business
from app.database.connection import get_db
from app.models.business import Business
from app.models.expense import Expense
from app.models.product import Product
from app.services import analytics_service, financial_service

router = APIRouter(prefix="/insights", tags=["Business Insights"])


def _pct_change(curr: Decimal, prev: Decimal) -> float | None:
    if prev <= 0:
        return None
    return float(((curr - prev) / prev * 100).quantize(Decimal("0.01")))


@router.get("/performance")
def get_business_performance(
    start_date: datetime | None = None,
    end_date: datetime | None = None,
    db: Session = Depends(get_db),
    biz: Business = Depends(get_active_business),
):
    now = datetime.now(timezone.utc)
    end = end_date or now
    start = start_date or (end - timedelta(days=30))
    span = end - start
    prev_end = start
    prev_start = prev_end - span

    curr_sum = analytics_service.get_dashboard_summary(db, biz.id, start_date=start, end_date=end)
    prev_sum = analytics_service.get_dashboard_summary(db, biz.id, start_date=prev_start, end_date=prev_end)

    curr_fin = financial_service.calculate_cogs_and_profit(db, biz.id, start_date=start, end_date=end)
    prev_fin = financial_service.calculate_cogs_and_profit(db, biz.id, start_date=prev_start, end_date=prev_end)

    curr_exp = curr_fin["operating_expenses"]
    prev_exp = prev_fin["operating_expenses"]
    net_op_profit = curr_fin["net_operating_profit"]
    gp_margin = curr_fin["gross_profit_margin_pct"]
    cogs = float(curr_fin["cogs"])
    rev_float = float(curr_sum.total_revenue)
    op_margin = round((float(net_op_profit) / rev_float) * 100.0, 2) if rev_float > 0 else 0.0
    profit_growth = _pct_change(curr_sum.gross_profit, prev_sum.gross_profit)
    net_profit_growth = _pct_change(net_op_profit, prev_fin["net_operating_profit"])

    prev_series_raw = analytics_service.get_revenue_series(db, biz.id, start_date=prev_start, end_date=prev_end)
    prev_series = [
        {"date": p.date, "revenue": float(p.revenue), "gross_profit": float(p.gross_profit)}
        for p in prev_series_raw
    ]

    exp_daily_rows = (
        db.query(func.date(Expense.expense_date).label("d"), func.coalesce(func.sum(Expense.amount), 0).label("amt"))
        .filter(
            Expense.business_id == biz.id,
            Expense.is_voided.is_(False),
            Expense.expense_date >= start,
            Expense.expense_date <= end,
        )
        .group_by(func.date(Expense.expense_date))
        .order_by(func.date(Expense.expense_date).asc())
        .all()
    )
    expense_daily = [{"date": str(r.d), "amount": float(Decimal(str(r.amt)).quantize(Decimal("0.01")))} for r in exp_daily_rows]

    # Monthly revenue comparison over the last 12 months
    yr_start = now - timedelta(days=365)
    yr_series = analytics_service.get_revenue_series(db, biz.id, start_date=yr_start, end_date=now)
    monthly_map: dict[str, dict] = {}
    for pt in yr_series:
        m_key = pt.date[:7]
        if m_key not in monthly_map:
            monthly_map[m_key] = {"month": m_key, "revenue": 0.0, "gross_profit": 0.0}
        monthly_map[m_key]["revenue"] = round(monthly_map[m_key]["revenue"] + float(pt.revenue), 2)
        monthly_map[m_key]["gross_profit"] = round(monthly_map[m_key]["gross_profit"] + float(pt.gross_profit), 2)
    monthly_revenue = sorted(monthly_map.values(), key=lambda x: x["month"])

    top_prods = analytics_service.get_product_performance(db, biz.id, limit=12, ascending=False, start_date=start, end_date=end)
    prod_lookup = {p.id: p for p in db.query(Product).filter(Product.business_id == biz.id).all()}
    product_profitability = []
    for tp in top_prods:
        p_obj = prod_lookup.get(tp.product_id)
        unit_cost = float(p_obj.purchase_price) if p_obj else 0.0
        rev_p = float(tp.total_revenue)
        cogs_p = round(unit_cost * tp.total_sold, 2)
        gp_p = round(rev_p - cogs_p, 2)
        margin_p = round((gp_p / rev_p) * 100.0, 1) if rev_p > 0 else 0.0
        product_profitability.append({
            "product_id": tp.product_id,
            "name": tp.name,
            "units_sold": tp.total_sold,
            "revenue": rev_p,
            "cogs": cogs_p,
            "gross_profit": gp_p,
            "margin_pct": margin_p,
        })

    exp_rows = (
        db.query(Expense.category, func.coalesce(func.sum(Expense.amount), 0).label("amt"))
        .filter(
            Expense.business_id == biz.id,
            Expense.is_voided.is_(False),
            Expense.expense_date >= start,
            Expense.expense_date <= end,
        )
        .group_by(Expense.category)
        .order_by(func.sum(Expense.amount).desc())
        .all()
    )
    expense_breakdown = [{"category": r.category, "amount": float(Decimal(str(r.amt)).quantize(Decimal("0.01")))} for r in exp_rows]

    cost_split = [{"name": "COGS (Product Cost)", "value": round(cogs, 2)}]
    for eb in expense_breakdown:
        cost_split.append({"name": eb["category"], "value": eb["amount"]})
    if float(net_op_profit) > 0:
        cost_split.append({"name": "Net Operating Profit", "value": round(float(net_op_profit), 2)})

    # Automatic deterministic insights
    insights = []
    rev_growth = _pct_change(curr_sum.total_revenue, prev_sum.total_revenue)
    if rev_growth is not None:
        insights.append({
            "severity": "positive" if rev_growth >= 0 else "warning",
            "title": f"Revenue {'increased' if rev_growth >= 0 else 'decreased'} by {abs(rev_growth):.1f}% vs previous period",
            "detail": f"Current: {biz.currency_symbol}{curr_sum.total_revenue} vs Previous: {biz.currency_symbol}{prev_sum.total_revenue}",
        })
    if curr_sum.low_stock_count > 0 or curr_sum.out_of_stock_count > 0:
        insights.append({
            "severity": "critical" if curr_sum.out_of_stock_count > 0 else "warning",
            "title": f"{curr_sum.low_stock_count} low-stock and {curr_sum.out_of_stock_count} out-of-stock products",
            "detail": "Review Inventory Intelligence or Edge AI restocking recommendations.",
        })
    if curr_exp > 0:
        insights.append({
            "severity": "informational",
            "title": f"Operating expenses totaled {biz.currency_symbol}{curr_exp:.2f}",
            "detail": f"Net operating profit after expenses: {biz.currency_symbol}{net_op_profit:.2f}",
        })

    return {
        "business_id": biz.id,
        "currency_symbol": biz.currency_symbol,
        "kpis": {
            "revenue": float(curr_sum.total_revenue),
            "prev_revenue": float(prev_sum.total_revenue),
            "revenue_growth_pct": rev_growth,
            "cogs": round(cogs, 2),
            "gross_profit": float(curr_sum.gross_profit),
            "prev_gross_profit": float(prev_sum.gross_profit),
            "profit_growth_pct": profit_growth,
            "gross_profit_margin_pct": gp_margin,
            "operating_expenses": float(curr_exp),
            "prev_operating_expenses": float(prev_exp),
            "net_operating_profit": float(net_op_profit),
            "net_profit_growth_pct": net_profit_growth,
            "operating_margin_pct": op_margin,
            "total_orders": curr_sum.total_sales_count,
            "average_order_value": float(curr_sum.average_order_value),
        },
        "expense_breakdown": expense_breakdown,
        "cost_split": cost_split,
        "prev_series": prev_series,
        "expense_daily": expense_daily,
        "monthly_revenue": monthly_revenue,
        "product_profitability": product_profitability,
        "insights": insights,
    }


@router.get("/inventory-intelligence")
def get_inventory_intelligence(
    db: Session = Depends(get_db),
    biz: Business = Depends(get_active_business),
):
    products = db.query(Product).filter(Product.business_id == biz.id, Product.is_archived.is_(False)).all()
    top_30 = analytics_service.get_product_performance(
        db, biz.id, limit=100, ascending=False, start_date=datetime.now(timezone.utc) - timedelta(days=30)
    )
    sold_map = {t.product_id: t.total_sold for t in top_30}

    items = []
    for p in products:
        sold_30 = sold_map.get(p.id, 0)
        velocity = sold_30 / 30.0
        days_rem = round(p.current_stock / velocity, 1) if velocity > 0 else None
        items.append({
            "product_id": p.id,
            "name": p.name,
            "sku": p.sku,
            "category_id": p.category_id,
            "supplier_id": p.supplier_id,
            "purchase_price": float(p.purchase_price),
            "selling_price": float(p.selling_price),
            "current_stock": p.current_stock,
            "min_stock_threshold": p.min_stock_threshold,
            "valuation": float((Decimal(p.current_stock) * p.purchase_price).quantize(Decimal("0.01"))),
            "sold_last_30d": sold_30,
            "daily_velocity": round(velocity, 2),
            "estimated_days_remaining": days_rem,
            "status": "Out of Stock" if p.current_stock == 0 else ("Low Stock" if p.current_stock <= p.min_stock_threshold else "Healthy"),
        })

    return {"business_id": biz.id, "items": items}
