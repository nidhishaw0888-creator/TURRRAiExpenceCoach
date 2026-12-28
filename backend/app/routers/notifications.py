from typing import Dict, List

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pymongo.database import Database

from ..database import get_db
from ..models import (
    NotificationResponse,
    NotificationSettingsResponse,
    NotificationSettingsUpdateRequest,
)
from ..security import get_current_user
from ..services.notification_service import (
    evaluate_scheduled_reminders,
    get_notification_settings,
    update_notification_settings,
)

router = APIRouter(prefix="/notifications", tags=["Notifications"])


@router.get("", response_model=List[NotificationResponse])
def list_notifications(
    unread_only: bool = Query(default=False),
    limit: int = Query(default=60, ge=1, le=200),
    current_user: Dict = Depends(get_current_user),
    db: Database = Depends(get_db),
) -> List[NotificationResponse]:
    query: Dict = {"user_id": current_user["user_id"]}
    if unread_only:
        query["is_read"] = False
    docs = list(
        db.notifications.find(query, {"_id": 0})
        .sort("created_at", -1)
        .limit(limit)
    )
    return [NotificationResponse(**d) for d in docs]


@router.patch("/read-all")
def mark_all_notifications_read(
    current_user: Dict = Depends(get_current_user),
    db: Database = Depends(get_db),
) -> Dict:
    res = db.notifications.update_many(
        {"user_id": current_user["user_id"], "is_read": False},
        {"$set": {"is_read": True}},
    )
    return {"updated": res.modified_count}


@router.get("/settings", response_model=NotificationSettingsResponse)
def read_settings(
    current_user: Dict = Depends(get_current_user),
    db: Database = Depends(get_db),
) -> NotificationSettingsResponse:
    settings = get_notification_settings(db, current_user["user_id"])
    return NotificationSettingsResponse(**settings)


@router.patch("/settings", response_model=NotificationSettingsResponse)
def save_settings(
    payload: NotificationSettingsUpdateRequest,
    current_user: Dict = Depends(get_current_user),
    db: Database = Depends(get_db),
) -> NotificationSettingsResponse:
    updated = update_notification_settings(
        db=db,
        user_id=current_user["user_id"],
        browser_enabled=payload.browser_enabled,
        push_enabled=payload.push_enabled,
        reminder_time=payload.reminder_time,
        preferences=payload.preferences,
    )
    return NotificationSettingsResponse(**updated)


@router.post("/evaluate")
def run_reminder_evaluation(
    current_user: Dict = Depends(get_current_user),
    db: Database = Depends(get_db),
) -> Dict:
    created = evaluate_scheduled_reminders(db, user_id=current_user["user_id"])
    return {"created_notifications": created}


@router.patch("/{notification_id}/read", response_model=NotificationResponse)
def mark_notification_read(
    notification_id: str,
    current_user: Dict = Depends(get_current_user),
    db: Database = Depends(get_db),
) -> NotificationResponse:
    doc = db.notifications.find_one(
        {"notification_id": notification_id, "user_id": current_user["user_id"]},
        {"_id": 0},
    )
    if not doc:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Notification not found.",
        )

    db.notifications.update_one(
        {"notification_id": notification_id, "user_id": current_user["user_id"]},
        {"$set": {"is_read": True}},
    )
    doc["is_read"] = True
    return NotificationResponse(**doc)
