"""Generate 90 days of reproducible synthetic historical sales for Edge AI testing."""
import random
import sys
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "backend"))

from app.database.session import SessionLocal
from app.models.inventory import InventoryMovement
from app.models.product import Product
from app.models.sale import Sale, SaleItem
from app.models.user import User


def seed_90_days():
    random.seed(42)
    db = SessionLocal()
    try:
        existing_syn = db.query(Sale).filter(Sale.invoice_number.like("INV-SYN90-%")).count()
        if existing_syn > 0:
            print(f"[SYN90] Found {existing_syn} existing synthetic sales. Skipping to prevent duplicates.")
            return

        admin = db.query(User).filter(User.role == "admin").first()
        admin_id = admin.id if admin else None

        sku_targets = ["RICE-001", "MILK-001", "BISC-001", "OIL-001"]
        products_by_sku = {}
        for sku in sku_targets:
            prod = db.query(Product).filter(Product.sku.ilike(sku)).first()
            if not prod:
                raise RuntimeError(f"Required product with SKU '{sku}' not found in database.")
            products_by_sku[sku] = prod

        now = datetime.now(timezone.utc).replace(hour=12, minute=0, second=0, microsecond=0)
        start_date = now - timedelta(days=90)

        # Pre-generate 90 days of quantities per product
        daily_plan = []  # list of (sale_dt, {sku: qty})
        totals_by_sku = {sku: 0 for sku in sku_targets}

        for day_idx in range(90):
            sale_dt = start_date + timedelta(days=day_idx)
            is_weekend = sale_dt.weekday() >= 5

            rice_qty = random.randint(7, 12)
            milk_qty = random.randint(3, 6) if is_weekend else random.randint(10, 15)

            # Biscuits: gradually increasing trend from ~4 to ~15 + noise
            trend = 4.0 + (11.0 * day_idx / 89.0)
            bisc_qty = max(1, int(round(trend + random.uniform(-2.0, 2.5))))

            # Cooking Oil: irregular with ~60% zero-sales days and occasional bulk
            r_oil = random.random()
            if r_oil < 0.60:
                oil_qty = 0
            elif r_oil < 0.88:
                oil_qty = random.randint(1, 3)
            else:
                oil_qty = random.randint(6, 10)

            day_qtys = {
                "RICE-001": rice_qty,
                "MILK-001": milk_qty,
                "BISC-001": bisc_qty,
                "OIL-001": oil_qty,
            }
            for sku, q in day_qtys.items():
                totals_by_sku[sku] += q
            daily_plan.append((sale_dt, day_qtys))

        # Record historical replenishments at start_date - 1 day so stock never goes negative
        # and final current_stock equals the exact pre-seed stock.
        running_stock = {}
        replenish_dt = start_date - timedelta(days=1)
        for sku, prod in products_by_sku.items():
            total_sold = totals_by_sku[sku]
            stock_before = prod.current_stock
            stock_after = stock_before + total_sold
            running_stock[sku] = stock_after
            db.add(
                InventoryMovement(
                    product_id=prod.id,
                    movement_type="addition",
                    quantity_change=total_sold,
                    stock_before=stock_before,
                    stock_after=stock_after,
                    reference_type="manual",
                    notes="SYN90: Historical stock replenishment for synthetic sales",
                    created_by=admin_id,
                    created_at=replenish_dt,
                )
            )

        sales_count = 0
        sale_items_count = 0
        total_revenue = Decimal("0.00")

        for day_idx, (sale_dt, day_qtys) in enumerate(daily_plan, start=1):
            subtotal = Decimal("0.00")
            items_to_add = []
            for sku, qty in day_qtys.items():
                if qty <= 0:
                    continue
                prod = products_by_sku[sku]
                line_total = (prod.selling_price * qty).quantize(Decimal("0.01"))
                subtotal += line_total
                items_to_add.append((sku, prod, qty, prod.selling_price, line_total))

            if not items_to_add:
                continue

            sale = Sale(
                invoice_number=f"INV-SYN90-{day_idx:03d}",
                user_id=admin_id,
                subtotal=subtotal,
                discount_amount=Decimal("0.00"),
                tax_amount=Decimal("0.00"),
                total_amount=subtotal,
                payment_method=random.choice(["cash", "card", "upi"]),
                status="completed",
                notes="SYN90: Synthetic historical sale",
                sale_date=sale_dt,
                created_at=sale_dt,
            )
            db.add(sale)
            db.flush()
            sales_count += 1
            total_revenue += subtotal

            for sku, prod, qty, unit_price, line_total in items_to_add:
                db.add(
                    SaleItem(
                        sale_id=sale.id,
                        product_id=prod.id,
                        quantity=qty,
                        unit_price=unit_price,
                        total_price=line_total,
                    )
                )
                sale_items_count += 1

                s_before = running_stock[sku]
                s_after = s_before - qty
                assert s_after >= 0, f"Negative stock for {sku}"
                running_stock[sku] = s_after

                db.add(
                    InventoryMovement(
                        product_id=prod.id,
                        movement_type="sale",
                        quantity_change=-qty,
                        stock_before=s_before,
                        stock_after=s_after,
                        reference_type="sale",
                        reference_id=sale.id,
                        notes=f"SYN90: Sale {sale.invoice_number}",
                        created_by=admin_id,
                        created_at=sale_dt,
                    )
                )

        # Verify final running_stock matches untouched prod.current_stock
        for sku, prod in products_by_sku.items():
            assert running_stock[sku] == prod.current_stock, (
                f"Stock mismatch for {sku}: {running_stock[sku]} != {prod.current_stock}"
            )

        db.commit()

        print("=== SYN90 SEEDING SUMMARY ===")
        print(f"Date Range: {start_date.date()} to {(start_date + timedelta(days=89)).date()}")
        print(f"Sales Generated: {sales_count}")
        print(f"Sale Items Generated: {sale_items_count}")
        print(f"Total Historical Revenue: {total_revenue:.2f}")
        for sku, prod in products_by_sku.items():
            sold = totals_by_sku[sku]
            print(f"  {prod.name} ({prod.sku}): total_sold={sold}, avg_daily={sold/90:.2f}, final_stock={prod.current_stock}")
    finally:
        db.close()


if __name__ == "__main__":
    seed_90_days()
