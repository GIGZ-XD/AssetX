IMPORT_SCHEMAS = {
    "products": {
        "required": ["name", "sku", "purchase_price", "selling_price"],
        "optional": ["category", "supplier", "current_stock", "min_stock_threshold", "unit", "barcode", "description"],
        "aliases": {
            "name": ["product name", "product", "item name", "name", "title"],
            "sku": ["sku", "item code", "product code", "code"],
            "category": ["category", "cat", "group"],
            "supplier": ["supplier", "vendor"],
            "purchase_price": ["purchase price", "cost", "cost price", "buy price", "purchase_price"],
            "selling_price": ["selling price", "price", "sale price", "mrp", "selling_price"],
            "current_stock": ["stock", "current stock", "quantity", "qty", "initial stock", "current_stock"],
            "min_stock_threshold": ["min stock", "minimum stock", "reorder level", "min_stock_threshold"],
            "unit": ["unit", "uom"],
            "barcode": ["barcode", "ean", "upc"],
            "description": ["description", "desc", "notes"],
        },
    },
    "historical_sales": {
        "required": ["date", "product", "quantity"],
        "optional": ["selling_price", "invoice_number", "payment_method"],
        "aliases": {
            "date": ["date", "sale date", "transaction date", "sale_date"],
            "product": ["product", "product name", "sku", "item", "item name"],
            "quantity": ["quantity", "qty", "units", "sold"],
            "selling_price": ["selling price", "price", "unit price", "rate", "selling_price"],
            "invoice_number": ["invoice", "invoice number", "invoice_number", "bill no"],
            "payment_method": ["payment", "payment method", "payment_method"],
        },
    },
    "inventory_adjustments": {
        "required": ["product", "movement_type", "quantity"],
        "optional": ["notes"],
        "aliases": {
            "product": ["product", "product name", "sku", "item"],
            "movement_type": ["type", "movement type", "movement_type", "action"],
            "quantity": ["quantity", "qty", "amount"],
            "notes": ["notes", "reason", "remarks"],
        },
    },
    "suppliers": {
        "required": ["name"],
        "optional": ["contact_person", "phone", "email", "address", "lead_time_days"],
        "aliases": {
            "name": ["supplier", "supplier name", "name", "vendor", "company"],
            "contact_person": ["contact", "contact person", "contact_person"],
            "phone": ["phone", "mobile", "tel"],
            "email": ["email", "mail"],
            "address": ["address", "location"],
            "lead_time_days": ["lead time", "lead_time_days", "days"],
        },
    },
    "historical_purchases": {
        "required": ["date", "supplier", "product", "quantity", "unit_cost"],
        "optional": ["invoice_number", "notes"],
        "aliases": {
            "date": ["date", "purchase date", "purchase_date"],
            "supplier": ["supplier", "supplier name", "vendor"],
            "product": ["product", "product name", "sku", "item"],
            "quantity": ["quantity", "qty", "units"],
            "unit_cost": ["unit cost", "unit_cost", "cost", "purchase price", "rate"],
            "invoice_number": ["invoice", "invoice number", "invoice_number", "reference", "ref"],
            "notes": ["notes", "remarks"],
        },
    },
}


def detect_import_type(headers: list[str]) -> str:
    lower_headers = {h.lower().strip() for h in headers}
    if any(k in lower_headers for k in ("unit cost", "unit_cost", "purchase date", "purchase_date")) or (
        "date" in lower_headers and "supplier" in lower_headers and ("quantity" in lower_headers or "qty" in lower_headers)
    ):
        return "historical_purchases"
    if any(k in lower_headers for k in ("invoice", "invoice number", "sale date")) or (
        "date" in lower_headers and ("quantity" in lower_headers or "qty" in lower_headers)
    ):
        return "historical_sales"
    if any(k in lower_headers for k in ("sku", "purchase price", "selling price")):
        return "products"
    if any(k in lower_headers for k in ("movement type", "movement_type")):
        return "inventory_adjustments"
    if any(k in lower_headers for k in ("lead time", "contact person", "supplier name")):
        return "suppliers"
    return "products"


def suggest_column_mapping(headers: list[str], import_type: str) -> dict[str, str]:
    schema = IMPORT_SCHEMAS.get(import_type, IMPORT_SCHEMAS["products"])
    mapping: dict[str, str] = {}
    for target_field, aliases in schema["aliases"].items():
        for h in headers:
            if h.lower().strip() in aliases:
                mapping[target_field] = h
                break
    return mapping
