import uuid
from datetime import datetime, timezone
from typing import Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pymongo.database import Database

from ..database import get_db
from ..models import (
    BudgetEventResponse,
    BudgetSummaryResponse,
    BudgetUpdateRequest,
    BudgetUpsertRequest,
)
from ..security import get_current_user
from ..services.budget_service import (
    get_current_month_year,
    get_or_create_budget_doc,
    recalculate_monthly_summary,
)

router = APIRouter(prefix="/budget", tags=["Budget"])


@router.post("")
def upsert_budget(
    payload: BudgetUpsertRequest,
    current_user: Dict = Depends(get_current_user),
    db: Database = Depends(get_db),
) -> Dict:
    cur_month, cur_year = get_current_month_year()
    month = payload.month or cur_month
    year = payload.year or cur_year

    prev_summary = recalculate_monthly_summary(
        db, current_user["user_id"], month, year, check_alerts=False
    )
    now = datetime.now(timezone.utc)

    db.budgets.update_one(
        {"user_id": current_user["user_id"], "month": month, "year": year},
        {
            "$set": {
                "monthly_limit": round(float(payload.monthly_limit), 2),
                "alert_thresholds": payload.alert_thresholds,
                "updated_at": now,
            },
            "$setOnInsert": {
                "budget_id": str(uuid.uuid4()),
                "user_id": current_user["user_id"],
                "month": month,
                "year": year,
                "created_at": now,
            },
        },
        upsert=True,
    )

    budget = get_or_create_budget_doc(db, current_user["user_id"], month, year)
    summary = recalculate_monthly_summary(
        db,
        current_user["user_id"],
        month,
        year,
        check_alerts=True,
        previous_percent=prev_summary["percent_used"],
    )
    return {"budget": budget, "summary": summary}


@router.get("")
def get_budget(
    month: Optional[int] = Query(default=None, ge=1, le=12),
    year: Optional[int] = Query(default=None, ge=2020, le=2100),
    current_user: Dict = Depends(get_current_user),
    db: Database = Depends(get_db),
) -> Dict:
    cur_month, cur_year = get_current_month_year()
    m = month or cur_month
    y = year or cur_year
    return get_or_create_budget_doc(db, current_user["user_id"], m, y)


@router.patch("")
def update_budget(
    payload: BudgetUpdateRequest,
    current_user: Dict = Depends(get_current_user),
    db: Database = Depends(get_db),
) -> Dict:
    cur_month, cur_year = get_current_month_year()
    month = payload.month or cur_month
    year = payload.year or cur_year

    existing = get_or_create_budget_doc(db, current_user["user_id"], month, year)
    prev_summary = recalculate_monthly_summary(
        db, current_user["user_id"], month, year, check_alerts=False
    )

    new_limit = (
        round(float(payload.monthly_limit), 2)
        if payload.monthly_limit is not None
        else float(existing["monthly_limit"])
    )
    if new_limit <= 0:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Please provide a positive monthly_limit.",
        )

    new_thresholds = (
        payload.alert_thresholds
        if payload.alert_thresholds is not None
        else existing.get("alert_thresholds", [50, 75, 90, 100])
    )
    now = datetime.now(timezone.utc)

    db.budgets.update_one(
        {"user_id": current_user["user_id"], "month": month, "year": year},
        {
            "$set": {
                "monthly_limit": new_limit,
                "alert_thresholds": new_thresholds,
                "updated_at": now,
            },
            "$setOnInsert": {
                "budget_id": str(uuid.uuid4()),
                "user_id": current_user["user_id"],
                "month": month,
                "year": year,
                "created_at": now,
            },
        },
        upsert=True,
    )

    budget = get_or_create_budget_doc(db, current_user["user_id"], month, year)
    summary = recalculate_monthly_summary(
        db,
        current_user["user_id"],
        month,
        year,
        check_alerts=True,
        previous_percent=prev_summary["percent_used"],
    )
    return {"budget": budget, "summary": summary}


@router.get("/summary", response_model=BudgetSummaryResponse)
def get_budget_summary(
    month: Optional[int] = Query(default=None, ge=1, le=12),
    year: Optional[int] = Query(default=None, ge=2020, le=2100),
    current_user: Dict = Depends(get_current_user),
    db: Database = Depends(get_db),
) -> BudgetSummaryResponse:
    cur_month, cur_year = get_current_month_year()
    m = month or cur_month
    y = year or cur_year
    summary = recalculate_monthly_summary(
        db, current_user["user_id"], m, y, check_alerts=False
    )
    return BudgetSummaryResponse(**summary)


@router.get("/events", response_model=List[BudgetEventResponse])
def list_budget_events(
    current_user: Dict = Depends(get_current_user),
    db: Database = Depends(get_db),
) -> List[BudgetEventResponse]:
    docs = list(
        db.budget_events.find({"user_id": current_user["user_id"]}, {"_id": 0})
        .sort("triggered_at", -1)
        .limit(50)
    )
    return [BudgetEventResponse(**d) for d in docs]


@router.patch("/events/{event_id}/seen", response_model=BudgetEventResponse)
def mark_budget_event_seen(
    event_id: str,
    current_user: Dict = Depends(get_current_user),
    db: Database = Depends(get_db),
) -> BudgetEventResponse:
    event = db.budget_events.find_one(
        {"event_id": event_id, "user_id": current_user["user_id"]},
        {"_id": 0},
    )
    if not event:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Budget event not found.",
        )

    db.budget_events.update_one(
        {"event_id": event_id, "user_id": current_user["user_id"]},
        {"$set": {"animation_seen": True}},
    )
    event["animation_seen"] = True
    return BudgetEventResponse(**event)
