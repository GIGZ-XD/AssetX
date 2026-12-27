from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.models.inventory import InventoryMovement
from app.models.product import Product
from app.schemas.inventory import StockAdjustmentRequest


def adjust_stock(
    db: Session,
    business_id: int,
    payload: StockAdjustmentRequest,
    user_id: int | None = None,
) -> InventoryMovement:
    product = db.query(Product).filter(Product.id == payload.product_id, Product.business_id == business_id).first()
    if not product:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Product not found")

    stock_before = product.current_stock
    if payload.movement_type == "addition":
        quantity_change = payload.quantity
    elif payload.movement_type in ("reduction", "damaged"):
        if stock_before < payload.quantity:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Insufficient stock for {product.name}. Available: {stock_before}",
            )
        quantity_change = -payload.quantity
    elif payload.movement_type == "adjustment":
        # Sets absolute stock level to payload.quantity
        quantity_change = payload.quantity - stock_before
    else:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid movement type")

    stock_after = stock_before + quantity_change
    product.current_stock = stock_after

    movement = InventoryMovement(
        business_id=business_id,
        product_id=product.id,
        movement_type=payload.movement_type,
        quantity_change=quantity_change,
        stock_before=stock_before,
        stock_after=stock_after,
        reference_type="manual",
        notes=payload.notes,
        created_by=user_id,
    )
    db.add(movement)
    db.commit()
    db.refresh(movement)
    return movement


def list_movements(
    db: Session,
    business_id: int,
    product_id: int | None = None,
    movement_type: str | None = None,
    limit: int = 100,
) -> list[InventoryMovement]:
    query = db.query(InventoryMovement).filter(InventoryMovement.business_id == business_id)
    if product_id is not None:
        query = query.filter(InventoryMovement.product_id == product_id)
    if movement_type is not None:
        query = query.filter(InventoryMovement.movement_type == movement_type)
    return query.order_by(InventoryMovement.created_at.desc(), InventoryMovement.id.desc()).limit(limit).all()
