import math
import uuid
from datetime import datetime, timedelta, timezone
from typing import Dict, List, Optional

from pymongo.database import Database

from .budget_service import get_current_month_year, month_bounds, recalculate_monthly_summary
from .notification_service import create_notification_if_new


def _enrich_goal(doc: Dict) -> Dict:
    target = float(doc["target_amount"])
    saved = float(doc.get("amount_saved", 0.0))
    monthly_target = float(doc["monthly_target"])
    remaining = round(max(0.0, target - saved), 2)
    pct = round(min(100.0, (saved / target) * 100.0), 1) if target > 0 else 0.0

    est_completion = None
    if remaining > 0 and monthly_target > 0 and doc.get("status", "active") == "active":
        months_needed = math.ceil(remaining / monthly_target)
        est_dt = datetime.now(timezone.utc) + timedelta(days=months_needed * 30)
        est_completion = est_dt.strftime("%Y-%m-%d")
    elif remaining == 0:
        est_completion = datetime.now(timezone.utc).strftime("%Y-%m-%d")

    return {
        "goal_id": doc["goal_id"],
        "user_id": doc["user_id"],
        "goal_name": doc["goal_name"],
        "target_amount": round(target, 2),
        "monthly_target": round(monthly_target, 2),
        "amount_saved": round(saved, 2),
        "target_date": doc.get("target_date"),
        "status": doc.get("status", "active"),
        "progress_percent": pct,
        "remaining_amount": remaining,
        "estimated_completion_date": est_completion,
        "created_at": doc["created_at"],
        "updated_at": doc["updated_at"],
    }


def create_savings_goal(db: Database, user_id: str, payload: Dict) -> Dict:
    now = datetime.now(timezone.utc)
    contributions = []
    initial_saved = round(float(payload.get("amount_saved", 0.0)), 2)
    if initial_saved > 0:
        contributions.append(
            {
                "amount": initial_saved,
                "note": "Initial confirmed balance",
                "recorded_at": now,
            }
        )

    doc = {
        "goal_id": str(uuid.uuid4()),
        "user_id": user_id,
        "goal_name": payload["goal_name"].strip(),
        "target_amount": round(float(payload["target_amount"]), 2),
        "monthly_target": round(float(payload["monthly_target"]), 2),
        "amount_saved": initial_saved,
        "target_date": payload.get("target_date"),
        "status": "active",
        "contributions": contributions,
        "created_at": now,
        "updated_at": now,
    }
    db.savings_goals.insert_one(doc)
    return _enrich_goal(doc)


def list_savings_goals(db: Database, user_id: str) -> List[Dict]:
    docs = list(
        db.savings_goals.find({"user_id": user_id}, {"_id": 0}).sort("created_at", -1)
    )
    return [_enrich_goal(d) for d in docs]


def get_savings_summary(
    db: Database,
    user_id: str,
    month: Optional[int] = None,
    year: Optional[int] = None,
    trigger_notifications: bool = False,
) -> Dict:
    cur_m, cur_y = get_current_month_year()
    m = month or cur_m
    y = year or cur_y

    goals_raw = list(
        db.savings_goals.find({"user_id": user_id}, {"_id": 0}).sort("created_at", -1)
    )
    goals = [_enrich_goal(g) for g in goals_raw]
    active_raw = [g for g in goals_raw if g.get("status", "active") == "active"]

    # Backend-verified cashflow calculation (transfers excluded, refunds netted)
    fin = recalculate_monthly_summary(db, user_id, m, y, check_alerts=False)
    eligible_income = fin["income"]
    eligible_expenses = fin["expenses"]
    estimated_monthly_savings = round(eligible_income - eligible_expenses, 2)

    # Confirmed savings recorded explicitly by user during this month
    start, end = month_bounds(m, y)
    confirmed_this_month = 0.0
    for g in goals_raw:
        for c in g.get("contributions") or []:
            rec_at = c.get("recorded_at")
            if rec_at is None:
                continue
            if rec_at.tzinfo is None:
                rec_at = rec_at.replace(tzinfo=timezone.utc)
            if start <= rec_at < end:
                confirmed_this_month += float(c.get("amount", 0.0))
    confirmed_this_month = round(confirmed_this_month, 2)

    total_monthly_target = round(
        sum(float(g["monthly_target"]) for g in active_raw), 2
    )
    total_target_amount = round(
        sum(float(g["target_amount"]) for g in goals_raw if g.get("status") != "paused"),
        2,
    )
    total_confirmed_saved = round(
        sum(float(g.get("amount_saved", 0.0)) for g in goals_raw if g.get("status") != "paused"),
        2,
    )

    # Primary progress uses explicit confirmed contributions if any,
    # otherwise clearly shows estimated cashflow savings.
    progress_basis = (
        confirmed_this_month if confirmed_this_month > 0 else max(0.0, estimated_monthly_savings)
    )
    remaining_to_save = round(max(0.0, total_monthly_target - progress_basis), 2)
    percent_completed = (
        round(min(200.0, (progress_basis / total_monthly_target) * 100.0), 1)
        if total_monthly_target > 0
        else 0.0
    )
    overall_goal_progress = (
        round(min(100.0, (total_confirmed_saved / total_target_amount) * 100.0), 1)
        if total_target_amount > 0
        else 0.0
    )

    if total_monthly_target <= 0:
        status_code = "no_goal"
        status_message = "No active monthly savings goal yet. Create one in My Savings Goals!"
    elif progress_basis > total_monthly_target:
        status_code = "exceeded"
        status_message = "Fantastic! You saved more than your monthly goal!"
    elif progress_basis >= total_monthly_target:
        status_code = "achieved"
        status_message = "Congratulations! You achieved your monthly savings goal!"
    else:
        status_code = "falling_behind"
        status_message = (
            f"Your savings goal is falling behind. You still need to save ₹{remaining_to_save:,.2f} this month."
        )

    if trigger_notifications and total_monthly_target > 0:
        if status_code == "achieved":
            create_notification_if_new(
                db,
                user_id,
                notification_type="savings_achieved",
                title="Savings Goal Achieved!",
                message=status_message,
                severity="success",
                event_key=f"savings_achieved:{y}-{m:02d}",
            )
        elif status_code == "exceeded":
            create_notification_if_new(
                db,
                user_id,
                notification_type="savings_exceeded",
                title="Monthly Savings Exceeded!",
                message=status_message,
                severity="success",
                event_key=f"savings_exceeded:{y}-{m:02d}",
            )

    return {
        "month": m,
        "year": y,
        "total_monthly_target": total_monthly_target,
        "total_target_amount": total_target_amount,
        "total_confirmed_saved": total_confirmed_saved,
        "confirmed_saved_this_month": confirmed_this_month,
        "estimated_monthly_savings": estimated_monthly_savings,
        "eligible_income": eligible_income,
        "eligible_expenses": eligible_expenses,
        "transfers_excluded": fin["transfers"],
        "refunds_credited": fin["refunds"],
        "remaining_to_save": remaining_to_save,
        "percent_completed": percent_completed,
        "overall_goal_progress_percent": overall_goal_progress,
        "status_code": status_code,
        "status_message": status_message,
        "active_goals_count": len(active_raw),
        "goals": goals,
    }


def update_savings_goal(
    db: Database, user_id: str, goal_id: str, updates: Dict
) -> Optional[Dict]:
    existing = db.savings_goals.find_one({"goal_id": goal_id, "user_id": user_id})
    if not existing:
        return None

    now = datetime.now(timezone.utc)
    set_fields: Dict = {"updated_at": now}
    for field in ("goal_name", "target_amount", "monthly_target", "target_date", "status"):
        if field in updates and updates[field] is not None:
            val = updates[field]
            set_fields[field] = val.strip() if isinstance(val, str) else round(float(val), 2)

    push_fields: Dict = {}
    if updates.get("add_contribution") is not None:
        contrib = round(float(updates["add_contribution"]), 2)
        new_total = round(float(existing.get("amount_saved", 0.0)) + contrib, 2)
        set_fields["amount_saved"] = new_total
        push_fields["contributions"] = {
            "amount": contrib,
            "note": (updates.get("contribution_note") or "Manual savings contribution").strip(),
            "recorded_at": now,
        }
        if new_total >= float(set_fields.get("target_amount", existing["target_amount"])):
            set_fields["status"] = "completed"
    elif updates.get("amount_saved") is not None:
        set_fields["amount_saved"] = round(float(updates["amount_saved"]), 2)

    mongo_update: Dict = {"$set": set_fields}
    if push_fields:
        mongo_update["$push"] = push_fields

    db.savings_goals.update_one({"goal_id": goal_id, "user_id": user_id}, mongo_update)
    get_savings_summary(db, user_id, trigger_notifications=True)
    updated = db.savings_goals.find_one({"goal_id": goal_id, "user_id": user_id}, {"_id": 0})
    return _enrich_goal(updated) if updated else None


def delete_savings_goal(db: Database, user_id: str, goal_id: str) -> bool:
    result = db.savings_goals.delete_one({"goal_id": goal_id, "user_id": user_id})
    return result.deleted_count > 0
