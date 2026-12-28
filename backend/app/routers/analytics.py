from collections import defaultdict
from datetime import datetime
from typing import Dict, List, Optional

from fastapi import APIRouter, Depends, Query
from pymongo.database import Database

from ..database import get_db
from ..security import get_current_user
from ..services.budget_service import (
    detect_recurring_expenses,
    get_current_month_year,
    month_bounds,
    recalculate_monthly_summary,
)

router = APIRouter(tags=["Analytics"])


def _shift_month(month: int, year: int, delta: int):
    m = month + delta
    y = year
    while m <= 0:
        m += 12
        y -= 1
    while m > 12:
        m -= 12
        y += 1
    return m, y


@router.get("/analytics/monthly")
def get_monthly_analytics(
    months: int = Query(default=6, ge=2, le=12),
    current_user: Dict = Depends(get_current_user),
    db: Database = Depends(get_db),
) -> Dict:
    cur_m, cur_y = get_current_month_year()
    series: List[Dict] = []
    for offset in range(-(months - 1), 1):
        m, y = _shift_month(cur_m, cur_y, offset)
        s = recalculate_monthly_summary(db, current_user["user_id"], m, y, check_alerts=False)
        label = datetime(y, m, 1).strftime("%b %Y")
        series.append(
            {
                "label": label,
                "month": m,
                "year": y,
                "income": s["income"],
                "expenses": s["expenses"],
                "regular_expenses": s["regular_expenses"],
                "bank_charges": s["bank_charges"],
                "budget": s["monthly_limit"],
            }
        )
    return {"months": series}


@router.get("/analytics/categories")
def get_category_analytics(
    month: Optional[int] = Query(default=None, ge=1, le=12),
    year: Optional[int] = Query(default=None, ge=2020, le=2100),
    current_user: Dict = Depends(get_current_user),
    db: Database = Depends(get_db),
) -> Dict:
    cur_m, cur_y = get_current_month_year()
    m = month or cur_m
    y = year or cur_y
    summary = recalculate_monthly_summary(db, current_user["user_id"], m, y, check_alerts=False)
    total = sum(summary["category_totals"].values()) or 0.0
    categories = [
        {
            "category": name,
            "amount": amt,
            "percentage": round((amt / total) * 100.0, 1) if total > 0 else 0.0,
        }
        for name, amt in summary["category_totals"].items()
    ]
    return {
        "month": m,
        "year": y,
        "total_outflow": round(total, 2),
        "categories": categories,
    }


@router.get("/analytics/trends")
def get_spending_trends(
    month: Optional[int] = Query(default=None, ge=1, le=12),
    year: Optional[int] = Query(default=None, ge=2020, le=2100),
    current_user: Dict = Depends(get_current_user),
    db: Database = Depends(get_db),
) -> Dict:
    cur_m, cur_y = get_current_month_year()
    m = month or cur_m
    y = year or cur_y
    start, end = month_bounds(m, y)
    txs = list(
        db.transactions.find(
            {
                "user_id": current_user["user_id"],
                "transaction_type": "debit",
                "category": {"$ne": "Transfers"},
                "date": {"$gte": start, "$lt": end},
            },
            {"_id": 0, "date": 1, "amount": 1, "category": 1},
        ).sort("date", 1)
    )

    daily_map: Dict[int, float] = defaultdict(float)
    for tx in txs:
        day = tx["date"].day
        daily_map[day] += float(tx["amount"])

    days_in_range = sorted(daily_map.keys())
    daily_series = []
    cumulative = 0.0
    for day in days_in_range:
        amt = round(daily_map[day], 2)
        cumulative = round(cumulative + amt, 2)
        daily_series.append(
            {
                "day": day,
                "label": f"{day:02d} {datetime(y, m, 1).strftime('%b')}",
                "daily_spend": amt,
                "cumulative_spend": cumulative,
            }
        )

    return {"month": m, "year": y, "daily": daily_series}


@router.get("/analytics/bank-charges")
def get_bank_charges_analytics(
    month: Optional[int] = Query(default=None, ge=1, le=12),
    year: Optional[int] = Query(default=None, ge=2020, le=2100),
    current_user: Dict = Depends(get_current_user),
    db: Database = Depends(get_db),
) -> Dict:
    cur_m, cur_y = get_current_month_year()
    m = month or cur_m
    y = year or cur_y
    start, end = month_bounds(m, y)

    items = list(
        db.transactions.find(
            {
                "user_id": current_user["user_id"],
                "category": "Bank Charges",
                "date": {"$gte": start, "$lt": end},
            },
            {"_id": 0, "dedupe_hash": 0},
        ).sort("date", -1)
    )
    total_this_month = round(sum(float(i["amount"]) for i in items), 2)

    # Month-by-month comparison (last 6 months)
    monthly_comparison = []
    for offset in range(-5, 1):
        mm, yy = _shift_month(m, y, offset)
        ms, me = month_bounds(mm, yy)
        m_items = list(
            db.transactions.find(
                {
                    "user_id": current_user["user_id"],
                    "category": "Bank Charges",
                    "date": {"$gte": ms, "$lt": me},
                },
                {"_id": 0, "amount": 1},
            )
        )
        monthly_comparison.append(
            {
                "label": datetime(yy, mm, 1).strftime("%b %Y"),
                "month": mm,
                "year": yy,
                "total": round(sum(float(x["amount"]) for x in m_items), 2),
                "count": len(m_items),
            }
        )

    # Group by bank name
    by_bank: Dict[str, float] = defaultdict(float)
    for i in items:
        by_bank[i["bank_name"]] += float(i["amount"])

    return {
        "month": m,
        "year": y,
        "total_this_month": total_this_month,
        "count": len(items),
        "charges": items,
        "by_bank": [{"bank_name": k, "total": round(v, 2)} for k, v in sorted(by_bank.items(), key=lambda x: -x[1])],
        "monthly_comparison": monthly_comparison,
    }


@router.get("/recurring-expenses")
def get_recurring_expenses(
    current_user: Dict = Depends(get_current_user),
    db: Database = Depends(get_db),
) -> Dict:
    items = detect_recurring_expenses(db, current_user["user_id"])
    return {"recurring_expenses": items, "count": len(items)}
