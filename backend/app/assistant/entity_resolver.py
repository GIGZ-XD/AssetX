from sqlalchemy.orm import Session
from app.models.product import Product


def resolve_product_matches(db: Session, query: str) -> list[Product]:
    q = query.strip()
    if not q:
        return []
    exact_sku = db.query(Product).filter(Product.sku.ilike(q), Product.is_archived.is_(False)).first()
    if exact_sku:
        return [exact_sku]
    exact_name = db.query(Product).filter(Product.name.ilike(q), Product.is_archived.is_(False)).first()
    if exact_name:
        return [exact_name]
    return (
        db.query(Product)
        .filter(Product.name.ilike(f"%{q}%"), Product.is_archived.is_(False))
        .order_by(Product.name.asc())
        .limit(5)
        .all()
    )
