from sqlalchemy.orm import Session

from app.models.category import Category
from app.models.product import Product
from app.models.supplier import Supplier


def _singular_plural_variants(q: str) -> list[str]:
    low = q.lower().strip()
    variants = [low]
    if low.endswith("ies") and len(low) > 3:
        variants.append(low[:-3] + "y")
    elif low.endswith("es") and len(low) > 2:
        variants.append(low[:-2])
    elif low.endswith("s") and len(low) > 1:
        variants.append(low[:-1])
    else:
        variants.append(low + "s")
    return list(dict.fromkeys(variants))


def resolve_product_matches(db: Session, business_id: int, query: str) -> list[Product]:
    """Resolve products in order: Exact SKU -> Exact name -> Exact barcode -> Singular/plural -> Ranked partial."""
    q = query.strip()
    if not q:
        return []

    base_q = db.query(Product).filter(Product.business_id == business_id, Product.is_archived.is_(False))

    # 1. Exact SKU
    exact_sku = base_q.filter(Product.sku.ilike(q)).first()
    if exact_sku:
        return [exact_sku]

    # 2. Exact normalized name
    exact_name = base_q.filter(Product.name.ilike(q)).first()
    if exact_name:
        return [exact_name]

    # 3. Exact barcode
    exact_barcode = base_q.filter(Product.barcode.ilike(q)).first()
    if exact_barcode:
        return [exact_barcode]

    # 4. Singular/plural exact match
    for var in _singular_plural_variants(q):
        m = base_q.filter(Product.name.ilike(var)).first()
        if m:
            return [m]

    # 5. Ranked partial match
    partials = base_q.filter(Product.name.ilike(f"%{q}%")).order_by(Product.name.asc()).limit(10).all()
    if partials:
        return partials

    # Try singular/plural partial
    for var in _singular_plural_variants(q):
        partials = base_q.filter(Product.name.ilike(f"%{var}%")).order_by(Product.name.asc()).limit(10).all()
        if partials:
            return partials

    return []


def resolve_category(db: Session, business_id: int, query: str) -> Category | None:
    q = query.strip()
    if not q:
        return None
    return db.query(Category).filter(Category.business_id == business_id, Category.name.ilike(f"%{q}%")).first()


def resolve_supplier(db: Session, business_id: int, query: str) -> Supplier | None:
    q = query.strip()
    if not q:
        return None
    return db.query(Supplier).filter(Supplier.business_id == business_id, Supplier.name.ilike(f"%{q}%")).first()
