from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.assistant.agent import execute_action, handle_chat
from app.assistant.confirmation import cancel_pending_action, consume_pending_action
from app.assistant.ollama_client import ollama_client
from app.assistant.schemas import ActionConfirmRequest, ChatRequest
from app.core.dependencies import get_current_user
from app.database.connection import get_db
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
):
    return handle_chat(db, current_user.id, payload.message)


@router.post("/confirm")
def assistant_confirm(
    payload: ActionConfirmRequest,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    entry = consume_pending_action(payload.action_id, current_user.id)
    return execute_action(db, current_user.id, entry["action"], entry["resolved_params"])


@router.post("/cancel")
def assistant_cancel(
    payload: ActionConfirmRequest,
    current_user: User = Depends(get_current_user),
):
    cancel_pending_action(payload.action_id, current_user.id)
    return {"type": "message", "reply": "Action cancelled."}
