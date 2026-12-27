from datetime import datetime, timezone
from decimal import Decimal
import uuid
from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.models.category import Category
from app.models.import_history import ImportHistory
from app.models.inventory import InventoryMovement
from app.models.product import Product
from app.models.purchase import Purchase, PurchaseItem
from app.models.sale import Sale, SaleItem
from app.models.supplier import Supplier


def execute_import(
    db: Session,
    business_id: int,
    import_type: str,
    valid_rows: list[dict],
    affect_stock: bool = False,
    user_id: int | None = None,
    filename: str = "upload.csv",
    file_hash: str | None = None,
    allow_duplicate_file: bool = False,
) -> dict:
    """Execute validated import rows inside a single database transaction for a specific business."""
    if not valid_rows:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="No valid rows to import.")

    if file_hash and not allow_duplicate_file:
        existing = (
            db.query(ImportHistory)
            .filter(
                ImportHistory.business_id == business_id,
                ImportHistory.import_type == import_type,
                ImportHistory.file_hash == file_hash,
            )
            .first()
        )
        if existing:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"This exact file was already imported on {existing.created_at.strftime('%Y-%m-%d %H:%M')} as '{existing.filename}'.",
            )

    created_count = 0

    try:
        if import_type == "products":
            for row in valid_rows:
                cat_id = None
                if row.get("category"):
                    cat = db.query(Category).filter(Category.business_id == business_id, Category.name.ilike(row["category"])).first()
                    if not cat:
                        cat = Category(business_id=business_id, name=row["category"])
                        db.add(cat)
                        db.flush()
                    cat_id = cat.id

                sup_id = None
                if row.get("supplier"):
                    sup = db.query(Supplier).filter(Supplier.business_id == business_id, Supplier.name.ilike(row["supplier"])).first()
                    if sup:
                        sup_id = sup.id

                prod = Product(
                    business_id=business_id,
                    name=row["name"],
                    sku=row["sku"],
                    category_id=cat_id,
                    supplier_id=sup_id,
                    purchase_price=Decimal(str(row["purchase_price"])).quantize(Decimal("0.01")),
                    selling_price=Decimal(str(row["selling_price"])).quantize(Decimal("0.01")),
                    current_stock=int(row["current_stock"]),
                    min_stock_threshold=int(row["min_stock_threshold"]),
                )
                db.add(prod)
                db.flush()

                if prod.current_stock > 0:
                    db.add(
                        InventoryMovement(
                            business_id=business_id,
                            product_id=prod.id,
                            movement_type="addition",
                            quantity_change=prod.current_stock,
                            stock_before=0,
                            stock_after=prod.current_stock,
                            reference_type="manual",
                            notes="Spreadsheet product import",
                            created_by=user_id,
                        )
                    )
                created_count += 1

        elif import_type == "historical_sales":
            for row in valid_rows:
                prod = (
                    db.query(Product)
                    .filter(Product.id == row["product_id"], Product.business_id == business_id)
                    .first()
                )
                if not prod:
                    raise HTTPException(
                        status_code=400,
                        detail=f"Product ID {row['product_id']} not found in active business",
                    )

                qty = int(row["quantity"])
                if affect_stock and prod.current_stock < qty:
                    raise HTTPException(
                        status_code=400,
                        detail=f"Insufficient stock for {prod.name} (available {prod.current_stock}, requested {qty})",
                    )

                unit_price = Decimal(str(row["selling_price"])).quantize(Decimal("0.01"))
                total = (unit_price * qty).quantize(Decimal("0.01"))
                sale_dt = datetime.fromisoformat(row["date"])
                if sale_dt.tzinfo is None:
                    sale_dt = sale_dt.replace(tzinfo=timezone.utc)

                inv_no = row.get("invoice_number") or f"IMP-{sale_dt.strftime('%Y%m%d')}-{uuid.uuid4().hex[:6].upper()}"
                sale = Sale(
                    business_id=business_id,
                    invoice_number=inv_no,
                    user_id=user_id,
                    subtotal=total,
                    discount_amount=Decimal("0.00"),
                    tax_amount=Decimal("0.00"),
                    total_amount=total,
                    payment_method=row.get("payment_method", "cash"),
                    status="completed",
                    notes="Imported historical sale" if not affect_stock else "Imported sale (stock deducted)",
                    sale_date=sale_dt,
                )
                db.add(sale)
                db.flush()

                db.add(
                    SaleItem(
                        sale_id=sale.id,
                        product_id=prod.id,
                        quantity=qty,
                        unit_price=unit_price,
                        total_price=total,
                    )
                )

                if affect_stock:
                    s_before = prod.current_stock
                    s_after = s_before - qty
                    prod.current_stock = s_after
                    db.add(
                        InventoryMovement(
                            business_id=business_id,
                            product_id=prod.id,
                            movement_type="sale",
                            quantity_change=-qty,
                            stock_before=s_before,
                            stock_after=s_after,
                            reference_type="sale",
                            reference_id=sale.id,
                            notes=f"Imported sale {inv_no}",
                            created_by=user_id,
                        )
                    )
                created_count += 1

        elif import_type == "inventory_adjustments":
            for row in valid_rows:
                prod = (
                    db.query(Product)
                    .filter(Product.id == row["product_id"], Product.business_id == business_id)
                    .first()
                )
                if not prod:
                    raise HTTPException(
                        status_code=400,
                        detail=f"Product ID {row['product_id']} not found in active business",
                    )

                m_type = row["movement_type"]
                qty = int(row["quantity"])
                s_before = prod.current_stock
                if m_type == "addition":
                    q_change = qty
                elif m_type in ("reduction", "damaged"):
                    if s_before < qty:
                        raise HTTPException(status_code=400, detail=f"Insufficient stock for {prod.name}")
                    q_change = -qty
                else:
                    q_change = qty - s_before

                s_after = s_before + q_change
                prod.current_stock = s_after
                db.add(
                    InventoryMovement(
                        product_id=prod.id,
                        movement_type=m_type,
                        quantity_change=q_change,
                        stock_before=s_before,
                        stock_after=s_after,
                        reference_type="manual",
                        notes=row.get("notes", "Spreadsheet import"),
                        created_by=user_id,
                    )
                )
                created_count += 1

        elif import_type == "suppliers":
            for row in valid_rows:
                db.add(
                    Supplier(
                        business_id=business_id,
                        name=row["name"],
                        contact_person=row.get("contact_person"),
                        phone=row.get("phone"),
                        email=row.get("email"),
                        address=row.get("address"),
                        lead_time_days=int(row.get("lead_time_days", 3)),
                    )
                )
                created_count += 1

        elif import_type == "historical_purchases":
            for row in valid_rows:
                sup = db.query(Supplier).filter(Supplier.id == row["supplier_id"], Supplier.business_id == business_id).first()
                prod = db.query(Product).filter(Product.id == row["product_id"], Product.business_id == business_id).first()
                if not sup or not prod:
                    raise HTTPException(status_code=400, detail="Invalid supplier or product for active business.")

                qty = int(row["quantity"])
                u_cost = Decimal(str(row["unit_cost"])).quantize(Decimal("0.01"))
                total = (u_cost * qty).quantize(Decimal("0.01"))
                p_dt = datetime.fromisoformat(row["date"])
                if p_dt.tzinfo is None:
                    p_dt = p_dt.replace(tzinfo=timezone.utc)

                ref_no = row.get("invoice_number") or f"IMP-PO-{p_dt.strftime('%Y%m%d')}-{uuid.uuid4().hex[:6].upper()}"
                purchase = Purchase(
                    business_id=business_id,
                    reference_number=ref_no,
                    supplier_id=sup.id,
                    user_id=user_id,
                    total_amount=total,
                    status="received",
                    notes=row.get("notes") or ("Imported historical purchase" if not affect_stock else "Imported purchase (stock added)"),
                    purchase_date=p_dt,
                )
                db.add(purchase)
                db.flush()

                db.add(
                    PurchaseItem(
                        purchase_id=purchase.id,
                        product_id=prod.id,
                        quantity=qty,
                        unit_cost=u_cost,
                        total_cost=total,
                    )
                )

                if affect_stock:
                    s_before = prod.current_stock
                    s_after = s_before + qty
                    prod.current_stock = s_after
                    db.add(
                        InventoryMovement(
                            business_id=business_id,
                            product_id=prod.id,
                            movement_type="purchase",
                            quantity_change=qty,
                            stock_before=s_before,
                            stock_after=s_after,
                            reference_type="purchase",
                            reference_id=purchase.id,
                            notes=f"Imported purchase {ref_no}",
                            created_by=user_id,
                        )
                    )
                created_count += 1

        if file_hash:
            db.add(
                ImportHistory(
                    business_id=business_id,
                    filename=filename,
                    file_hash=file_hash,
                    import_type=import_type,
                    imported_count=created_count,
                    affect_stock=affect_stock,
                    created_by=user_id,
                )
            )
        db.commit()
        return {"imported_count": created_count, "import_type": import_type, "affect_stock": affect_stock}
    except HTTPException:
        db.rollback()
        raise
    except Exception as exc:
        db.rollback()
        raise HTTPException(status_code=400, detail=f"Import failed and rolled back: {exc}")
