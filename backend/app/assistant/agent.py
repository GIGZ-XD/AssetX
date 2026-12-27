import json
import logging
from decimal import Decimal
from fastapi import HTTPException
from sqlalchemy.orm import Session

from app.assistant.confirmation import store_pending_action
from app.assistant.context_builder import build_business_context
from app.assistant.entity_resolver import resolve_product_matches
from app.assistant.ollama_client import ollama_client
from app.assistant.schemas import MUTATING_ACTIONS, IntentPayload
from app.ml.demand_prediction import predict_product_demand
from app.ml.inventory_recommendation import generate_restock_recommendations
from app.ml.model_training import train_and_select_best_model
from app.models.business import Business
from app.schemas.inventory import StockAdjustmentRequest
from app.schemas.product import CategoryCreate, ProductCreate
from app.schemas.sale import SaleCreate, SaleItemCreate
from app.schemas.supplier import SupplierCreate
from app.services import analytics_service, inventory_service, product_service, sales_service, supplier_service

logger = logging.getLogger(__name__)

SYSTEM_PROMPT = """You are AssetX's offline business assistant. Extract the user's intent as strict JSON:
{"action": "<action_name>", "parameters": {...}}

IMPORTANT: ALL arguments MUST be inside "parameters", NEVER at the top level.

Allowed actions:
- search_products: {"query": str}
- list_products: {}
- create_product: {"name": str, "sku": str, "purchase_price": number, "selling_price": number, "current_stock": int}
- create_category: {"name": str}
- check_stock: {"product_name": str}
- add_stock: {"product_name": str, "quantity": int}
- deduct_stock: {"product_name": str, "quantity": int}
- low_stock_products: {}  (ONLY for static minimum-stock threshold checks, e.g. "what is running low")
- create_sale: {"items": [{"product_name": str, "quantity": int}], "payment_method": "cash"|"card"|"upi"}
- sales_history: {"limit": int}
- create_supplier: {"name": str, "phone": str, "lead_time_days": int}
- get_revenue: {}
- top_products: {}
- inventory_valuation: {}
- get_forecast: {"horizon_days": 1|7|30, "product_name": str (optional)}  (for predicting future demand)
- get_recommendations: {}  (for predictive restocking recommendations based on predicted demand)
- train_model: {}
- clarify: {"question": str}

If required fields are missing or unclear, return {"action": "clarify", "parameters": {"question": "..."}}.
Output ONLY valid JSON."""


def _parse_intent_with_retry(user_message: str, context: str) -> IntentPayload:
    prompt = f"{SYSTEM_PROMPT}\n\nContext:\n{context}"
    schema = IntentPayload.model_json_schema()
    last_err = None
    for attempt in range(2):
        msg = user_message if attempt == 0 else f"{user_message}\n(Previous output was invalid JSON: {last_err}. Put all arguments inside 'parameters'.)"
        raw = ollama_client.chat_json(prompt, msg, json_schema=schema)
        try:
            data = json.loads(raw)
            return IntentPayload.model_validate(data)
        except Exception as exc:
            last_err = str(exc)
            logger.warning("Intent validation failed on attempt %d: %s | raw=%s", attempt + 1, last_err, raw)
    raise HTTPException(
        status_code=422,
        detail="I couldn't understand that command clearly. Please rephrase it (for example: 'Predict demand for the next 7 days').",
    )


def handle_chat(db: Session, user_id: int, business: Business, message: str) -> dict:
    status_info = ollama_client.check_status()
    if not status_info.get("available"):
        return {
            "type": "error",
            "reply": "Local Ollama service is not running (http://127.0.0.1:11434). You can still use all AssetX pages and deterministic Excel/CSV imports.",
            "ollama_available": False,
        }

    context = build_business_context(db, business)
    intent = _parse_intent_with_retry(message, context)
    action = intent.action
    params = intent.parameters

    if action == "clarify":
        return {"type": "message", "reply": params.get("question", "Could you please clarify your request?")}

    # Read-only actions execute immediately
    if action not in MUTATING_ACTIONS:
        return execute_action(db, user_id, business.id, action, params)

    # Mutating actions: resolve entities, validate, build preview, and require confirmation
    resolved_params = dict(params)
    preview: dict = {"action": action, "warnings": []}

    if action in ("add_stock", "deduct_stock"):
        q = str(params.get("product_name", "")).strip()
        qty = int(params.get("quantity", 0))
        if not q or qty <= 0:
            return {"type": "message", "reply": "Please specify both a valid product name and a positive quantity."}
        matches = resolve_product_matches(db, business.id, q)
        if not matches:
            return {"type": "message", "reply": f"No product found matching '{q}'."}
        if len(matches) > 1:
            names = ", ".join(f"{m.name} ({m.sku})" for m in matches)
            return {"type": "message", "reply": f"Multiple products matched '{q}': {names}. Please specify which one."}
        prod = matches[0]
        if action == "deduct_stock" and prod.current_stock < qty:
            return {"type": "message", "reply": f"Insufficient stock for {prod.name}. Available: {prod.current_stock}, requested: {qty}."}
        resolved_params = {"product_id": prod.id, "quantity": qty, "product_name": prod.name}
        delta = qty if action == "add_stock" else -qty
        preview.update({
            "summary": f"{'Add' if delta > 0 else 'Deduct'} {qty} units of {prod.name}",
            "items": [{"product": prod.name, "sku": prod.sku, "quantity": qty, "stock_before": prod.current_stock, "stock_after": prod.current_stock + delta}],
        })

    elif action == "create_sale":
        raw_items = params.get("items", [])
        if not raw_items:
            return {"type": "message", "reply": "Please specify which products and quantities were sold."}
        resolved_items = []
        preview_items = []
        total = Decimal("0.00")
        for item in raw_items:
            q = str(item.get("product_name", "")).strip()
            qty = int(item.get("quantity", 0))
            if not q or qty <= 0:
                return {"type": "message", "reply": "Each sold item must have a product name and positive quantity."}
            matches = resolve_product_matches(db, business.id, q)
            if not matches:
                return {"type": "message", "reply": f"No product found matching '{q}'."}
            if len(matches) > 1:
                names = ", ".join(f"{m.name} ({m.sku})" for m in matches)
                return {"type": "message", "reply": f"Multiple products matched '{q}': {names}. Please specify."}
            prod = matches[0]
            if prod.current_stock < qty:
                return {"type": "message", "reply": f"Insufficient stock for {prod.name}. Available: {prod.current_stock}, requested: {qty}."}
            line_total = (prod.selling_price * qty).quantize(Decimal("0.01"))
            total += line_total
            resolved_items.append({"product_id": prod.id, "quantity": qty})
            preview_items.append({
                "product": prod.name,
                "quantity": qty,
                "unit_price": float(prod.selling_price),
                "line_total": float(line_total),
                "stock_after": prod.current_stock - qty,
            })
        resolved_params = {"items": resolved_items, "payment_method": params.get("payment_method", "cash")}
        preview.update({"summary": f"Create sale for {len(resolved_items)} item(s) — Total: {float(total):.2f}", "items": preview_items, "total": float(total)})

    elif action == "create_product":
        name = str(params.get("name", "")).strip()
        if not name or "purchase_price" not in params or "selling_price" not in params:
            return {"type": "message", "reply": "To create a product, please provide its name, purchase price, and selling price."}
        sku = str(params.get("sku") or f"SKU-{name[:4].upper()}-{abs(hash(name)) % 1000:03d}")
        resolved_params = {
            "name": name,
            "sku": sku,
            "purchase_price": float(params["purchase_price"]),
            "selling_price": float(params["selling_price"]),
            "current_stock": int(params.get("current_stock", 0)),
        }
        preview.update({"summary": f"Create product '{name}' (SKU: {sku})", "items": [resolved_params]})

    elif action == "create_category":
        name = str(params.get("name", "")).strip()
        if len(name) < 2:
            return {"type": "message", "reply": "Please provide a category name (at least 2 characters)."}
        resolved_params = {"name": name}
        preview.update({"summary": f"Create category '{name}'", "items": [resolved_params]})

    elif action == "create_supplier":
        name = str(params.get("name", "")).strip()
        if len(name) < 2:
            return {"type": "message", "reply": "Please provide a supplier name."}
        resolved_params = {"name": name, "phone": params.get("phone"), "lead_time_days": int(params.get("lead_time_days", 3))}
        preview.update({"summary": f"Create supplier '{name}'", "items": [resolved_params]})

    elif action == "train_model":
        resolved_params = {}
        preview.update({"summary": "Train local Scikit-learn demand forecasting models on SQLite sales history", "items": []})

    action_id = store_pending_action(user_id, business.id, action, resolved_params, preview)
    return {
        "type": "confirmation_required",
        "action_id": action_id,
        "preview": preview,
        "reply": f"Please confirm: {preview['summary']}",
    }


def execute_action(db: Session, user_id: int, business_id: int, action: str, params: dict) -> dict:
    if action == "list_products":
        prods = product_service.list_products(db, business_id)
        return {"type": "result", "reply": f"Found {len(prods)} active products.", "data": [{"id": p.id, "name": p.name, "sku": p.sku, "stock": p.current_stock, "price": float(p.selling_price)} for p in prods[:20]]}

    if action == "search_products":
        prods = product_service.list_products(db, business_id, search=params.get("query", ""))
        return {"type": "result", "reply": f"Found {len(prods)} matching products.", "data": [{"id": p.id, "name": p.name, "sku": p.sku, "stock": p.current_stock, "price": float(p.selling_price)} for p in prods]}

    if action == "check_stock":
        matches = resolve_product_matches(db, business_id, str(params.get("product_name", "")))
        if not matches:
            return {"type": "message", "reply": "No matching product found."}
        return {"type": "result", "reply": ", ".join(f"{m.name}: {m.current_stock} {m.unit}" for m in matches), "data": [{"name": m.name, "stock": m.current_stock} for m in matches]}

    if action == "low_stock_products":
        prods = product_service.list_products(db, business_id, low_stock_only=True)
        return {"type": "result", "reply": f"{len(prods)} product(s) are at or below minimum stock.", "data": [{"name": p.name, "stock": p.current_stock, "min_threshold": p.min_stock_threshold} for p in prods]}

    if action == "get_revenue" or action == "inventory_valuation":
        summary = analytics_service.get_dashboard_summary(db, business_id)
        return {"type": "result", "reply": f"Today's revenue: {summary.today_revenue} | Total revenue: {summary.total_revenue} | Inventory valuation: {summary.total_inventory_valuation}", "data": summary.model_dump(mode="json")}

    if action == "top_products":
        top = analytics_service.get_product_performance(db, business_id, limit=5, ascending=False)
        return {"type": "result", "reply": "Top selling products retrieved.", "data": [t.model_dump(mode="json") for t in top]}

    if action == "sales_history":
        sales = sales_service.list_sales(db, business_id, limit=int(params.get("limit", 10)))
        return {"type": "result", "reply": f"Retrieved {len(sales)} recent sales.", "data": [{"invoice": s.invoice_number, "total": float(s.total_amount), "date": s.sale_date.isoformat()} for s in sales]}

    if action == "get_forecast":
        horizon = int(params.get("horizon_days", 7))
        if horizon not in (1, 7, 30):
            horizon = 7
        res = predict_product_demand(db, business_id, horizon_days=horizon)
        product_filter = str(params.get("product_name", "")).strip().lower()
        if product_filter and res.get("predictions"):
            res["predictions"] = [
                p for p in res["predictions"]
                if product_filter in p["product_name"].lower() or product_filter in p["sku"].lower()
            ]
        return {"type": "result", "reply": res.get("message", f"Demand forecast for next {horizon} day(s) generated."), "data": res}

    if action == "get_recommendations":
        recs = generate_restock_recommendations(db, business_id)
        return {"type": "result", "reply": f"Generated {len(recs)} restocking recommendations.", "data": recs}

    if action == "add_stock":
        mov = inventory_service.adjust_stock(db, business_id, StockAdjustmentRequest(product_id=params["product_id"], movement_type="addition", quantity=params["quantity"], notes="AI Assistant"), user_id=user_id)
        return {"type": "result", "reply": f"Added {params['quantity']} units of {params['product_name']}. New stock: {mov.stock_after}.", "data": {"stock_after": mov.stock_after}}

    if action == "deduct_stock":
        mov = inventory_service.adjust_stock(db, business_id, StockAdjustmentRequest(product_id=params["product_id"], movement_type="reduction", quantity=params["quantity"], notes="AI Assistant"), user_id=user_id)
        return {"type": "result", "reply": f"Deducted {params['quantity']} units of {params['product_name']}. New stock: {mov.stock_after}.", "data": {"stock_after": mov.stock_after}}

    if action == "create_sale":
        sale = sales_service.create_sale(db, business_id, SaleCreate(items=[SaleItemCreate(**i) for i in params["items"]], payment_method=params.get("payment_method", "cash"), notes="AI Assistant"), user_id=user_id)
        return {"type": "result", "reply": f"Sale completed! Invoice: {sale.invoice_number}, Total: {sale.total_amount}.", "data": {"invoice_number": sale.invoice_number, "total_amount": float(sale.total_amount)}}

    if action == "create_product":
        prod = product_service.create_product(db, business_id, ProductCreate(**params), user_id=user_id)
        return {"type": "result", "reply": f"Created product '{prod.name}' (ID: {prod.id}, SKU: {prod.sku}).", "data": {"id": prod.id, "name": prod.name, "sku": prod.sku}}

    if action == "create_category":
        cat = product_service.create_category(db, business_id, CategoryCreate(name=params["name"]))
        return {"type": "result", "reply": f"Created category '{cat.name}'.", "data": {"id": cat.id, "name": cat.name}}

    if action == "create_supplier":
        sup = supplier_service.create_supplier(db, business_id, SupplierCreate(**params))
        return {"type": "result", "reply": f"Created supplier '{sup.name}'.", "data": {"id": sup.id, "name": sup.name}}

    if action == "train_model":
        res = train_and_select_best_model(db, business_id)
        return {"type": "result", "reply": res.get("message", "Training completed."), "data": res}

    return {"type": "message", "reply": f"Unsupported action: {action}"}
