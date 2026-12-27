import json
import uuid
from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.core.business_context import get_active_business
from app.core.dependencies import get_current_user
from app.database.connection import get_db
from app.imports.column_mapper import detect_import_type, suggest_column_mapping
from app.imports.import_service import execute_import
from app.imports.import_validator import validate_import_rows
from app.imports.spreadsheet_parser import parse_spreadsheet
from app.models.business import Business
from app.models.import_history import ImportHistory
from app.models.user import User

router = APIRouter(prefix="/imports", tags=["Data Import"])

_PENDING_PREVIEWS: dict[str, dict] = {}


class ImportExecuteRequest(BaseModel):
    import_type: str
    valid_rows: list[dict]
    affect_stock: bool = False
    filename: str = "upload.csv"
    file_hash: str | None = None
    allow_duplicate_file: bool = False
    preview_id: str | None = None


@router.post("/preview")
async def preview_import(
    file: UploadFile = File(...),
    import_type: str | None = Form(default=None),
    column_mapping: str | None = Form(default=None),
    sheet_name: str | None = Form(default=None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    biz: Business = Depends(get_active_business),
):
    parsed = await parse_spreadsheet(file, sheet_name=sheet_name)
    detected_type = import_type or detect_import_type(parsed["headers"])
    mapping = json.loads(column_mapping) if column_mapping else suggest_column_mapping(parsed["headers"], detected_type)
    validation = validate_import_rows(db, biz.id, detected_type, parsed["rows"], mapping, file_hash=parsed["file_hash"])

    preview_id = uuid.uuid4().hex
    _PENDING_PREVIEWS[preview_id] = {
        "user_id": current_user.id,
        "business_id": biz.id,
        "import_type": detected_type,
        "file_hash": parsed["file_hash"],
        "used": False,
    }

    return {
        "preview_id": preview_id,
        "business_id": biz.id,
        "business_name": biz.name,
        "filename": parsed["filename"],
        "file_hash": parsed["file_hash"],
        "sheet_names": parsed["sheet_names"],
        "active_sheet": parsed["active_sheet"],
        "headers": parsed["headers"],
        "import_type": detected_type,
        "column_mapping": mapping,
        **validation,
    }


@router.post("/execute")
def execute_import_endpoint(
    payload: ImportExecuteRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    biz: Business = Depends(get_active_business),
):
    if payload.preview_id:
        meta = _PENDING_PREVIEWS.get(payload.preview_id)
        if not meta:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Import preview not found or expired.")
        if meta["user_id"] != current_user.id:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not authorized for this import preview.")
        if meta["business_id"] != biz.id:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Active business changed since preview. Please re-upload in the target business.",
            )
        if meta["used"]:
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="This import preview has already been executed.")
        meta["used"] = True

    return execute_import(
        db,
        business_id=biz.id,
        import_type=payload.import_type,
        valid_rows=payload.valid_rows,
        affect_stock=payload.affect_stock,
        user_id=current_user.id,
        filename=payload.filename,
        file_hash=payload.file_hash,
        allow_duplicate_file=payload.allow_duplicate_file,
    )


@router.get("/history")
def list_import_history(db: Session = Depends(get_db), biz: Business = Depends(get_active_business)):
    rows = (
        db.query(ImportHistory)
        .filter(ImportHistory.business_id == biz.id)
        .order_by(ImportHistory.created_at.desc())
        .limit(50)
        .all()
    )
    return [
        {
            "id": r.id,
            "business_id": r.business_id,
            "filename": r.filename,
            "file_hash": r.file_hash,
            "import_type": r.import_type,
            "imported_count": r.imported_count,
            "affect_stock": r.affect_stock,
            "created_at": r.created_at.isoformat(),
        }
        for r in rows
    ]
