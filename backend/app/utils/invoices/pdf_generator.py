import io
from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle


def _cur_safe(symbol: str) -> str:
    return "Rs. " if symbol == "₹" else symbol


def generate_customer_receipt_pdf(data: dict, thermal: bool = False) -> bytes:
    buf = io.BytesIO()
    pagesize = (80 * mm, 220 * mm) if thermal else A4
    margin = 5 * mm if thermal else 18 * mm
    doc = SimpleDocTemplate(buf, pagesize=pagesize, leftMargin=margin, rightMargin=margin, topMargin=margin, bottomMargin=margin)
    styles = getSampleStyleSheet()
    cur = _cur_safe(data["business"].get("currency_symbol", "$"))

    elements = [
        Paragraph(f"<b>{data['business']['name']}</b>", styles["Title" if not thermal else "Heading3"]),
    ]
    if data["business"].get("address"):
        elements.append(Paragraph(data["business"]["address"], styles["Normal"]))
    if data["business"].get("phone"):
        elements.append(Paragraph(f"Tel: {data['business']['phone']}", styles["Normal"]))
    if data["business"].get("tax_id"):
        elements.append(Paragraph(f"Tax ID: {data['business']['tax_id']}", styles["Normal"]))

    elements.append(Spacer(1, 8))
    elements.append(Paragraph(f"<b>Receipt:</b> {data['invoice_number']}", styles["Normal"]))
    elements.append(Paragraph(f"<b>Date:</b> {data['sale_date'][:19].replace('T', ' ')}", styles["Normal"]))
    elements.append(Paragraph(f"<b>Payment:</b> {data['payment_method'].upper()}", styles["Normal"]))
    elements.append(Spacer(1, 8))

    headers = ["#", "Item", "Qty", "Price", "Total"]
    rows = [headers] + [
        [str(i["sr"]), i["product_name"][:28], f"{i['quantity']} {i['unit']}", f"{cur}{i['unit_price']:.2f}", f"{cur}{i['line_total']:.2f}"]
        for i in data["items"]
    ]
    table = Table(rows, repeatRows=1)
    table.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#f1f5f9")),
        ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
        ("FONTSIZE", (0, 0), (-1, -1), 7 if thermal else 9),
        ("ALIGN", (2, 0), (-1, -1), "RIGHT"),
        ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#cbd5e1")),
    ]))
    elements.append(table)
    elements.append(Spacer(1, 8))
    elements.append(Paragraph(f"Subtotal: {cur}{data['subtotal']:.2f}", styles["Normal"]))
    if data["discount_amount"] > 0:
        elements.append(Paragraph(f"Discount: -{cur}{data['discount_amount']:.2f}", styles["Normal"]))
    if data["tax_amount"] > 0:
        elements.append(Paragraph(f"Tax: {cur}{data['tax_amount']:.2f}", styles["Normal"]))
    elements.append(Paragraph(f"<b>Grand Total: {cur}{data['total_amount']:.2f}</b>", styles["Heading3"]))
    elements.append(Spacer(1, 10))
    elements.append(Paragraph("Thank you for your business!", styles["Normal"]))

    doc.build(elements)
    return buf.getvalue()


def generate_owner_invoice_pdf(data: dict) -> bytes:
    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=A4, leftMargin=16 * mm, rightMargin=16 * mm, topMargin=16 * mm, bottomMargin=16 * mm)
    styles = getSampleStyleSheet()
    cur = _cur_safe(data["business"].get("currency_symbol", "$"))

    elements = [
        Paragraph(f"<b>{data['classification']}</b>", styles["Normal"]),
        Paragraph(f"<b>{data['title']}</b>", styles["Title"]),
        Paragraph(f"{data['business']['name']} — {data['invoice_number']} ({data['sale_date'][:19].replace('T', ' ')})", styles["Normal"]),
        Spacer(1, 10),
    ]

    headers = ["#", "Product", "SKU", "Qty", "Cost", "Price", "Total Cost", "Sales", "Gross Profit", "Margin %"]
    rows = [headers] + [
        [
            str(i["sr"]),
            i["product_name"][:20],
            i["sku"],
            str(i["quantity"]),
            f"{cur}{i['unit_cost']:.2f}",
            f"{cur}{i['unit_price']:.2f}",
            f"{cur}{i['total_cost']:.2f}",
            f"{cur}{i['total_sales']:.2f}",
            f"{cur}{i['gross_profit']:.2f}",
            f"{i['margin_pct']:.1f}%",
        ]
        for i in data["items"]
    ]
    table = Table(rows, repeatRows=1)
    table.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#0f172a")),
        ("TEXTCOLOR", (0, 0), (-1, 0), colors.whitesmoke),
        ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
        ("FONTSIZE", (0, 0), (-1, -1), 8),
        ("ALIGN", (3, 0), (-1, -1), "RIGHT"),
        ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor("#cbd5e1")),
    ]))
    elements.append(table)
    elements.append(Spacer(1, 10))
    s = data["summary"]
    elements.append(Paragraph(f"Net Sales Revenue: {cur}{s['net_sales_revenue']:.2f} | Total COGS: {cur}{s['total_cogs']:.2f}", styles["Normal"]))
    elements.append(Paragraph(f"<b>Gross Profit: {cur}{s['gross_profit']:.2f} ({s['gross_profit_margin_pct']:.1f}%)</b>", styles["Heading3"]))
    if data.get("has_estimated_cost"):
        elements.append(Paragraph("<i>Note: Some older items use current product cost as an estimate.</i>", styles["Normal"]))

    doc.build(elements)
    return buf.getvalue()
