import uuid
from datetime import datetime, timezone
from typing import Dict, Optional

from pymongo.database import Database
from pymongo.errors import DuplicateKeyError

from ..metrics import SMS_INGESTED_TOTAL
from .budget_service import (
    _create_alert_if_new,
    check_unusual_transaction,
    recalculate_monthly_summary,
)
from .categorizer import classify_transaction
from .savings_service import get_savings_summary
from .sms_parser import parse_sms_message


def update_sync_status(
    db: Database, user_id: str, data_source: str = "android_sms"
) -> None:
    now = datetime.now(timezone.utc)
    db.sync_status.update_one(
        {"user_id": user_id},
        {
            "$set": {
                "user_id": user_id,
                "data_source": data_source,
                "connection_status": "connected",
                "last_synced_at": now,
            }
        },
        upsert=True,
    )


def ingest_sms_transaction(
    db: Database,
    user_id: str,
    sms_text: str,
    sender: Optional[str] = None,
    received_at: Optional[datetime] = None,
    source: str = "android_sms",
) -> Dict:
    """
    Real SMS ingestion pipeline (no dummy/mock data):
    1. Parse bank/UPI SMS (rejects OTP/spam/malformed safely).
    2. Deduplicate by reference_id and dedupe_hash per user.
    3. Auto-categorize (learned merchant rules -> credits -> bank charges -> keywords -> pending).
    4. Detect unusual spending patterns for review.
    5. Store sanitized transaction (never storing raw sensitive SMS body).
    6. Update sync timestamp, fire notifications, recalculate budget & savings.
    """
    parsed = parse_sms_message(sms_text, sender=sender, received_at=received_at)
    if parsed is None:
        SMS_INGESTED_TOTAL.labels(outcome="ignored").inc()
        return {
            "status": "ignored",
            "message": "Message is not a recognized bank or UPI transaction alert (OTP, promo, or malformed SMS).",
            "transaction": None,
            "needs_manual_categorization": False,
            "budget_exceeded_triggered": False,
            "budget_event_id": None,
        }

    # Update data source sync connection status
    update_sync_status(db, user_id, data_source=source)

    if parsed.reference_id:
        existing_ref = db.transactions.find_one(
            {"user_id": user_id, "reference_id": parsed.reference_id},
            {"_id": 0, "dedupe_hash": 0},
        )
        if existing_ref:
            SMS_INGESTED_TOTAL.labels(outcome="duplicate").inc()
            return {
                "status": "duplicate",
                "message": f"Duplicate transaction skipped (Ref: {parsed.reference_id}).",
                "transaction": existing_ref,
                "needs_manual_categorization": False,
                "budget_exceeded_triggered": False,
                "budget_event_id": None,
            }

    existing_hash = db.transactions.find_one(
        {"user_id": user_id, "dedupe_hash": parsed.dedupe_hash},
        {"_id": 0, "dedupe_hash": 0},
    )
    if existing_hash:
        SMS_INGESTED_TOTAL.labels(outcome="duplicate").inc()
        return {
            "status": "duplicate",
            "message": "Duplicate transaction detected and skipped.",
            "transaction": existing_hash,
            "needs_manual_categorization": False,
            "budget_exceeded_triggered": False,
            "budget_event_id": None,
        }

    tx_month, tx_year = parsed.date.month, parsed.date.year
    prev_summary = recalculate_monthly_summary(db, user_id, tx_month, tx_year, check_alerts=False)
    prev_percent = prev_summary["percent_used"]

    cls = classify_transaction(
        merchant=parsed.merchant,
        description=parsed.description,
        transaction_type=parsed.transaction_type,
        raw_sms_lower=sms_text.lower(),
        db=db,
        user_id=user_id,
    )

    tx_id = str(uuid.uuid4())
    now = datetime.now(timezone.utc)
    tx_doc = {
        "transaction_id": tx_id,
        "user_id": user_id,
        "amount": parsed.amount,
        "merchant": parsed.merchant,
        "description": parsed.description,
        "date": parsed.date,
        "bank_name": parsed.bank_name,
        "account_masked": parsed.account_masked,
        "payment_method": parsed.payment_method,
        "transaction_type": parsed.transaction_type,
        "category": cls.category,
        "custom_reason": cls.custom_reason,
        "confidence_score": cls.confidence_score,
        "categorization_status": cls.categorization_status,
        "dedupe_hash": parsed.dedupe_hash,
        "bank_charge_type": cls.bank_charge_type,
        "is_bank_charge": cls.category == "Bank Charges",
        "is_unusual": False,
        "unusual_reason": None,
        "source": source,
        "created_at": now,
    }
    # Only include reference_id when actually present so sparse unique index (user_id, reference_id)
    # never treats two ref-less manual SMS messages as duplicate NULL keys in MongoDB/mongomock!
    if parsed.reference_id:
        tx_doc["reference_id"] = parsed.reference_id

    is_unusual, unusual_reason = check_unusual_transaction(db, user_id, tx_doc)
    tx_doc["is_unusual"] = is_unusual
    tx_doc["unusual_reason"] = unusual_reason

    try:
        db.transactions.insert_one(tx_doc)
    except DuplicateKeyError:
        SMS_INGESTED_TOTAL.labels(outcome="duplicate").inc()
        return {
            "status": "duplicate",
            "message": "Duplicate transaction detected and skipped.",
            "transaction": None,
            "needs_manual_categorization": False,
            "budget_exceeded_triggered": False,
            "budget_event_id": None,
        }

    if tx_doc["is_bank_charge"]:
        _create_alert_if_new(
            db,
            user_id,
            alert_type="bank_charge",
            severity="warning",
            title="Bank Charge Detected",
            message=(
                f"Bank charge detected: ₹{parsed.amount:,.2f} for "
                f"{cls.bank_charge_type or parsed.merchant} ({parsed.bank_name})."
            ),
            transaction_id=tx_id,
            event_key=f"bank_charge:{tx_id}",
        )

    if tx_doc["categorization_status"] == "pending":
        _create_alert_if_new(
            db,
            user_id,
            alert_type="pending_categorization",
            severity="info",
            title="Expense Needs Identification",
            message=(
                f"We couldn't identify your ₹{parsed.amount:,.2f} payment to "
                f"{parsed.merchant}. Tap to tell TURRR what you spent it on."
            ),
            transaction_id=tx_id,
            event_key=f"pending_cat:{tx_id}",
        )

    if is_unusual and unusual_reason:
        _create_alert_if_new(
            db,
            user_id,
            alert_type="unusual_spending",
            severity="warning",
            title="Unusual Spending Review",
            message=unusual_reason,
            transaction_id=tx_id,
            event_key=f"unusual:{tx_id}",
        )

    updated_summary = recalculate_monthly_summary(
        db,
        user_id,
        tx_month,
        tx_year,
        check_alerts=True,
        previous_percent=prev_percent,
    )
    get_savings_summary(db, user_id, tx_month, tx_year, trigger_notifications=True)

    SMS_INGESTED_TOTAL.labels(outcome="created").inc()
    clean_doc = {k: v for k, v in tx_doc.items() if k not in ("_id", "dedupe_hash")}
    return {
        "status": "created",
        "message": "Transaction processed and saved successfully.",
        "transaction": clean_doc,
        "needs_manual_categorization": tx_doc["categorization_status"] == "pending",
        "budget_exceeded_triggered": updated_summary["should_play_exceeded_animation"],
        "budget_event_id": updated_summary.get("budget_exceeded_event_id"),
    }
