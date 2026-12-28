import calendar
import uuid
from datetime import datetime, timezone
from typing import Dict, Optional

from pymongo.database import Database

from ..models import DEFAULT_NOTIFICATION_PREFERENCES

TYPE_TO_PREF_KEY: Dict[str, str] = {
    "budget_reminder": "budget_thresholds",
    "budget_warning": "budget_thresholds",
    "budget_critical": "budget_thresholds",
    "budget_exceeded": "budget_thresholds",
    "budget_review": "budget_review",
    "savings_reminder": "savings_goals",
    "savings_falling_behind": "savings_goals",
    "savings_achieved": "savings_goals",
    "savings_exceeded": "savings_goals",
    "recurring_upcoming": "recurring_expenses",
    "unusual_spending": "unusual_spending",
    "pending_categorization": "pending_categorization",
    "bank_charge": "bank_charges",
    "end_of_month_summary": "end_of_month_summary",
}


def get_notification_settings(db: Database, user_id: str) -> Dict:
    doc = db.notification_settings.find_one({"user_id": user_id}, {"_id": 0})
    if doc:
        merged_prefs = {
            **DEFAULT_NOTIFICATION_PREFERENCES,
            **(doc.get("preferences") or {}),
        }
        doc["preferences"] = merged_prefs
        return doc

    now = datetime.now(timezone.utc)
    default_doc = {
        "user_id": user_id,
        "browser_enabled": False,
        "push_enabled": False,
        "reminder_time": "09:00",
        "preferences": dict(DEFAULT_NOTIFICATION_PREFERENCES),
        "updated_at": now,
    }
    db.notification_settings.update_one(
        {"user_id": user_id},
        {"$setOnInsert": default_doc},
        upsert=True,
    )
    return db.notification_settings.find_one({"user_id": user_id}, {"_id": 0}) or default_doc


def update_notification_settings(
    db: Database,
    user_id: str,
    browser_enabled: Optional[bool] = None,
    push_enabled: Optional[bool] = None,
    reminder_time: Optional[str] = None,
    preferences: Optional[Dict[str, bool]] = None,
) -> Dict:
    current = get_notification_settings(db, user_id)
    new_prefs = dict(current["preferences"])
    if preferences:
        for k, v in preferences.items():
            if k in DEFAULT_NOTIFICATION_PREFERENCES:
                new_prefs[k] = bool(v)

    now = datetime.now(timezone.utc)
    db.notification_settings.update_one(
        {"user_id": user_id},
        {
            "$set": {
                "browser_enabled": current["browser_enabled"]
                if browser_enabled is None
                else bool(browser_enabled),
                "push_enabled": current["push_enabled"]
                if push_enabled is None
                else bool(push_enabled),
                "reminder_time": reminder_time or current["reminder_time"],
                "preferences": new_prefs,
                "updated_at": now,
            }
        },
        upsert=True,
    )
    return get_notification_settings(db, user_id)


def create_notification_if_new(
    db: Database,
    user_id: str,
    notification_type: str,
    title: str,
    message: str,
    severity: str = "info",
    event_key: Optional[str] = None,
    related_goal_id: Optional[str] = None,
    related_transaction_id: Optional[str] = None,
    respect_preferences: bool = True,
) -> Optional[Dict]:
    """Create a deduplicated, user-specific notification honoring user preferences."""
    if respect_preferences:
        pref_key = TYPE_TO_PREF_KEY.get(notification_type)
        if pref_key:
            settings = get_notification_settings(db, user_id)
            if not settings["preferences"].get(pref_key, True):
                return None

    if event_key:
        existing = db.notifications.find_one(
            {"user_id": user_id, "event_key": event_key},
            {"_id": 0},
        )
        if existing:
            return None

    now = datetime.now(timezone.utc)
    doc = {
        "notification_id": str(uuid.uuid4()),
        "user_id": user_id,
        "notification_type": notification_type,
        "title": title,
        "message": message,
        "severity": severity,
        "related_goal_id": related_goal_id,
        "related_transaction_id": related_transaction_id,
        "event_key": event_key,
        "is_read": False,
        "created_at": now,
    }
    db.notifications.insert_one(doc)
    return {k: v for k, v in doc.items() if k != "_id"}


def evaluate_scheduled_reminders(db: Database, user_id: Optional[str] = None) -> int:
    """
    Evaluate calendar- and state-based reminders even when the dashboard is closed:
    - Start-of-month savings goal reminder & monthly budget review
    - Mid-month savings goal progress check
    - Upcoming recurring expenses (within 3 days)
    - Pending manual categorization reminder
    - End-of-month financial summary reminder
    """
    from .budget_service import (
        detect_recurring_expenses,
        get_current_month_year,
        recalculate_monthly_summary,
    )
    from .savings_service import get_savings_summary

    now = datetime.now(timezone.utc)
    month, year = get_current_month_year()
    days_in_month = calendar.monthrange(year, month)[1]
    created_count = 0

    query = {"user_id": user_id} if user_id else {}
    users = list(db.users.find(query, {"user_id": 1, "_id": 0}))

    for u in users:
        uid = u["user_id"]
        summary = recalculate_monthly_summary(db, uid, month, year, check_alerts=False)
        savings = get_savings_summary(db, uid, month, year, trigger_notifications=False)

        # 1. Start-of-month budget review reminder (days 1-3)
        if now.day <= 3 and not summary["budget_configured"]:
            res = create_notification_if_new(
                db,
                uid,
                notification_type="budget_review",
                title="Monthly Budget Review",
                message="A new month has started! Set your monthly budget so TURRR can track your spending.",
                severity="info",
                event_key=f"budget_review:{year}-{month:02d}",
            )
            if res:
                created_count += 1

        # 2. Start-of-month savings target reminder
        if now.day <= 5 and savings["active_goals_count"] > 0:
            res = create_notification_if_new(
                db,
                uid,
                notification_type="savings_reminder",
                title="Monthly Savings Target",
                message=f"Ribbit! Your savings target this month is ₹{savings['total_monthly_target']:,.2f}. You've got this!",
                severity="info",
                event_key=f"savings_start:{year}-{month:02d}",
            )
            if res:
                created_count += 1

        # 3. Mid-month savings progress check (after day 15)
        if now.day >= 15 and savings["active_goals_count"] > 0:
            if savings["status_code"] == "falling_behind":
                res = create_notification_if_new(
                    db,
                    uid,
                    notification_type="savings_falling_behind",
                    title="Savings Goal Behind",
                    message=savings["status_message"],
                    severity="warning",
                    event_key=f"savings_mid:{year}-{month:02d}",
                )
                if res:
                    created_count += 1

        # 4. Upcoming recurring expenses within next 3 days
        recurring = detect_recurring_expenses(db, uid)
        for rec in recurring:
            try:
                est_dt = datetime.fromisoformat(rec["estimated_next_date"])
                if est_dt.tzinfo is None:
                    est_dt = est_dt.replace(tzinfo=timezone.utc)
                days_away = (est_dt.date() - now.date()).days
                if 0 <= days_away <= 3:
                    res = create_notification_if_new(
                        db,
                        uid,
                        notification_type="recurring_upcoming",
                        title="Upcoming Recurring Expense",
                        message=f"Heads up! {rec['merchant']} (approx ₹{rec['amount']:,.2f}) is estimated to be due in {days_away} day(s).",
                        severity="info",
                        event_key=f"recurring:{rec['merchant'].lower()}:{est_dt.strftime('%Y-%m-%d')}",
                    )
                    if res:
                        created_count += 1
            except (ValueError, KeyError):
                continue

        # 5. End-of-month financial summary (last 2 days of month)
        if now.day >= days_in_month - 1 and summary["transaction_count"] > 0:
            res = create_notification_if_new(
                db,
                uid,
                notification_type="end_of_month_summary",
                title="End-of-Month Summary Ready",
                message=(
                    f"This month: Income ₹{summary['income']:,.2f}, Expenses ₹{summary['expenses']:,.2f}, "
                    f"Bank Charges ₹{summary['bank_charges']:,.2f}. Check TURRR for your full recap!"
                ),
                severity="info",
                event_key=f"eom_summary:{year}-{month:02d}",
            )
            if res:
                created_count += 1

    return created_count
