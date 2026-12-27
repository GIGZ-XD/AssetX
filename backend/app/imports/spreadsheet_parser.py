import hashlib
import io
from fastapi import HTTPException, UploadFile, status
import pandas as pd

MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024  # 10 MB
MAX_ROWS = 5000


async def parse_spreadsheet(file: UploadFile, sheet_name: str | None = None) -> dict:
    """Parse an uploaded .csv or .xlsx file into headers, sheet names, and row dicts."""
    filename = (file.filename or "").lower()
    if not (filename.endswith(".csv") or filename.endswith(".xlsx")):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Unsupported file type. Please upload a .csv or .xlsx file.",
        )

    raw = await file.read()
    file_hash = hashlib.sha256(raw).hexdigest()
    if len(raw) > MAX_FILE_SIZE_BYTES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="File exceeds maximum allowed size of 10 MB.",
        )
    if len(raw) == 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded file is empty.",
        )

    try:
        if filename.endswith(".csv"):
            df = pd.read_csv(io.BytesIO(raw))
            sheet_names = ["Sheet1"]
            active_sheet = "Sheet1"
        else:
            xl = pd.ExcelFile(io.BytesIO(raw), engine="openpyxl")
            sheet_names = xl.sheet_names
            active_sheet = sheet_name if sheet_name in sheet_names else sheet_names[0]
            df = xl.parse(active_sheet)
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Failed to parse spreadsheet: {exc}",
        )

    if len(df) > MAX_ROWS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Spreadsheet exceeds maximum row limit of {MAX_ROWS} rows.",
        )

    df = df.dropna(how="all").fillna("")
    headers = [str(c).strip() for c in df.columns.tolist()]
    rows = []
    for _, row in df.iterrows():
        rows.append({str(k).strip(): (v.item() if hasattr(v, "item") else v) for k, v in row.items()})

    return {
        "filename": file.filename,
        "file_hash": file_hash,
        "sheet_names": sheet_names,
        "active_sheet": active_sheet,
        "headers": headers,
        "row_count": len(rows),
        "rows": rows,
    }
