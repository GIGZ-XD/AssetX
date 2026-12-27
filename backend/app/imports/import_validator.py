from datetime import datetime
from decimal import Decimal, InvalidOperation
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.models.import_history import ImportHistory
from app.models.product import Product
from app.models.purchase import Purchase, PurchaseItem
from app.models.sale import Sale, SaleItem
from app.models.supplier import Supplier


def _resolve_product(db: Session, business_id: int, identifier: str) -> Product | None:
    ident = str(identifier).strip()
    if not ident:
        return None
    prod = db.query(Product).filter(Product.business_id == business_id, Product.sku.ilike(ident), Product.is_archived.is_(False)).first()
    if prod:
        return prod
    return db.query(Product).filter(Product.business_id == business_id, Product.name.ilike(ident), Product.is_archived.is_(False)).first()


def _parse_decimal(val: object, default: Decimal | None = None) -> Decimal | None:
    s = str(val).strip().replace("₹", "").replace("$", "").replace(",", "")
    if not s:
        return default
    try:
        return Decimal(s)
    except InvalidOperation:
        return None


def _parse_int(val: object, default: int | None = None) -> int | None:
    s = str(val).strip()
    if not s:
        return default
    try:
        return int(float(s))
    except ValueError:
        return None


def _parse_date(val: object) -> datetime | None:
    s = str(val).strip()
    if not s:
        return None
    for fmt in ("%Y-%m-%d", "%Y-%m-%d %H:%M:%S", "%d-%m-%Y", "%d/%m/%Y", "%m/%d/%Y"):
        try:
            return datetime.strptime(s[:19], fmt)
        except ValueError:
            continue
    try:
        return datetime.fromisoformat(s)
    except ValueError:
        return None


def validate_import_rows(
    db: Session,
    business_id: int,
    import_type: str,
    rows: list[dict],
    mapping: dict[str, str],
    file_hash: str | None = None,
) -> dict:
    valid_rows: list[dict] = []
    invalid_rows: list[dict] = []
    seen_keys: set[str] = set()
    potential_duplicate_count = 0
    total_units = 0
    total_revenue = 0.0

    existing_file = (
        db.query(ImportHistory)
        .filter(
            ImportHistory.business_id == business_id,
            ImportHistory.import_type == import_type,
            ImportHistory.file_hash == file_hash,
        )
        .first()
        if file_hash
        else None
    )

    for idx, raw in enumerate(rows, start=1):
        def get_val(field: str, default: object = "") -> object:
            col = mapping.get(field)
            return raw.get(col, default) if col else default

        errors: list[str] = []

        if import_type == "products":
            name = str(get_val("name")).strip()
            sku = str(get_val("sku")).strip()
            p_price = _parse_decimal(get_val("purchase_price"))
            s_price = _parse_decimal(get_val("selling_price"))
            stock = _parse_int(get_val("current_stock"), default=0)
            min_stock = _parse_int(get_val("min_stock_threshold"), default=5)
            category = str(get_val("category")).strip()
            supplier = str(get_val("supplier")).strip()

            if not name:
                errors.append("Missing product name")
            if not sku:
                errors.append("Missing SKU")
            elif sku.lower() in seen_keys or db.query(Product).filter(Product.business_id == business_id, Product.sku.ilike(sku)).first():
                errors.append(f"Duplicate SKU '{sku}'")
            if p_price is None or p_price < 0:
                errors.append("Invalid purchase price")
            if s_price is None or s_price < 0:
                errors.append("Invalid selling price")
            if stock is None or stock < 0:
                errors.append("Invalid stock quantity")

            if errors:
                invalid_rows.append({"row_number": idx, "raw": raw, "errors": errors})
            else:
                seen_keys.add(sku.lower())
                valid_rows.append({
                    "row_number": idx,
                    "name": name,
                    "sku": sku,
                    "category": category or None,
                    "supplier": supplier or None,
                    "purchase_price": float(p_price),
                    "selling_price": float(s_price),
                    "current_stock": stock,
                    "min_stock_threshold": min_stock if min_stock is not None else 5,
                })

        elif import_type == "historical_sales":
            dt = _parse_date(get_val("date"))
            prod_ident = str(get_val("product")).strip()
            qty = _parse_int(get_val("quantity"))
            price = _parse_decimal(get_val("selling_price"))
            inv_no = str(get_val("invoice_number")).strip()
            pay_method = str(get_val("payment_method", "cash")).strip().lower() or "cash"
            if pay_method not in ("cash", "card", "upi", "bank_transfer"):
                pay_method = "cash"

            prod = _resolve_product(db, business_id, prod_ident) if prod_ident else None
            if dt is None:
                errors.append("Invalid or missing date")
            if not prod:
                errors.append(f"Unknown product '{prod_ident}'")
            if qty is None or qty <= 0:
                errors.append("Quantity must be > 0")
            if inv_no and db.query(Sale).filter(Sale.business_id == business_id, Sale.invoice_number == inv_no).first():
                errors.append(f"Duplicate invoice '{inv_no}'")

            if errors:
                invalid_rows.append({"row_number": idx, "raw": raw, "errors": errors})
            else:
                unit_price = float(price) if (price is not None and price >= 0) else float(prod.selling_price)
                is_pot_dup = (
                    db.query(SaleItem)
                    .join(Sale, Sale.id == SaleItem.sale_id)
                    .filter(
                        Sale.business_id == business_id,
                        func.date(Sale.sale_date) == dt.date().isoformat(),
                        SaleItem.product_id == prod.id,
                        SaleItem.quantity == qty,
                        SaleItem.unit_price == Decimal(str(unit_price)).quantize(Decimal("0.01")),
                    )
                    .first()
                    is not None
                )
                if is_pot_dup:
                    potential_duplicate_count += 1
                total_units += qty
                total_revenue += unit_price * qty
                valid_rows.append({
                    "row_number": idx,
                    "date": dt.isoformat(),
                    "product_id": prod.id,
                    "product_name": prod.name,
                    "quantity": qty,
                    "selling_price": unit_price,
                    "invoice_number": inv_no or None,
                    "payment_method": pay_method,
                    "potential_duplicate": is_pot_dup,
                })

        elif import_type == "inventory_adjustments":
            prod_ident = str(get_val("product")).strip()
            m_type = str(get_val("movement_type")).strip().lower()
            qty = _parse_int(get_val("quantity"))
            notes = str(get_val("notes")).strip()

            prod = _resolve_product(db, business_id, prod_ident) if prod_ident else None
            if not prod:
                errors.append(f"Unknown product '{prod_ident}'")
            if m_type not in ("addition", "reduction", "adjustment", "damaged"):
                errors.append("movement_type must be addition, reduction, adjustment, or damaged")
            if qty is None or qty <= 0:
                errors.append("Quantity must be > 0")

            if errors:
                invalid_rows.append({"row_number": idx, "raw": raw, "errors": errors})
            else:
                valid_rows.append({
                    "row_number": idx,
                    "product_id": prod.id,
                    "product_name": prod.name,
                    "movement_type": m_type,
                    "quantity": qty,
                    "notes": notes or "Spreadsheet import",
                })

        elif import_type == "suppliers":
            name = str(get_val("name")).strip()
            lead = _parse_int(get_val("lead_time_days"), default=3)
            if not name:
                errors.append("Missing supplier name")
            elif name.lower() in seen_keys or db.query(Supplier).filter(Supplier.business_id == business_id, Supplier.name.ilike(name)).first():
                errors.append(f"Duplicate supplier '{name}'")

            if errors:
                invalid_rows.append({"row_number": idx, "raw": raw, "errors": errors})
            else:
                seen_keys.add(name.lower())
                valid_rows.append({
                    "row_number": idx,
                    "name": name,
                    "contact_person": str(get_val("contact_person")).strip() or None,
                    "phone": str(get_val("phone")).strip() or None,
                    "email": str(get_val("email")).strip() or None,
                    "address": str(get_val("address")).strip() or None,
                    "lead_time_days": max(lead or 3, 0),
                })

        elif import_type == "historical_purchases":
            dt = _parse_date(get_val("date"))
            sup_ident = str(get_val("supplier")).strip()
            prod_ident = str(get_val("product")).strip()
            qty = _parse_int(get_val("quantity"))
            cost = _parse_decimal(get_val("unit_cost"))
            inv_no = str(get_val("invoice_number")).strip()
            notes = str(get_val("notes")).strip()

            sup = (
                db.query(Supplier)
                .filter(Supplier.business_id == business_id, Supplier.name.ilike(sup_ident))
                .first()
                if sup_ident
                else None
            )
            prod = _resolve_product(db, business_id, prod_ident) if prod_ident else None

            if dt is None:
                errors.append("Invalid or missing date")
            if not sup:
                errors.append(f"Unknown supplier '{sup_ident}' in active business")
            if not prod:
                errors.append(f"Unknown product '{prod_ident}' in active business")
            if qty is None or qty <= 0:
                errors.append("Quantity must be > 0")
            if cost is None or cost < 0:
                errors.append("Invalid unit_cost")
            if inv_no and db.query(Purchase).filter(Purchase.business_id == business_id, Purchase.reference_number == inv_no).first():
                errors.append(f"Duplicate reference '{inv_no}'")

            if errors:
                invalid_rows.append({"row_number": idx, "raw": raw, "errors": errors})
            else:
                u_cost = float(cost)
                is_pot_dup = (
                    db.query(PurchaseItem)
                    .join(Purchase, Purchase.id == PurchaseItem.purchase_id)
                    .filter(
                        Purchase.business_id == business_id,
                        func.date(Purchase.purchase_date) == dt.date().isoformat(),
                        PurchaseItem.product_id == prod.id,
                        PurchaseItem.quantity == qty,
                        PurchaseItem.unit_cost == Decimal(str(u_cost)).quantize(Decimal("0.01")),
                    )
                    .first()
                    is not None
                )
                if is_pot_dup:
                    potential_duplicate_count += 1
                total_units += qty
                total_revenue += u_cost * qty
                valid_rows.append({
                    "row_number": idx,
                    "date": dt.isoformat(),
                    "supplier_id": sup.id,
                    "supplier_name": sup.name,
                    "product_id": prod.id,
                    "product_name": prod.name,
                    "quantity": qty,
                    "unit_cost": u_cost,
                    "invoice_number": inv_no or None,
                    "notes": notes or None,
                    "potential_duplicate": is_pot_dup,
                })

    return {
        "total_rows": len(rows),
        "valid_count": len(valid_rows),
        "invalid_count": len(invalid_rows),
        "potential_duplicate_count": potential_duplicate_count,
        "duplicate_file": existing_file is not None,
        "previous_import": (
            {
                "filename": existing_file.filename,
                "imported_at": existing_file.created_at.isoformat(),
                "imported_count": existing_file.imported_count,
            }
            if existing_file
            else None
        ),
        "total_units": total_units,
        "total_revenue": round(total_revenue, 2),
        "valid_rows": valid_rows,
        "invalid_rows": invalid_rows,
    }
