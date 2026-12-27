from fastapi import APIRouter, Depends
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.api.v1 import ai, analytics, assistant, auth, businesses, expenses, imports, insights, inventory, invoices, products, purchases, sales, suppliers
from app.database.connection import get_db

api_router = APIRouter()
api_router.include_router(auth.router)
api_router.include_router(businesses.router)
api_router.include_router(suppliers.router)
api_router.include_router(products.router)
api_router.include_router(inventory.router)
api_router.include_router(sales.router)
api_router.include_router(purchases.router)
api_router.include_router(analytics.router)
api_router.include_router(ai.router)
api_router.include_router(imports.router)
api_router.include_router(assistant.router)
api_router.include_router(expenses.router)
api_router.include_router(invoices.router)
api_router.include_router(insights.router)


@api_router.get("/health", tags=["Health"])
def health_check(db: Session = Depends(get_db)):
    """Verify API and local SQLite database connectivity."""
    db.execute(text("SELECT 1"))
    return {"status": "ok", "database": "connected", "service": "AssetX"}
