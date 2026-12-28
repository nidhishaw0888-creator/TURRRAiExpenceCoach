from typing import Dict, List

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pymongo.database import Database

from ..database import get_db
from ..models import AlertResponse
from ..security import get_current_user

router = APIRouter(prefix="/alerts", tags=["Alerts"])


@router.get("", response_model=List[AlertResponse])
def list_alerts(
    unread_only: bool = Query(default=False),
    limit: int = Query(default=50, ge=1, le=200),
    current_user: Dict = Depends(get_current_user),
    db: Database = Depends(get_db),
) -> List[AlertResponse]:
    query: Dict = {"user_id": current_user["user_id"]}
    if unread_only:
        query["is_read"] = False
    docs = list(
        db.alerts.find(query, {"_id": 0})
        .sort("created_at", -1)
        .limit(limit)
    )
    return [AlertResponse(**d) for d in docs]


@router.patch("/{alert_id}/read", response_model=AlertResponse)
def mark_alert_read(
    alert_id: str,
    current_user: Dict = Depends(get_current_user),
    db: Database = Depends(get_db),
) -> AlertResponse:
    alert = db.alerts.find_one(
        {"alert_id": alert_id, "user_id": current_user["user_id"]},
        {"_id": 0},
    )
    if not alert:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Alert not found.",
        )

    db.alerts.update_one(
        {"alert_id": alert_id, "user_id": current_user["user_id"]},
        {"$set": {"is_read": True}},
    )
    alert["is_read"] = True
    return AlertResponse(**alert)
