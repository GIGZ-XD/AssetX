import re
from app.assistant.parameter_extractor import extract_quantity_and_clean_text
from app.assistant.schemas import IntentPayload

NEGATION_RE = re.compile(r"\b(?:do not|don't|dont|never|cancel|stop)\b", re.IGNORECASE)


def route_deterministic(message: str) -> IntentPayload | None:
    """High-confidence deterministic intent router to avoid 1.5B LLM misrouting."""
    m = message.strip()
    low = m.lower()

    # 1. Negation guard: never trigger a mutation on negated commands
    if NEGATION_RE.search(low):
        return IntentPayload(
            action="clarify",
            parameters={"question": "It sounds like you do not want to perform that action. No changes were made."},
        )

    # 2. Hypothetical cost question: "How much would ordering 50 chargers cost?"
    if re.search(r"\bhow much\b.*\b(?:order|ordering|buy|buying|purchase)\b", low):
        qty, _ = extract_quantity_and_clean_text(m)
        prod_q = re.sub(r".*\b(?:order|ordering|buy|buying|purchase)\b\s*(?:\d+|\w+)?\s*(?:units?\s+of\s+)?", "", low)
        prod_q = re.sub(r"\bcost\??$", "", prod_q).strip(" ?.")
        return IntentPayload(action="estimate_purchase_cost", parameters={"product_name": prod_q, "quantity": qty or 1})

    # 3. Read-only list / status queries
    if re.search(r"\b(?:show|list|view|get)\b.*\bpurchase\s*orders?\b", low) or low in ("purchase orders", "pending purchases"):
        return IntentPayload(action="list_purchase_orders", parameters={})

    if re.search(r"\b(?:which|what|show|list)\b.*\b(?:reorder|restock)\b", low) or "predicted demand" in low and "restock" in low:
        return IntentPayload(action="get_recommendations", parameters={})

    if re.search(r"\b(?:which|what|show|list)\b.*\blow[\s-]*stock\b|\brunning low\b", low):
        return IntentPayload(action="low_stock_products", parameters={})

    if re.search(r"\bout[\s-]*of[\s-]*stock\b", low):
        return IntentPayload(action="out_of_stock_products", parameters={})

    if re.search(r"\b(?:forecast|predict)\b.*\bdemand\b|\bdemand\b.*\b(?:forecast|next\s+\d+\s+days?|next\s+week)\b", low):
        horizon = 30 if "30" in low or "month" in low else (1 if "tomorrow" in low or "1 day" in low else 7)
        return IntentPayload(action="get_forecast", parameters={"horizon_days": horizon})

    if re.search(r"\btrain\b.*\bmodel\b", low):
        return IntentPayload(action="train_model", parameters={})

    if re.search(r"\b(?:today'?s?|total)\s+revenue\b", low):
        return IntentPayload(action="get_revenue", parameters={})

    if re.search(r"\bgross\s+profit\b", low):
        return IntentPayload(action="get_gross_profit", parameters={})

    if re.search(r"\b(?:operating|net)\s+profit\b|\bhow much profit\b", low):
        return IntentPayload(action="get_operating_profit", parameters={})

    if re.search(r"\bprofit\s+margin\b", low):
        return IntentPayload(action="get_profit_margin", parameters={})

    if re.search(r"\b(?:list|show|all)\b.*\bcategories\b", low):
        return IntentPayload(action="list_categories", parameters={})

    if re.search(r"\b(?:list|show|all)\b.*\bsuppliers\b", low):
        return IntentPayload(action="list_suppliers", parameters={})

    if re.search(r"\b(?:inventory|stock)\s+movements?\b|\bmovement\s+history\b", low):
        return IntentPayload(action="inventory_movement_history", parameters={})

    if re.search(r"\bmodel\s+status\b|\bactive\s+model\b", low):
        return IntentPayload(action="get_model_status", parameters={})

    # 4. Receive purchase order: "Receive purchase order PO-123"
    m_rec = re.search(r"\breceive\b.*\b(PO-[A-Z0-9-]+|IMP-PO-[A-Z0-9-]+)\b", m, re.IGNORECASE)
    if m_rec:
        return IntentPayload(action="receive_purchase_order", parameters={"reference_number": m_rec.group(1).upper()})

    # 5. Purchase order: "Order 50 20W Phone Chargers", "Buy fifty chargers", "Purchase 50 chargers"
    m_po = re.match(r"^(?:order|buy|purchase|place\s+an\s+order\s+for|get)\s+(.+)$", m, re.IGNORECASE)
    if m_po and "create" not in low:
        rest = re.sub(r"\s+from\s+(?:my\s+)?supplier.*$", "", m_po.group(1), flags=re.IGNORECASE).strip()
        qty, _ = extract_quantity_and_clean_text(rest)
        if qty is not None and qty > 0:
            # Strip leading quantity token from product name
            prod_name = re.sub(r"^(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred)\s*(?:dozen|units?|pcs?|pieces?|packets?|boxes?|items?)?\s*(?:of\s+)?", "", rest, flags=re.IGNORECASE).strip()
            if prod_name:
                return IntentPayload(
                    action="create_purchase_order",
                    parameters={"items": [{"product_name": prod_name, "quantity": qty}]},
                )

    # 6. Set stock: "Set charger stock to 50"
    m_set = re.match(r"^set\s+(.+?)\s+stock\s+to\s+(\d+)\s*$", m, re.IGNORECASE)
    if m_set:
        return IntentPayload(
            action="set_stock",
            parameters={"product_name": m_set.group(1).strip(), "quantity": int(m_set.group(2))},
        )

    # 7. Assign category: "Assign chargers to Electronics Accessories"
    m_assign = re.match(r"^assign\s+(.+?)\s+to\s+(.+)$", m, re.IGNORECASE)
    if m_assign:
        return IntentPayload(
            action="assign_category",
            parameters={"product_name": m_assign.group(1).strip(), "category_name": m_assign.group(2).strip()},
        )

    # 8. Update selling price: "Change the selling price of chargers to 650"
    m_price = re.match(r"^(?:change|update|set)\s+(?:the\s+)?selling\s+price\s+of\s+(.+?)\s+to\s+(?:₹|rs\.?|inr|\$)?\s*(\d+(?:\.\d+)?)\s*$", m, re.IGNORECASE)
    if m_price:
        return IntentPayload(
            action="update_selling_price",
            parameters={"product_name": m_price.group(1).strip(), "selling_price": float(m_price.group(2))},
        )

    return None
