import pandas as pd
from sqlalchemy.orm import Session

from app.models.product import Product
from app.models.sale import Sale, SaleItem


def extract_daily_sales_dataframe(db: Session, business_id: int) -> pd.DataFrame:
    """Extract historical daily product sales from SQLite for a specific business."""
    rows = (
        db.query(
            Sale.sale_date,
            SaleItem.product_id,
            Product.name.label("product_name"),
            SaleItem.quantity,
        )
        .join(SaleItem, SaleItem.sale_id == Sale.id)
        .join(Product, Product.id == SaleItem.product_id)
        .filter(Sale.business_id == business_id, Sale.status == "completed")
        .all()
    )

    if not rows:
        return pd.DataFrame(columns=["date", "product_id", "product_name", "quantity"])

    df = pd.DataFrame(rows, columns=["sale_date", "product_id", "product_name", "quantity"])
    df["date"] = pd.to_datetime(df["sale_date"]).dt.normalize()
    daily = (
        df.groupby(["date", "product_id", "product_name"], as_index=False)["quantity"]
        .sum()
        .sort_values(["product_id", "date"])
    )
    return daily
