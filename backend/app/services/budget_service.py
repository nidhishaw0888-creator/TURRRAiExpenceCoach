import uuid
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from typing import Dict, List, Optional, Tuple

from pymongo.database import Database
from pymongo.errors import DuplicateKeyError

from ..metrics import BUDGET_EXCEEDED_EVENTS_TOTAL
from ..models import DEFAULT_ALERT_THRESHOLDS, EXPENSE_CATEGORIES
from .notification_service import create_notification_if_new


def month_bounds(month: int, year: int) -> Tuple[datetime, datetime]:
    start = datetime(year, month, 1, 0, 0, 0, tzinfo=timezone.utc)
    if month == 12:
        end = datetime(year + 1, 1, 1, 0, 0, 0, tzinfo=timezone.utc)
    else:
        end = datetime(year, month + 1, 1, 0, 0, 0, tzinfo=timezone.utc)
    return start, end


def get_current_month_year() -> Tuple[int, int]:
    now = datetime.now(timezone.utc)
    return now.month, now.year


def get_frog_state(
    percent_used: float, exceeded_by: float, budget_configured: bool = True
) -> Tuple[str, str]:
    """Return (frog_stage, frog_message) for TURRR's 5 expressive states."""
    if not budget_configured:
        return (
            "happy",
            "Heyyy! Set your monthly budget so I can guard your savings!",
        )
    if exceeded_by > 0:
        return (
            "exceeded",
            "OH NO! You exceeded your monthly budget. Let's get back on track!",
        )
    if percent_used >= 90.0:
        return (
            "angry",
            "Stop spending! Your budget is almost finished!",
        )
    if percent_used >= 75.0:
        return (
            "worried",
            "Careful! Your budget is getting low.",
        )
    if percent_used >= 50.0:
        return (
            "concerned",
            "Hey! You've used half your budget. Keep an eye on your spending.",
        )
    return (
        "happy",
        "Ribbit! You're doing great. Keep saving!",
    )


def get_or_create_budget_doc(
    db: Database, user_id: str, month: int, year: int
) -> Dict:
    """Return user's actual configured budget for the period (no fabricated defaults)."""
    budget = db.budgets.find_one(
        {"user_id": user_id, "month": month, "year": year},
        {"_id": 0},
    )
    if budget:
        return {**budget, "budget_configured": True}

    latest = db.budgets.find_one(
        {"user_id": user_id},
        {"_id": 0},
        sort=[("year", -1), ("month", -1)],
    )
    if latest:
        return {
            "budget_id": f"carried-{year}-{month}",
            "user_id": user_id,
            "monthly_limit": float(latest["monthly_limit"]),
            "month": month,
            "year": year,
            "alert_thresholds": latest.get("alert_thresholds", DEFAULT_ALERT_THRESHOLDS),
            "budget_configured": True,
        }

    return {
        "budget_id": None,
        "user_id": user_id,
        "monthly_limit": 0.0,
        "month": month,
        "year": year,
        "alert_thresholds": list(DEFAULT_ALERT_THRESHOLDS),
        "budget_configured": False,
    }


def _create_alert_if_new(
    db: Database,
    user_id: str,
    alert_type: str,
    severity: str,
    message: str,
    event_key: Optional[str] = None,
    transaction_id: Optional[str] = None,
    title: Optional[str] = None,
) -> Optional[Dict]:
    # Also emit into unified notifications collection (honoring user prefs)
    create_notification_if_new(
        db=db,
        user_id=user_id,
        notification_type=alert_type,
        title=title or alert_type.replace("_", " ").title(),
        message=message,
        severity=severity,
        event_key=event_key,
        related_transaction_id=transaction_id,
    )

    if event_key:
        existing = db.alerts.find_one(
            {"user_id": user_id, "event_key": event_key},
            {"_id": 0},
        )
        if existing:
            return None

    doc = {
        "alert_id": str(uuid.uuid4()),
        "user_id": user_id,
        "alert_type": alert_type,
        "severity": severity,
        "message": message,
        "transaction_id": transaction_id,
        "is_read": False,
        "event_key": event_key,
        "created_at": datetime.now(timezone.utc),
    }
    db.alerts.insert_one(doc)
    return {k: v for k, v in doc.items() if k != "_id"}


def _record_budget_exceeded_event(
    db: Database,
    user_id: str,
    month: int,
    year: int,
    monthly_limit: float,
    expenses: float,
    exceeded_by: float,
) -> Tuple[Optional[Dict], bool]:
    existing = db.budget_events.find_one(
        {
            "user_id": user_id,
            "event_type": "budget_exceeded",
            "budget_month": month,
            "budget_year": year,
        },
        {"_id": 0},
    )
    if existing:
        return existing, False

    event_doc = {
        "event_id": str(uuid.uuid4()),
        "user_id": user_id,
        "event_type": "budget_exceeded",
        "budget_month": month,
        "budget_year": year,
        "monthly_limit": monthly_limit,
        "expenses": expenses,
        "exceeded_by": exceeded_by,
        "triggered_at": datetime.now(timezone.utc),
        "animation_seen": False,
    }
    try:
        db.budget_events.insert_one(event_doc)
        BUDGET_EXCEEDED_EVENTS_TOTAL.inc()
        return {k: v for k, v in event_doc.items() if k != "_id"}, True
    except DuplicateKeyError:
        saved = db.budget_events.find_one(
            {
                "user_id": user_id,
                "event_type": "budget_exceeded",
                "budget_month": month,
                "budget_year": year,
            },
            {"_id": 0},
        )
        return saved, False


def recalculate_monthly_summary(
    db: Database,
    user_id: str,
    month: int,
    year: int,
    check_alerts: bool = False,
    previous_percent: Optional[float] = None,
) -> Dict:
    """
    Recompute monthly income, expenses, bank charges, transfers, refunds,
    remaining budget, category totals, and TURRR Frog state strictly from MongoDB.
    """
    start, end = month_bounds(month, year)
    txs = list(
        db.transactions.find(
            {"user_id": user_id, "date": {"$gte": start, "$lt": end}},
            {"_id": 0},
        )
    )
    budget = get_or_create_budget_doc(db, user_id, month, year)
    budget_configured = bool(budget.get("budget_configured", False))
    monthly_limit = float(budget["monthly_limit"])
    thresholds = sorted(budget.get("alert_thresholds", DEFAULT_ALERT_THRESHOLDS))

    income = 0.0
    regular_expenses = 0.0
    bank_charges = 0.0
    transfers = 0.0
    refunds = 0.0
    pending_count = 0
    category_totals: Dict[str, float] = defaultdict(float)

    for tx in txs:
        amount = float(tx["amount"])
        category = tx["category"]
        tx_type = tx["transaction_type"]
        if tx.get("categorization_status") == "pending":
            pending_count += 1

        if tx_type == "credit":
            if category == "Refunds":
                refunds += amount
            elif category == "Transfers":
                transfers += amount
            else:
                income += amount
            continue

        if category == "Transfers":
            transfers += amount
            continue

        if category == "Bank Charges":
            bank_charges += amount
            category_totals["Bank Charges"] += amount
            continue

        if category in EXPENSE_CATEGORIES or tx_type == "debit":
            regular_expenses += amount
            category_totals[category] += amount

    gross_expenses = regular_expenses + bank_charges
    expenses = max(0.0, round(gross_expenses - refunds, 2))
    income = round(income, 2)
    regular_expenses = round(regular_expenses, 2)
    bank_charges = round(bank_charges, 2)
    transfers = round(transfers, 2)
    refunds = round(refunds, 2)

    if budget_configured and monthly_limit > 0:
        remaining_budget = round(max(0.0, monthly_limit - expenses), 2)
        exceeded_by = round(max(0.0, expenses - monthly_limit), 2)
        percent_used = round((expenses / monthly_limit) * 100.0, 2)
    else:
        remaining_budget = 0.0
        exceeded_by = 0.0
        percent_used = 0.0

    frog_stage, frog_message = get_frog_state(
        percent_used, exceeded_by, budget_configured=budget_configured
    )
    rounded_categories = {
        k: round(v, 2) for k, v in sorted(category_totals.items(), key=lambda i: -i[1])
    }

    now = datetime.now(timezone.utc)
    summary_doc = {
        "user_id": user_id,
        "month": month,
        "year": year,
        "income": income,
        "expenses": expenses,
        "regular_expenses": regular_expenses,
        "bank_charges": bank_charges,
        "transfers": transfers,
        "refunds": refunds,
        "remaining_budget": remaining_budget,
        "exceeded_by": exceeded_by,
        "percent_used": percent_used,
        "category_totals": rounded_categories,
        "updated_at": now,
    }
    db.spending_summaries.update_one(
        {"user_id": user_id, "month": month, "year": year},
        {"$set": summary_doc},
        upsert=True,
    )

    budget_exceeded_triggered = False
    exceeded_event_key = f"budget_exceeded:{year}-{month:02d}"

    if check_alerts and budget_configured and monthly_limit > 0:
        for threshold in thresholds:
            if percent_used >= threshold:
                key = (
                    exceeded_event_key
                    if threshold == 100
                    else f"budget_threshold:{year}-{month:02d}:{threshold}"
                )
                if threshold >= 100:
                    if exceeded_by > 0:
                        _, created_evt = _record_budget_exceeded_event(
                            db,
                            user_id,
                            month,
                            year,
                            monthly_limit,
                            expenses,
                            exceeded_by,
                        )
                        msg = (
                            f"OH NO! You spent ₹{expenses:,.2f} against your "
                            f"₹{monthly_limit:,.2f} budget (exceeded by ₹{exceeded_by:,.2f})."
                        )
                        _create_alert_if_new(
                            db,
                            user_id,
                            alert_type="budget_exceeded",
                            severity="critical",
                            title="BUDGET EXCEEDED!",
                            message=msg,
                            event_key=key,
                        )
                        if created_evt:
                            budget_exceeded_triggered = True
                    else:
                        _create_alert_if_new(
                            db,
                            user_id,
                            alert_type="budget_critical",
                            severity="critical",
                            title="Budget Reached 100%",
                            message=f"Heads up! You've reached 100% of your ₹{monthly_limit:,.2f} monthly budget.",
                            event_key=f"budget_threshold:{year}-{month:02d}:100_reached",
                        )
                elif threshold >= 90:
                    _create_alert_if_new(
                        db,
                        user_id,
                        alert_type="budget_critical",
                        severity="critical",
                        title="Budget Critical Warning (90%)",
                        message=f"Critical warning: You've used {percent_used:.1f}% of your monthly budget (₹{remaining_budget:,.2f} left).",
                        event_key=key,
                    )
                elif threshold >= 75:
                    _create_alert_if_new(
                        db,
                        user_id,
                        alert_type="budget_warning",
                        severity="warning",
                        title="Budget Warning (75%)",
                        message=f"Warning: You've used {percent_used:.1f}% of your monthly budget.",
                        event_key=key,
                    )
                elif threshold >= 50:
                    _create_alert_if_new(
                        db,
                        user_id,
                        alert_type="budget_reminder",
                        severity="info",
                        title="Budget Reminder (50%)",
                        message=f"Reminder: You've crossed {threshold}% of your monthly budget ({percent_used:.1f}% used).",
                        event_key=key,
                    )

        # Ensure crossing <=100 -> >100 (actual expenses strictly > budget) triggers even with custom thresholds
        if (
            previous_percent is not None
            and previous_percent <= 100.0
            and exceeded_by > 0
            and not budget_exceeded_triggered
        ):
            _, created_evt = _record_budget_exceeded_event(
                db, user_id, month, year, monthly_limit, expenses, exceeded_by
            )
            if created_evt:
                budget_exceeded_triggered = True

    exceeded_event = db.budget_events.find_one(
        {
            "user_id": user_id,
            "event_type": "budget_exceeded",
            "budget_month": month,
            "budget_year": year,
        },
        {"_id": 0},
    )
    should_play = budget_exceeded_triggered or bool(
        exceeded_event and not exceeded_event.get("animation_seen", False)
    )
    unread_alerts = db.notifications.count_documents(
        {"user_id": user_id, "is_read": False}
    )

    return {
        "month": month,
        "year": year,
        "budget_configured": budget_configured,
        "monthly_limit": monthly_limit,
        "alert_thresholds": thresholds,
        "income": income,
        "expenses": expenses,
        "regular_expenses": regular_expenses,
        "bank_charges": bank_charges,
        "transfers": transfers,
        "refunds": refunds,
        "remaining_budget": remaining_budget,
        "exceeded_by": exceeded_by,
        "percent_used": percent_used,
        "frog_stage": frog_stage,
        "frog_message": frog_message,
        "pending_count": pending_count,
        "unread_alerts_count": unread_alerts,
        "transaction_count": len(txs),
        "category_totals": rounded_categories,
        "budget_exceeded_event_id": exceeded_event["event_id"] if exceeded_event else None,
        "should_play_exceeded_animation": should_play,
    }


def check_unusual_transaction(
    db: Database, user_id: str, tx_doc: Dict
) -> Tuple[bool, Optional[str]]:
    if tx_doc.get("transaction_type") != "debit":
        return False, None
    category = tx_doc.get("category", "")
    if category in ("Transfers", "Bank Charges"):
        return False, None

    amount = float(tx_doc["amount"])
    merchant = tx_doc.get("merchant", "")
    tx_date = tx_doc["date"]
    if tx_date.tzinfo is None:
        tx_date = tx_date.replace(tzinfo=timezone.utc)

    window_start = tx_date - timedelta(hours=24)
    recent_similar = db.transactions.count_documents(
        {
            "user_id": user_id,
            "merchant": merchant,
            "amount": amount,
            "transaction_type": "debit",
            "date": {"$gte": window_start, "$lte": tx_date},
            "transaction_id": {"$ne": tx_doc.get("transaction_id")},
        }
    )
    if recent_similar >= 1:
        return (
            True,
            f"Similar payment of ₹{amount:,.2f} to {merchant} appeared multiple times within 24 hours. Please review.",
        )

    past_cat_txs = list(
        db.transactions.find(
            {
                "user_id": user_id,
                "category": category,
                "transaction_type": "debit",
                "transaction_id": {"$ne": tx_doc.get("transaction_id")},
            },
            {"amount": 1, "_id": 0},
        )
    )
    if len(past_cat_txs) >= 2:
        avg_amount = sum(float(t["amount"]) for t in past_cat_txs) / len(past_cat_txs)
        if avg_amount >= 100 and amount >= max(avg_amount * 2.5, avg_amount + 1000):
            return (
                True,
                f"This ₹{amount:,.2f} {category} spend is noticeably higher than your usual average (₹{avg_amount:,.0f}). Please review.",
            )

    return False, None


def detect_recurring_expenses(db: Database, user_id: str) -> List[Dict]:
    txs = list(
        db.transactions.find(
            {
                "user_id": user_id,
                "transaction_type": "debit",
                "category": {"$nin": ["Transfers", "Bank Charges"]},
            },
            {"_id": 0},
        ).sort("date", 1)
    )

    grouped: Dict[str, List[Dict]] = defaultdict(list)
    for tx in txs:
        key = tx.get("merchant", "").strip().lower()
        if not key or key == "unknown merchant":
            continue
        grouped[key].append(tx)

    recurring: List[Dict] = []
    known_subscription_merchants = (
        "netflix", "spotify", "prime", "hotstar", "youtube", "jio", "airtel",
        "electricity", "broadband", "rent", "insurance", "gym", "icloud", "adobe",
    )

    for key, items in grouped.items():
        if len(items) >= 2:
            amounts = [float(i["amount"]) for i in items]
            avg_amt = sum(amounts) / len(amounts)
            if avg_amt <= 0:
                continue
            close_count = sum(1 for a in amounts if abs(a - avg_amt) / avg_amt <= 0.15)
            if close_count < 2:
                continue

            dates = [
                i["date"] if i["date"].tzinfo else i["date"].replace(tzinfo=timezone.utc)
                for i in items
            ]
            gaps = [(dates[idx] - dates[idx - 1]).days for idx in range(1, len(dates))]
            avg_gap = sum(gaps) / len(gaps) if gaps else 30

            if 22 <= avg_gap <= 40:
                frequency = "Monthly"
                next_delta = timedelta(days=30)
            elif 5 <= avg_gap <= 9:
                frequency = "Weekly"
                next_delta = timedelta(days=7)
            elif 12 <= avg_gap <= 18:
                frequency = "Bi-weekly"
                next_delta = timedelta(days=14)
            elif 80 <= avg_gap <= 105:
                frequency = "Quarterly"
                next_delta = timedelta(days=90)
            else:
                frequency = "Periodic"
                next_delta = timedelta(days=max(7, int(round(avg_gap))))

            last_tx = items[-1]
            last_date = dates[-1]
            recurring.append(
                {
                    "merchant": last_tx["merchant"],
                    "category": last_tx["category"],
                    "amount": round(avg_amt, 2),
                    "frequency": frequency,
                    "occurrences": len(items),
                    "last_payment_date": last_date.isoformat(),
                    "estimated_next_date": (last_date + next_delta).isoformat(),
                    "is_estimate": True,
                }
            )
        elif any(sub in key for sub in known_subscription_merchants):
            only = items[0]
            last_date = (
                only["date"] if only["date"].tzinfo else only["date"].replace(tzinfo=timezone.utc)
            )
            recurring.append(
                {
                    "merchant": only["merchant"],
                    "category": only["category"],
                    "amount": round(float(only["amount"]), 2),
                    "frequency": "Likely Monthly",
                    "occurrences": 1,
                    "last_payment_date": last_date.isoformat(),
                    "estimated_next_date": (last_date + timedelta(days=30)).isoformat(),
                    "is_estimate": True,
                }
            )

    recurring.sort(key=lambda r: (-r["occurrences"], -r["amount"]))
    return recurring
