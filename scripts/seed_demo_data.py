"""Seed local SQLite database with demo products, suppliers, and 45 days of sales history."""
import sys
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from pathlib import Path
import random

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "backend"))

from app.database.session import SessionLocal
from app.models.category import Category
from app.models.inventory import InventoryMovement
from app.models.product import Product
from app.models.sale import Sale, SaleItem
from app.models.supplier import Supplier


def seed():
    db = SessionLocal()
    try:
        if db.query(Product).count() > 0:
            print("[Seed] Database already contains products. Skipping demo seed.")
            return

        sup1 = Supplier(name="FreshFoods Wholesale", contact_person="Alex Rivera", phone="555-0101", lead_time_days=2)
        sup2 = Supplier(name="TechGoods Supply", contact_person="Samira Patel", phone="555-0102", lead_time_days=5)
        db.add_all([sup1, sup2])
        db.flush()

        cat1 = Category(name="Beverages", description="Drinks and refreshments")
        cat2 = Category(name="Electronics", description="Accessories and gadgets")
        db.add_all([cat1, cat2])
        db.flush()

        products = [
            Product(name="Organic Green Tea 500ml", sku="BEV-001", category_id=cat1.id, supplier_id=sup1.id, purchase_price=Decimal("1.10"), selling_price=Decimal("2.50"), current_stock=45, min_stock_threshold=15),
            Product(name="Artisan Coffee Beans 1kg", sku="BEV-002", category_id=cat1.id, supplier_id=sup1.id, purchase_price=Decimal("8.50"), selling_price=Decimal("16.00"), current_stock=8, min_stock_threshold=10),
            Product(name="USB-C Fast Cable 2m", sku="ELC-001", category_id=cat2.id, supplier_id=sup2.id, purchase_price=Decimal("3.00"), selling_price=Decimal("9.99"), current_stock=30, min_stock_threshold=8),
            Product(name="Wireless Mouse", sku="ELC-002", category_id=cat2.id, supplier_id=sup2.id, purchase_price=Decimal("9.00"), selling_price=Decimal("24.99"), current_stock=3, min_stock_threshold=5),
        ]
        db.add_all(products)
        db.flush()

        for p in products:
            db.add(InventoryMovement(
                product_id=p.id, movement_type="addition", quantity_change=p.current_stock,
                stock_before=0, stock_after=p.current_stock, reference_type="manual", notes="Demo initial stock"
            ))

        now = datetime.now(timezone.utc)
        for day_offset in range(45, 0, -1):
            sale_dt = now - timedelta(days=day_offset)
            chosen = random.sample(products, k=random.randint(1, 3))
            subtotal = Decimal("0.00")
            items = []
            for p in chosen:
                qty = random.randint(1, 5)
                line = p.selling_price * qty
                subtotal += line
                items.append((p, qty, p.selling_price, line))

            sale = Sale(
                invoice_number=f"INV-DEMO-{day_offset:03d}",
                subtotal=subtotal,
                discount_amount=Decimal("0.00"),
                tax_amount=Decimal("0.00"),
                total_amount=subtotal,
                payment_method=random.choice(["cash", "card", "upi"]),
                status="completed",
                sale_date=sale_dt,
            )
            db.add(sale)
            db.flush()
            for p, qty, price, line in items:
                db.add(SaleItem(sale_id=sale.id, product_id=p.id, quantity=qty, unit_price=price, total_price=line))

        db.commit()
        print("[Seed] Demo data seeded successfully (4 products, 45 days of sales).")
    finally:
        db.close()


if __name__ == "__main__":
    seed()
