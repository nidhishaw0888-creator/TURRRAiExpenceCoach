from datetime import datetime, timezone
from typing import Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pymongo.database import Database

from ..database import get_db
from ..metrics import MANUAL_CATEGORIZATIONS_TOTAL
from ..models import (
    IngestResult,
    ManualCategorizeRequest,
    TransactionBatchIngestRequest,
    TransactionIngestRequest,
    TransactionResponse,
    TransactionUpdateRequest,
)
from ..security import get_current_user
from ..services.budget_service import recalculate_monthly_summary
from ..services.categorizer import save_merchant_rule
from ..services.savings_service import get_savings_summary
from ..services.transaction_service import ingest_sms_transaction

router = APIRouter(prefix="/transactions", tags=["Transactions"])


@router.post("/ingest", response_model=IngestResult, status_code=status.HTTP_201_CREATED)
def ingest_transaction(
    payload: TransactionIngestRequest,
    current_user: Dict = Depends(get_current_user),
    db: Database = Depends(get_db),
) -> IngestResult:
    result = ingest_sms_transaction(
        db=db,
        user_id=current_user["user_id"],
        sms_text=payload.sms_text,
        sender=payload.sender,
        received_at=payload.received_at,
        source=payload.source or "android_sms",
    )
    return IngestResult(**result)


@router.post("/ingest/batch", response_model=List[IngestResult])
def ingest_batch_transactions(
    payload: TransactionBatchIngestRequest,
    current_user: Dict = Depends(get_current_user),
    db: Database = Depends(get_db),
) -> List[IngestResult]:
    results = []
    for item in payload.messages:
        res = ingest_sms_transaction(
            db=db,
            user_id=current_user["user_id"],
            sms_text=item.sms_text,
            sender=item.sender,
            received_at=item.received_at,
            source=item.source or "android_sms",
        )
        results.append(IngestResult(**res))
    return results


@router.get("", response_model=List[TransactionResponse])
def list_transactions(
    search: Optional[str] = Query(default=None),
    category: Optional[str] = Query(default=None),
    transaction_type: Optional[str] = Query(default=None),
    bank_name: Optional[str] = Query(default=None),
    categorization_status: Optional[str] = Query(default=None),
    start_date: Optional[str] = Query(default=None),
    end_date: Optional[str] = Query(default=None),
    month: Optional[int] = Query(default=None, ge=1, le=12),
    year: Optional[int] = Query(default=None, ge=2020, le=2100),
    limit: int = Query(default=200, ge=1, le=500),
    current_user: Dict = Depends(get_current_user),
    db: Database = Depends(get_db),
) -> List[TransactionResponse]:
    query: Dict = {"user_id": current_user["user_id"]}

    if category and category != "All":
        query["category"] = category
    if transaction_type in ("debit", "credit"):
        query["transaction_type"] = transaction_type
    if bank_name and bank_name != "All":
        query["bank_name"] = bank_name
    if categorization_status in ("pending", "confirmed"):
        query["categorization_status"] = categorization_status

    date_filter: Dict = {}
    if month and year:
        start = datetime(year, month, 1, tzinfo=timezone.utc)
        end = (
            datetime(year + 1, 1, 1, tzinfo=timezone.utc)
            if month == 12
            else datetime(year, month + 1, 1, tzinfo=timezone.utc)
        )
        date_filter["$gte"] = start
        date_filter["$lt"] = end
    else:
        if start_date:
            try:
                parsed_start = datetime.fromisoformat(start_date.replace("Z", "+00:00"))
                if parsed_start.tzinfo is None:
                    parsed_start = parsed_start.replace(tzinfo=timezone.utc)
                date_filter["$gte"] = parsed_start
            except ValueError:
                pass
        if end_date:
            try:
                parsed_end = datetime.fromisoformat(end_date.replace("Z", "+00:00"))
                if parsed_end.tzinfo is None:
                    parsed_end = parsed_end.replace(tzinfo=timezone.utc)
                if len(end_date) == 10:
                    parsed_end = parsed_end.replace(hour=23, minute=59, second=59)
                date_filter["$lte"] = parsed_end
            except ValueError:
                pass

    if date_filter:
        query["date"] = date_filter

    if search and search.strip():
        pattern = search.strip()
        query["$or"] = [
            {"merchant": {"$regex": pattern, "$options": "i"}},
            {"description": {"$regex": pattern, "$options": "i"}},
            {"custom_reason": {"$regex": pattern, "$options": "i"}},
            {"bank_name": {"$regex": pattern, "$options": "i"}},
        ]

    docs = list(
        db.transactions.find(query, {"_id": 0, "dedupe_hash": 0})
        .sort("date", -1)
        .limit(limit)
    )
    return [TransactionResponse(**d) for d in docs]


@router.get("/{transaction_id}", response_model=TransactionResponse)
def get_transaction(
    transaction_id: str,
    current_user: Dict = Depends(get_current_user),
    db: Database = Depends(get_db),
) -> TransactionResponse:
    tx = db.transactions.find_one(
        {"transaction_id": transaction_id, "user_id": current_user["user_id"]},
        {"_id": 0, "dedupe_hash": 0},
    )
    if not tx:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Transaction not found.",
        )
    return TransactionResponse(**tx)


@router.patch("/{transaction_id}/categorize", response_model=TransactionResponse)
def manual_categorize_transaction(
    transaction_id: str,
    payload: ManualCategorizeRequest,
    current_user: Dict = Depends(get_current_user),
    db: Database = Depends(get_db),
) -> TransactionResponse:
    tx = db.transactions.find_one(
        {"transaction_id": transaction_id, "user_id": current_user["user_id"]},
    )
    if not tx:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Transaction not found.",
        )

    update_fields = {
        "category": payload.category,
        "custom_reason": payload.custom_reason if payload.category == "Others" else None,
        "categorization_status": "confirmed",
        "confidence_score": 1.0,
        "is_bank_charge": payload.category == "Bank Charges",
    }
    db.transactions.update_one(
        {"transaction_id": transaction_id, "user_id": current_user["user_id"]},
        {"$set": update_fields},
    )

    db.alerts.update_many(
        {
            "user_id": current_user["user_id"],
            "transaction_id": transaction_id,
            "alert_type": "pending_categorization",
        },
        {"$set": {"is_read": True}},
    )
    db.notifications.update_many(
        {
            "user_id": current_user["user_id"],
            "related_transaction_id": transaction_id,
            "notification_type": "pending_categorization",
        },
        {"$set": {"is_read": True}},
    )

    save_merchant_rule(
        db=db,
        user_id=current_user["user_id"],
        merchant=tx.get("merchant", ""),
        category=payload.category,
        custom_reason=payload.custom_reason if payload.category == "Others" else None,
    )

    tx_date = tx["date"]
    recalculate_monthly_summary(
        db, current_user["user_id"], tx_date.month, tx_date.year, check_alerts=False
    )
    get_savings_summary(
        db, current_user["user_id"], tx_date.month, tx_date.year, trigger_notifications=False
    )
    MANUAL_CATEGORIZATIONS_TOTAL.labels(category=payload.category).inc()

    updated = db.transactions.find_one(
        {"transaction_id": transaction_id, "user_id": current_user["user_id"]},
        {"_id": 0, "dedupe_hash": 0},
    )
    return TransactionResponse(**updated)


@router.patch("/{transaction_id}", response_model=TransactionResponse)
def update_transaction(
    transaction_id: str,
    payload: TransactionUpdateRequest,
    current_user: Dict = Depends(get_current_user),
    db: Database = Depends(get_db),
) -> TransactionResponse:
    tx = db.transactions.find_one(
        {"transaction_id": transaction_id, "user_id": current_user["user_id"]},
    )
    if not tx:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Transaction not found.",
        )

    updates: Dict = {}
    if payload.merchant is not None:
        updates["merchant"] = payload.merchant.strip()
    if payload.description is not None:
        updates["description"] = payload.description.strip()
    if payload.category is not None:
        updates["category"] = payload.category
        updates["categorization_status"] = "confirmed"
        updates["confidence_score"] = 1.0
        updates["is_bank_charge"] = payload.category == "Bank Charges"
        updates["custom_reason"] = (
            payload.custom_reason if payload.category == "Others" else None
        )
    elif payload.custom_reason is not None:
        updates["custom_reason"] = payload.custom_reason.strip()

    if updates:
        db.transactions.update_one(
            {"transaction_id": transaction_id, "user_id": current_user["user_id"]},
            {"$set": updates},
        )
        if "category" in updates:
            save_merchant_rule(
                db=db,
                user_id=current_user["user_id"],
                merchant=updates.get("merchant", tx.get("merchant", "")),
                category=updates["category"],
                custom_reason=updates.get("custom_reason"),
            )
            db.alerts.update_many(
                {
                    "user_id": current_user["user_id"],
                    "transaction_id": transaction_id,
                    "alert_type": "pending_categorization",
                },
                {"$set": {"is_read": True}},
            )
            db.notifications.update_many(
                {
                    "user_id": current_user["user_id"],
                    "related_transaction_id": transaction_id,
                    "notification_type": "pending_categorization",
                },
                {"$set": {"is_read": True}},
            )

    tx_date = tx["date"]
    recalculate_monthly_summary(
        db, current_user["user_id"], tx_date.month, tx_date.year, check_alerts=False
    )
    get_savings_summary(
        db, current_user["user_id"], tx_date.month, tx_date.year, trigger_notifications=False
    )

    updated = db.transactions.find_one(
        {"transaction_id": transaction_id, "user_id": current_user["user_id"]},
        {"_id": 0, "dedupe_hash": 0},
    )
    return TransactionResponse(**updated)


@router.delete("/{transaction_id}", status_code=status.HTTP_200_OK)
def delete_transaction(
    transaction_id: str,
    current_user: Dict = Depends(get_current_user),
    db: Database = Depends(get_db),
) -> Dict:
    tx = db.transactions.find_one(
        {"transaction_id": transaction_id, "user_id": current_user["user_id"]},
    )
    if not tx:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Transaction not found.",
        )

    db.transactions.delete_one(
        {"transaction_id": transaction_id, "user_id": current_user["user_id"]}
    )
    db.alerts.delete_many(
        {"transaction_id": transaction_id, "user_id": current_user["user_id"]}
    )
    db.notifications.delete_many(
        {"related_transaction_id": transaction_id, "user_id": current_user["user_id"]}
    )

    tx_date = tx["date"]
    recalculate_monthly_summary(
        db, current_user["user_id"], tx_date.month, tx_date.year, check_alerts=False
    )
    get_savings_summary(
        db, current_user["user_id"], tx_date.month, tx_date.year, trigger_notifications=False
    )
    return {"message": "Transaction deleted successfully.", "transaction_id": transaction_id}
