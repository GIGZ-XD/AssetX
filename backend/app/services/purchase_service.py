from datetime import datetime, timezone
from decimal import Decimal
import uuid
from fastapi import HTTPException, status
from sqlalchemy.orm import Session, joinedload

from app.models.inventory import InventoryMovement
from app.models.product import Product
from app.models.purchase import Purchase, PurchaseItem
from app.models.supplier import Supplier
from app.schemas.purchase import PurchaseCreate


def _generate_ref_number() -> str:
    date_part = datetime.now(timezone.utc).strftime("%Y%m%d")
    short_id = uuid.uuid4().hex[:6].upper()
    return f"PO-{date_part}-{short_id}"


def create_purchase(db: Session, business_id: int, payload: PurchaseCreate, user_id: int | None = None) -> Purchase:
    supplier = db.query(Supplier).filter(Supplier.id == payload.supplier_id, Supplier.business_id == business_id).first()
    if not supplier:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Supplier not found")

    total_amount = Decimal("0.00")
    items_to_create: list[tuple[Product, int, Decimal, Decimal]] = []

    for item in payload.items:
        product = db.query(Product).filter(Product.id == item.product_id, Product.business_id == business_id).first()
        if not product:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Product ID {item.product_id} not found",
            )
        line_total = (item.unit_cost * item.quantity).quantize(Decimal("0.01"))
        total_amount += line_total
        items_to_create.append((product, item.quantity, item.unit_cost, line_total))

    purchase = Purchase(
        business_id=business_id,
        reference_number=_generate_ref_number(),
        supplier_id=supplier.id,
        user_id=user_id,
        total_amount=total_amount,
        status=payload.status,
        notes=payload.notes,
    )
    db.add(purchase)
    db.flush()

    for product, qty, unit_cost, line_total in items_to_create:
        p_item = PurchaseItem(
            purchase_id=purchase.id,
            product_id=product.id,
            quantity=qty,
            unit_cost=unit_cost,
            total_cost=line_total,
        )
        db.add(p_item)

        if payload.status == "received":
            stock_before = product.current_stock
            stock_after = stock_before + qty
            product.current_stock = stock_after

            movement = InventoryMovement(
                business_id=business_id,
                product_id=product.id,
                movement_type="purchase",
                quantity_change=qty,
                stock_before=stock_before,
                stock_after=stock_after,
                reference_type="purchase",
                reference_id=purchase.id,
                notes=f"Purchase {purchase.reference_number}",
                created_by=user_id,
            )
            db.add(movement)

    db.commit()
    db.refresh(purchase)
    return purchase


def list_purchases(db: Session, business_id: int, supplier_id: int | None = None, limit: int = 100) -> list[Purchase]:
    query = db.query(Purchase).options(joinedload(Purchase.items)).filter(Purchase.business_id == business_id)
    if supplier_id is not None:
        query = query.filter(Purchase.supplier_id == supplier_id)
    return query.order_by(Purchase.purchase_date.desc(), Purchase.id.desc()).limit(limit).all()


def receive_purchase(db: Session, business_id: int, purchase_id: int, user_id: int | None = None) -> Purchase:
    purchase = db.query(Purchase).options(joinedload(Purchase.items)).filter(Purchase.id == purchase_id, Purchase.business_id == business_id).first()
    if not purchase:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Purchase not found")
    if purchase.status != "pending":
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Only pending purchases can be received")

    for item in purchase.items:
        product = db.query(Product).filter(Product.id == item.product_id).first()
        if product:
            stock_before = product.current_stock
            stock_after = stock_before + item.quantity
            product.current_stock = stock_after
            movement = InventoryMovement(
                business_id=business_id,
                product_id=product.id,
                movement_type="purchase",
                quantity_change=item.quantity,
                stock_before=stock_before,
                stock_after=stock_after,
                reference_type="purchase",
                reference_id=purchase.id,
                notes=f"Purchase received {purchase.reference_number}",
                created_by=user_id,
            )
            db.add(movement)

    purchase.status = "received"
    db.commit()
    db.refresh(purchase)
    return purchase
