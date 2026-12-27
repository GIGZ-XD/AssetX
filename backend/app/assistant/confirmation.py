from datetime import datetime, timedelta, timezone
import uuid
from fastapi import HTTPException, status

_PENDING_ACTIONS: dict[str, dict] = {}
ACTION_TTL_MINUTES = 15


def store_pending_action(user_id: int, business_id: int, action: str, resolved_params: dict, preview: dict) -> str:
    action_id = uuid.uuid4().hex
    _PENDING_ACTIONS[action_id] = {
        "action_id": action_id,
        "user_id": user_id,
        "business_id": business_id,
        "action": action,
        "resolved_params": resolved_params,
        "preview": preview,
        "executed": False,
        "expires_at": datetime.now(timezone.utc) + timedelta(minutes=ACTION_TTL_MINUTES),
    }
    return action_id


def consume_pending_action(action_id: str, user_id: int, business_id: int) -> dict:
    entry = _PENDING_ACTIONS.get(action_id)
    if not entry:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Pending action not found or expired.")
    if entry["user_id"] != user_id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Not authorized for this action.")
    if entry["business_id"] != business_id:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Active business changed since preview. Please re-issue the command in the target business.",
        )
    if entry["executed"]:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="This action has already been executed.")
    if datetime.now(timezone.utc) > entry["expires_at"]:
        _PENDING_ACTIONS.pop(action_id, None)
        raise HTTPException(status_code=status.HTTP_410_GONE, detail="Pending action has expired.")
    entry["executed"] = True
    return entry


def cancel_pending_action(action_id: str, user_id: int, business_id: int) -> None:
    entry = _PENDING_ACTIONS.get(action_id)
    if entry and entry["user_id"] == user_id and entry["business_id"] == business_id:
        _PENDING_ACTIONS.pop(action_id, None)
