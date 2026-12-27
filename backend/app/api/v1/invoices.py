from fastapi import APIRouter, Depends
from fastapi.responses import Response
from sqlalchemy.orm import Session

from app.core.business_context import get_active_business
from app.core.dependencies import require_manager_or_admin
from app.database.connection import get_db
from app.models.business import Business
from app.models.user import User
from app.services import invoice_service
from app.utils.invoices.pdf_generator import generate_customer_receipt_pdf, generate_owner_invoice_pdf

router = APIRouter(prefix="/invoices", tags=["Invoices & Receipts"])


@router.get("/{sale_id}/customer")
def get_customer_receipt(
    sale_id: int,
    db: Session = Depends(get_db),
    biz: Business = Depends(get_active_business),
):
    return invoice_service.get_customer_receipt_data(db, biz.id, sale_id)


@router.get("/{sale_id}/customer/pdf")
def download_customer_receipt_pdf(
    sale_id: int,
    paper: str = "a4",
    db: Session = Depends(get_db),
    biz: Business = Depends(get_active_business),
):
    data = invoice_service.get_customer_receipt_data(db, biz.id, sale_id)
    pdf_bytes = generate_customer_receipt_pdf(data, thermal=(paper == "thermal"))
    filename = f"Customer_{data['invoice_number']}.pdf"
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f"attachment; filename={filename}"},
    )


@router.get("/{sale_id}/owner")
def get_owner_invoice(
    sale_id: int,
    db: Session = Depends(get_db),
    biz: Business = Depends(get_active_business),
    _: User = Depends(require_manager_or_admin),
):
    return invoice_service.get_owner_invoice_data(db, biz.id, sale_id)


@router.get("/{sale_id}/owner/pdf")
def download_owner_invoice_pdf(
    sale_id: int,
    db: Session = Depends(get_db),
    biz: Business = Depends(get_active_business),
    _: User = Depends(require_manager_or_admin),
):
    data = invoice_service.get_owner_invoice_data(db, biz.id, sale_id)
    pdf_bytes = generate_owner_invoice_pdf(data)
    filename = f"Internal_{data['invoice_number']}.pdf"
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={"Content-Disposition": f"attachment; filename={filename}"},
    )
