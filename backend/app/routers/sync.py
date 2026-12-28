from typing import Dict

from fastapi import APIRouter, Depends
from pymongo.database import Database

from ..config import get_settings
from ..database import db_manager, get_db
from ..models import SyncStatusResponse
from ..security import get_current_user

router = APIRouter(prefix="/sync", tags=["Sync Status"])


@router.get("/status", response_model=SyncStatusResponse)
def get_sync_status(
    current_user: Dict = Depends(get_current_user),
    db: Database = Depends(get_db),
) -> SyncStatusResponse:
    settings = get_settings()
    sync_doc = db.sync_status.find_one(
        {"user_id": current_user["user_id"]}, {"_id": 0}
    )
    total_tx = db.transactions.count_documents({"user_id": current_user["user_id"]})
    last_tx = db.transactions.find_one(
        {"user_id": current_user["user_id"]},
        {"created_at": 1, "_id": 0},
        sort=[("created_at", -1)],
    )
    last_synced = None
    if sync_doc and sync_doc.get("last_synced_at"):
        last_synced = sync_doc["last_synced_at"]
    elif last_tx and last_tx.get("created_at"):
        last_synced = last_tx["created_at"]

    connected = bool(sync_doc and sync_doc.get("connection_status") == "connected") or total_tx > 0
    return SyncStatusResponse(
        data_source=sync_doc.get("data_source", "android_sms") if sync_doc else "android_sms",
        connection_status="connected" if connected else "disconnected",
        last_synced_at=last_synced,
        total_transactions=total_tx,
        database_mode="mongomock" if db_manager.is_mock else "mongodb",
        ai_configured=bool(settings.GROQ_API_KEY),
    )
