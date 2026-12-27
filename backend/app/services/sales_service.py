from datetime import datetime, timezone
from decimal import Decimal
import uuid
from fastapi import HTTPException, status
from sqlalchemy.orm import Session, joinedload

from app.models.business import Business
from app.models.inventory import InventoryMovement
from app.models.product import Product
from app.models.returns import ReturnRecord
from app.models.sale import Sale, SaleItem
from app.schemas.sale import SaleCreate, SaleReturnRequest


def _generate_invoice_number() -> str:
    date_part = datetime.now(timezone.utc).strftime("%Y%m%d")
    short_id = uuid.uuid4().hex[:6].upper()
    return f"INV-{date_part}-{short_id}"


def create_sale(db: Session, business_id: int, payload: SaleCreate, user_id: int | None = None) -> Sale:
    business = db.query(Business).filter(Business.id == business_id).first()
    tax_rate = payload.tax_rate if payload.tax_rate is not None else (
        business.default_tax_rate if business else Decimal("0.00")
    )

    subtotal = Decimal("0.00")
    sale_items_to_create: list[tuple[Product, int, Decimal, Decimal]] = []

    for item in payload.items:
        product = db.query(Product).filter(Product.id == item.product_id, Product.business_id == business_id).first()
        if not product or product.is_archived:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Product ID {item.product_id} not found",
            )
        if product.current_stock < item.quantity:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Insufficient stock for {product.name}. Available: {product.current_stock}",
            )
        unit_price = item.unit_price if item.unit_price is not None else product.selling_price
        line_total = (unit_price * item.quantity).quantize(Decimal("0.01"))
        subtotal += line_total
        sale_items_to_create.append((product, item.quantity, unit_price, line_total))

    discount = min(payload.discount_amount, subtotal)
    taxable = subtotal - discount
    tax_amount = (taxable * (tax_rate / Decimal("100.00"))).quantize(Decimal("0.01"))
    total_amount = (taxable + tax_amount).quantize(Decimal("0.01"))

    sale = Sale(
        business_id=business_id,
        invoice_number=_generate_invoice_number(),
        customer_id=payload.customer_id,
        user_id=user_id,
        subtotal=subtotal,
        discount_amount=discount,
        tax_amount=tax_amount,
        total_amount=total_amount,
        payment_method=payload.payment_method,
        status="completed",
        notes=payload.notes,
    )
    db.add(sale)
    db.flush()

    for product, qty, unit_price, line_total in sale_items_to_create:
        sale_item = SaleItem(
            sale_id=sale.id,
            product_id=product.id,
            quantity=qty,
            unit_price=unit_price,
            unit_cost=product.purchase_price,
            total_price=line_total,
        )
        db.add(sale_item)

        stock_before = product.current_stock
        stock_after = stock_before - qty
        product.current_stock = stock_after

        movement = InventoryMovement(
            business_id=business_id,
            product_id=product.id,
            movement_type="sale",
            quantity_change=-qty,
            stock_before=stock_before,
            stock_after=stock_after,
            reference_type="sale",
            reference_id=sale.id,
            notes=f"Sale {sale.invoice_number}",
            created_by=user_id,
        )
        db.add(movement)

    db.commit()
    db.refresh(sale)
    return sale


def list_sales(
    db: Session,
    business_id: int,
    search: str | None = None,
    start_date: datetime | None = None,
    end_date: datetime | None = None,
    limit: int = 100,
) -> list[Sale]:
    query = db.query(Sale).options(joinedload(Sale.items)).filter(Sale.business_id == business_id)
    if search:
        query = query.filter(Sale.invoice_number.ilike(f"%{search}%"))
    if start_date:
        query = query.filter(Sale.sale_date >= start_date)
    if end_date:
        query = query.filter(Sale.sale_date <= end_date)
    return query.order_by(Sale.sale_date.desc(), Sale.id.desc()).limit(limit).all()


def get_sale(db: Session, business_id: int, sale_id: int) -> Sale:
    sale = db.query(Sale).options(joinedload(Sale.items)).filter(Sale.id == sale_id, Sale.business_id == business_id).first()
    if not sale:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Sale not found")
    return sale


def return_sale_item(
    db: Session,
    business_id: int,
    sale_id: int,
    payload: SaleReturnRequest,
    user_id: int | None = None,
) -> Sale:
    sale = get_sale(db, business_id, sale_id)
    sale_item = next((i for i in sale.items if i.product_id == payload.product_id), None)
    if not sale_item:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Product not found in this sale")
    if payload.quantity > sale_item.quantity:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Return quantity exceeds sold quantity")

    product = db.query(Product).filter(Product.id == payload.product_id).first()
    if not product:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Product not found")

    refund_amount = (sale_item.unit_price * payload.quantity).quantize(Decimal("0.01"))
    ret = ReturnRecord(
        business_id=business_id,
        sale_id=sale.id,
        product_id=product.id,
        quantity=payload.quantity,
        refund_amount=refund_amount,
        reason=payload.reason,
        return_type="return",
        created_by=user_id,
    )
    db.add(ret)

    stock_before = product.current_stock
    stock_after = stock_before + payload.quantity
    product.current_stock = stock_after

    movement = InventoryMovement(
        business_id=business_id,
        product_id=product.id,
        movement_type="return",
        quantity_change=payload.quantity,
        stock_before=stock_before,
        stock_after=stock_after,
        reference_type="return",
        reference_id=sale.id,
        notes=f"Return from {sale.invoice_number}",
        created_by=user_id,
    )
    db.add(movement)
    sale.status = "returned"

    db.commit()
    db.refresh(sale)
    return sale
