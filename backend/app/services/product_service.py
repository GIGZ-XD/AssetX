from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.models.category import Category
from app.models.inventory import InventoryMovement
from app.models.product import Product
from app.schemas.product import CategoryCreate, ProductCreate, ProductUpdate


def list_categories(db: Session) -> list[Category]:
    return db.query(Category).order_by(Category.name.asc()).all()


def create_category(db: Session, payload: CategoryCreate) -> Category:
    existing = db.query(Category).filter(Category.name == payload.name).first()
    if existing:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Category already exists")
    cat = Category(**payload.model_dump())
    db.add(cat)
    db.commit()
    db.refresh(cat)
    return cat


def list_products(
    db: Session,
    search: str | None = None,
    category_id: int | None = None,
    supplier_id: int | None = None,
    low_stock_only: bool = False,
    include_archived: bool = False,
) -> list[Product]:
    query = db.query(Product)
    if not include_archived:
        query = query.filter(Product.is_archived.is_(False))
    if category_id is not None:
        query = query.filter(Product.category_id == category_id)
    if supplier_id is not None:
        query = query.filter(Product.supplier_id == supplier_id)
    if low_stock_only:
        query = query.filter(Product.current_stock <= Product.min_stock_threshold)
    if search:
        pattern = f"%{search}%"
        query = query.filter(
            Product.name.ilike(pattern)
            | Product.sku.ilike(pattern)
            | Product.barcode.ilike(pattern)
        )
    return query.order_by(Product.name.asc()).all()


def get_product(db: Session, product_id: int) -> Product:
    product = db.query(Product).filter(Product.id == product_id).first()
    if not product:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Product not found")
    return product


def create_product(db: Session, payload: ProductCreate, user_id: int | None = None) -> Product:
    if db.query(Product).filter(Product.sku == payload.sku).first():
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="SKU already exists")
    if payload.barcode and db.query(Product).filter(Product.barcode == payload.barcode).first():
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Barcode already exists")

    product = Product(**payload.model_dump())
    db.add(product)
    db.flush()

    if payload.current_stock > 0:
        movement = InventoryMovement(
            product_id=product.id,
            movement_type="addition",
            quantity_change=payload.current_stock,
            stock_before=0,
            stock_after=payload.current_stock,
            reference_type="manual",
            notes="Initial stock on product creation",
            created_by=user_id,
        )
        db.add(movement)

    db.commit()
    db.refresh(product)
    return product


def update_product(db: Session, product_id: int, payload: ProductUpdate) -> Product:
    product = get_product(db, product_id)
    data = payload.model_dump(exclude_unset=True)

    if "sku" in data and data["sku"] != product.sku:
        if db.query(Product).filter(Product.sku == data["sku"]).first():
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="SKU already exists")
    if "barcode" in data and data["barcode"] and data["barcode"] != product.barcode:
        if db.query(Product).filter(Product.barcode == data["barcode"]).first():
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Barcode already exists")

    for field, value in data.items():
        setattr(product, field, value)

    db.commit()
    db.refresh(product)
    return product


def archive_product(db: Session, product_id: int) -> Product:
    product = get_product(db, product_id)
    product.is_archived = True
    db.commit()
    db.refresh(product)
    return product
