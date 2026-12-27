import json
import logging
from decimal import Decimal
from fastapi import HTTPException
from sqlalchemy.orm import Session

from app.assistant.confirmation import store_pending_action
from app.assistant.context_builder import build_business_context
from app.assistant.entity_resolver import resolve_category, resolve_product_matches, resolve_supplier
from app.assistant.intent_router import route_deterministic
from app.assistant.ollama_client import ollama_client
from app.assistant.schemas import MUTATING_ACTIONS, IntentPayload
from app.ml.demand_prediction import predict_product_demand
from app.ml.inventory_recommendation import generate_restock_recommendations
from app.ml.model_training import train_and_select_best_model
from app.models.business import Business
from app.models.expense import Expense
from app.models.purchase import Purchase
from app.models.supplier import Supplier
from app.schemas.expense import ExpenseCreate
from app.schemas.inventory import StockAdjustmentRequest
from app.schemas.product import CategoryCreate, ProductCreate, ProductUpdate
from app.schemas.purchase import PurchaseCreate, PurchaseItemCreate
from app.schemas.sale import SaleCreate, SaleItemCreate
from app.schemas.supplier import SupplierCreate
from app.services import analytics_service, expense_service, financial_service, inventory_service, product_service, purchase_service, sales_service, supplier_service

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
        raw = ollama_client.chat_json(prompt, msg, temperature=0.0, json_schema=schema)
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
    # 1. Try deterministic high-confidence routing first
    intent = route_deterministic(message)

    if intent is None:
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

    if action == "unsupported":
        return {"type": "message", "reply": params.get("reason", "That operation is not supported by AssetX Assistant.")}

    # Read-only actions execute immediately
    if action not in MUTATING_ACTIONS:
        return execute_action(db, user_id, business.id, action, params)

    # Mutating actions: resolve entities, validate, build preview, and require confirmation
    resolved_params = dict(params)
    preview: dict = {"action": action, "warnings": []}

    if action in ("add_stock", "deduct_stock", "set_stock", "record_damaged_stock"):
        q = str(params.get("product_name", "")).strip()
        qty = int(params.get("quantity", -1))
        if not q or (action != "set_stock" and qty <= 0) or (action == "set_stock" and qty < 0):
            return {"type": "message", "reply": "Please specify both a valid product name and quantity."}
        matches = resolve_product_matches(db, business.id, q)
        if not matches:
            return {"type": "message", "reply": f"No product found matching '{q}'."}
        if len(matches) > 1:
            return {
                "type": "clarification_required",
                "reply": f"Multiple products matched '{q}'. Please select one:",
                "options": [f"{action.replace('_', ' ')} {qty} {m.sku}" for m in matches],
            }
        prod = matches[0]
        if action in ("deduct_stock", "record_damaged_stock") and prod.current_stock < qty:
            return {"type": "message", "reply": f"Insufficient stock for {prod.name}. Available: {prod.current_stock}, requested: {qty}."}
        resolved_params = {"product_id": prod.id, "quantity": qty, "product_name": prod.name}
        new_stock = qty if action == "set_stock" else (prod.current_stock + qty if action == "add_stock" else prod.current_stock - qty)
        preview.update({
            "summary": f"{action.replace('_', ' ').title()}: {qty} units of {prod.name}",
            "items": [{"product": prod.name, "sku": prod.sku, "quantity": qty, "stock_before": prod.current_stock, "stock_after": new_stock}],
        })

    elif action == "create_purchase_order":
        raw_items = params.get("items", [])
        if not raw_items:
            return {"type": "message", "reply": "Please specify which product and quantity to order."}
        resolved_items = []
        preview_items = []
        total = Decimal("0.00")
        chosen_supplier = None
        if params.get("supplier"):
            chosen_supplier = resolve_supplier(db, business.id, str(params["supplier"]))

        for item in raw_items:
            q = str(item.get("product_name", "")).strip()
            qty = int(item.get("quantity", 0))
            if not q or qty <= 0:
                return {"type": "message", "reply": "Each ordered item must have a product name and positive quantity."}
            matches = resolve_product_matches(db, business.id, q)
            if not matches:
                return {"type": "message", "reply": f"No product found matching '{q}' in {business.name}."}
            if len(matches) > 1:
                return {
                    "type": "clarification_required",
                    "reply": f"Which product would you like to order?",
                    "options": [f"Order {qty} {m.name}" for m in matches],
                }
            prod = matches[0]
            if chosen_supplier is None and prod.supplier_id:
                chosen_supplier = db.query(Supplier).filter(Supplier.id == prod.supplier_id, Supplier.business_id == business.id).first()
            unit_cost = prod.purchase_price
            line_total = (unit_cost * qty).quantize(Decimal("0.01"))
            total += line_total
            resolved_items.append({"product_id": prod.id, "quantity": qty, "unit_cost": float(unit_cost)})
            preview_items.append({
                "product": prod.name,
                "sku": prod.sku,
                "quantity": qty,
                "unit_cost": float(unit_cost),
                "total": float(line_total),
                "current_stock": prod.current_stock,
                "expected_stock_after_receipt": prod.current_stock + qty,
            })

        if chosen_supplier is None:
            sups = supplier_service.list_suppliers(db, business.id, active_only=True)
            if len(sups) == 1:
                chosen_supplier = sups[0]
            elif len(sups) == 0:
                return {"type": "message", "reply": f"No supplier is configured in {business.name}. Please add a supplier first."}
            else:
                return {
                    "type": "clarification_required",
                    "reply": "Which supplier should I use for this purchase order?",
                    "options": [s.name for s in sups[:5]],
                }

        resolved_params = {"supplier_id": chosen_supplier.id, "supplier_name": chosen_supplier.name, "items": resolved_items, "status": "pending"}
        preview.update({
            "business": business.name,
            "supplier": chosen_supplier.name,
            "status": "Pending",
            "summary": f"Create Pending Purchase Order ({chosen_supplier.name}) — Total: {business.currency_symbol}{float(total):,.2f}",
            "items": preview_items,
            "total": float(total),
        })

    elif action == "receive_purchase_order":
        ref = str(params.get("reference_number", "")).strip().upper()
        po = db.query(Purchase).filter(Purchase.business_id == business.id, Purchase.reference_number == ref).first()
        if not po:
            return {"type": "message", "reply": f"Purchase order '{ref}' not found in {business.name}."}
        if po.status != "pending":
            return {"type": "message", "reply": f"Purchase order {ref} is already '{po.status}'."}
        resolved_params = {"purchase_id": po.id, "reference_number": po.reference_number}
        preview.update({"summary": f"Receive Purchase Order {po.reference_number} (Total: {business.currency_symbol}{float(po.total_amount):,.2f})", "items": []})

    elif action in ("update_selling_price", "update_purchase_price", "update_min_stock_threshold"):
        q = str(params.get("product_name", "")).strip()
        matches = resolve_product_matches(db, business.id, q)
        if not matches:
            return {"type": "message", "reply": f"No product found matching '{q}'."}
        if len(matches) > 1:
            return {"type": "clarification_required", "reply": f"Multiple products matched '{q}'. Please specify:", "options": [m.name for m in matches]}
        prod = matches[0]
        if action == "update_selling_price":
            val = float(params.get("selling_price", -1))
            if val < 0:
                return {"type": "message", "reply": "Please provide a valid non-negative selling price."}
            resolved_params = {"product_id": prod.id, "product_name": prod.name, "field": "selling_price", "value": val}
            preview.update({"summary": f"Update selling price of {prod.name} to {business.currency_symbol}{val:.2f}", "items": [{"product": prod.name, "old_price": float(prod.selling_price), "new_price": val}]})
        elif action == "update_purchase_price":
            val = float(params.get("purchase_price", -1))
            if val < 0:
                return {"type": "message", "reply": "Please provide a valid non-negative purchase price."}
            resolved_params = {"product_id": prod.id, "product_name": prod.name, "field": "purchase_price", "value": val}
            preview.update({"summary": f"Update purchase price of {prod.name} to {business.currency_symbol}{val:.2f}", "items": [{"product": prod.name, "old_cost": float(prod.purchase_price), "new_cost": val}]})
        else:
            val = int(params.get("min_stock_threshold", -1))
            if val < 0:
                return {"type": "message", "reply": "Please provide a valid non-negative minimum stock threshold."}
            resolved_params = {"product_id": prod.id, "product_name": prod.name, "field": "min_stock_threshold", "value": val}
            preview.update({"summary": f"Update min stock threshold of {prod.name} to {val}", "items": [{"product": prod.name, "old_threshold": prod.min_stock_threshold, "new_threshold": val}]})

    elif action == "assign_category":
        q = str(params.get("product_name", "")).strip()
        cat_q = str(params.get("category_name", "")).strip()
        matches = resolve_product_matches(db, business.id, q)
        cat = resolve_category(db, business.id, cat_q)
        if not matches:
            return {"type": "message", "reply": f"No product found matching '{q}'."}
        if len(matches) > 1:
            return {"type": "clarification_required", "reply": f"Multiple products matched '{q}'. Please specify:", "options": [f"Assign {m.name} to {cat_q}" for m in matches]}
        if not cat:
            return {"type": "message", "reply": f"Category '{cat_q}' not found in {business.name}."}
        prod = matches[0]
        resolved_params = {"product_id": prod.id, "product_name": prod.name, "category_id": cat.id, "category_name": cat.name}
        preview.update({"summary": f"Assign '{prod.name}' to category '{cat.name}'", "items": [{"product": prod.name, "sku": prod.sku, "category": cat.name}]})

    elif action == "assign_supplier":
        q = str(params.get("product_name", "")).strip()
        sup_q = str(params.get("supplier_name", "")).strip()
        matches = resolve_product_matches(db, business.id, q)
        sup = resolve_supplier(db, business.id, sup_q)
        if not matches:
            return {"type": "message", "reply": f"No product found matching '{q}'."}
        if not sup:
            return {"type": "message", "reply": f"Supplier '{sup_q}' not found in {business.name}."}
        prod = matches[0]
        resolved_params = {"product_id": prod.id, "product_name": prod.name, "supplier_id": sup.id, "supplier_name": sup.name}
        preview.update({"summary": f"Assign '{prod.name}' to supplier '{sup.name}'", "items": [{"product": prod.name, "supplier": sup.name}]})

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

    elif action == "create_expense":
        amt = float(params.get("amount", 0))
        desc = str(params.get("description", "")).strip()
        cat = str(params.get("category", "Other")).strip() or "Other"
        if amt <= 0 or not desc:
            return {"type": "message", "reply": "Please provide an expense description and a positive amount."}
        resolved_params = {
            "category": cat,
            "description": desc,
            "amount": amt,
            "payment_method": params.get("payment_method", "cash"),
        }
        preview.update({"summary": f"Record expense '{desc}' ({cat}) — {business.currency_symbol}{amt:.2f}", "items": [resolved_params]})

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

    if action == "create_purchase_order":
        po = purchase_service.create_purchase(
            db,
            business_id,
            PurchaseCreate(
                supplier_id=params["supplier_id"],
                status="pending",
                items=[PurchaseItemCreate(**i) for i in params["items"]],
                notes="AI Assistant",
            ),
            user_id=user_id,
        )
        return {
            "type": "result",
            "reply": f"Pending Purchase Order {po.reference_number} created! Total: {float(po.total_amount):,.2f}.",
            "data": {"reference_number": po.reference_number, "total_amount": float(po.total_amount), "status": po.status},
        }

    if action == "receive_purchase_order":
        po = purchase_service.receive_purchase(db, business_id, params["purchase_id"], user_id=user_id)
        return {"type": "result", "reply": f"Purchase Order {po.reference_number} received and stock updated.", "data": {"reference_number": po.reference_number, "status": po.status}}

    if action == "list_purchase_orders":
        pos = purchase_service.list_purchases(db, business_id, limit=15)
        return {"type": "result", "reply": f"Found {len(pos)} purchase order(s).", "data": [{"reference": p.reference_number, "total": float(p.total_amount), "status": p.status, "date": p.purchase_date.date().isoformat()} for p in pos]}

    if action == "estimate_purchase_cost":
        matches = resolve_product_matches(db, business_id, str(params.get("product_name", "")))
        if not matches:
            return {"type": "message", "reply": "No matching product found to estimate cost."}
        prod = matches[0]
        qty = int(params.get("quantity", 1))
        est = float((prod.purchase_price * qty).quantize(Decimal("0.01")))
        return {"type": "result", "reply": f"Estimated cost for {qty} × {prod.name} (at {prod.purchase_price}/unit): {est:,.2f}. No order was placed.", "data": {"product": prod.name, "quantity": qty, "unit_cost": float(prod.purchase_price), "estimated_total": est}}

    if action in ("set_stock", "record_damaged_stock"):
        m_type = "adjustment" if action == "set_stock" else "damaged"
        mov = inventory_service.adjust_stock(db, business_id, StockAdjustmentRequest(product_id=params["product_id"], movement_type=m_type, quantity=params["quantity"], notes="AI Assistant"), user_id=user_id)
        return {"type": "result", "reply": f"Updated {params['product_name']} stock to {mov.stock_after}.", "data": {"stock_after": mov.stock_after}}

    if action in ("update_selling_price", "update_purchase_price", "update_min_stock_threshold"):
        upd = ProductUpdate(**{params["field"]: params["value"]})
        prod = product_service.update_product(db, business_id, params["product_id"], upd)
        return {"type": "result", "reply": f"Updated {prod.name} ({params['field']} = {params['value']}).", "data": {"id": prod.id, "name": prod.name}}

    if action == "assign_category":
        prod = product_service.update_product(db, business_id, params["product_id"], ProductUpdate(category_id=params["category_id"]))
        return {"type": "result", "reply": f"Assigned '{prod.name}' to category '{params['category_name']}'.", "data": {"id": prod.id, "category": params["category_name"]}}

    if action == "assign_supplier":
        prod = product_service.update_product(db, business_id, params["product_id"], ProductUpdate(supplier_id=params["supplier_id"]))
        return {"type": "result", "reply": f"Assigned '{prod.name}' to supplier '{params['supplier_name']}'.", "data": {"id": prod.id, "supplier": params["supplier_name"]}}

    if action == "list_categories":
        cats = product_service.list_categories(db, business_id)
        return {"type": "result", "reply": f"Found {len(cats)} categories.", "data": [{"id": c.id, "name": c.name} for c in cats]}

    if action == "list_suppliers":
        sups = supplier_service.list_suppliers(db, business_id)
        return {"type": "result", "reply": f"Found {len(sups)} suppliers.", "data": [{"id": s.id, "name": s.name, "lead_time_days": s.lead_time_days} for s in sups]}

    if action == "out_of_stock_products":
        prods = [p for p in product_service.list_products(db, business_id) if p.current_stock == 0]
        return {"type": "result", "reply": f"{len(prods)} product(s) are out of stock.", "data": [{"name": p.name, "sku": p.sku} for p in prods]}

    if action in ("get_gross_profit", "get_operating_profit", "get_profit_margin"):
        fin = financial_service.calculate_cogs_and_profit(db, business_id)
        return {
            "type": "result",
            "reply": f"Gross Profit: {fin['gross_profit']} ({fin['gross_profit_margin_pct']}% margin) | Operating Expenses: {fin['operating_expenses']} | Net Operating Profit: {fin['net_operating_profit']}",
            "data": {
                "gross_profit": float(fin["gross_profit"]),
                "gross_margin_pct": fin["gross_profit_margin_pct"],
                "operating_expenses": float(fin["operating_expenses"]),
                "net_operating_profit": float(fin["net_operating_profit"]),
            },
        }

    if action == "get_expenses":
        exps = expense_service.list_expenses(db, business_id)
        return {"type": "result", "reply": f"Found {len(exps)} active expense(s).", "data": [{"date": e.expense_date.date().isoformat(), "category": e.category, "description": e.description, "amount": float(e.amount)} for e in exps[:20]]}

    if action == "create_expense":
        exp = expense_service.create_expense(
            db,
            business_id,
            ExpenseCreate(
                category=params.get("category", "Other"),
                description=params.get("description", "AI Assistant Expense"),
                amount=Decimal(str(params["amount"])),
                payment_method=params.get("payment_method", "cash"),
            ),
            user_id=user_id,
        )
        return {"type": "result", "reply": f"Recorded expense '{exp.description}' ({exp.category}) for {exp.amount}.", "data": {"id": exp.id, "amount": float(exp.amount)}}

    if action == "inventory_movement_history":
        movs = inventory_service.list_movements(db, business_id, limit=20)
        return {"type": "result", "reply": f"Retrieved {len(movs)} recent inventory movements.", "data": [{"product_id": m.product_id, "type": m.movement_type, "change": m.quantity_change, "after": m.stock_after, "date": m.created_at.date().isoformat()} for m in movs]}

    if action == "get_model_status":
        from app.models.ml_metadata import ModelMetadata
        meta = db.query(ModelMetadata).filter(ModelMetadata.business_id == business_id, ModelMetadata.is_active.is_(True)).order_by(ModelMetadata.trained_at.desc()).first()
        if not meta:
            return {"type": "result", "reply": "No trained Edge AI model yet for this business.", "data": {"model_ready": False}}
        return {"type": "result", "reply": f"Active model: {meta.algorithm} (v{meta.version}, RMSE: {meta.rmse}).", "data": {"algorithm": meta.algorithm, "version": meta.version, "mae": meta.mae, "rmse": meta.rmse, "r2_score": meta.r2_score}}

    return {"type": "message", "reply": f"Unsupported action: {action}"}
