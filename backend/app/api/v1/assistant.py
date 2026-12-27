from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.assistant.agent import execute_action, handle_chat
from app.assistant.confirmation import cancel_pending_action, consume_pending_action
from app.assistant.ollama_client import ollama_client
from app.assistant.schemas import ActionConfirmRequest, ChatRequest
from app.core.business_context import get_active_business
from app.core.dependencies import get_current_user
from app.database.connection import get_db
from app.models.business import Business
from app.models.user import User

router = APIRouter(prefix="/assistant", tags=["AI Assistant"])


@router.get("/status")
def assistant_status(_: User = Depends(get_current_user)):
    return ollama_client.check_status()


@router.post("/chat")
def assistant_chat(
    payload: ChatRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    biz: Business = Depends(get_active_business),
):
    return handle_chat(db, current_user.id, biz, payload.message)


@router.post("/confirm")
def assistant_confirm(
    payload: ActionConfirmRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
    biz: Business = Depends(get_active_business),
):
    entry = consume_pending_action(payload.action_id, current_user.id, biz.id)
    params = dict(entry["resolved_params"])
    if payload.override_params:
        for k, v in payload.override_params.items():
            if k in ("name", "sku", "purchase_price", "selling_price", "current_stock", "min_stock_threshold", "category_id", "quantity"):
                params[k] = v
    return execute_action(db, current_user.id, biz.id, entry["action"], params)


@router.post("/cancel")
def assistant_cancel(
    payload: ActionConfirmRequest,
    current_user: User = Depends(get_current_user),
    biz: Business = Depends(get_active_business),
):
    cancel_pending_action(payload.action_id, current_user.id, biz.id)
    return {"type": "message", "reply": "Action cancelled."}
