from typing import Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pymongo.database import Database

from ..database import get_db
from ..models import (
    SavingsGoalCreateRequest,
    SavingsGoalResponse,
    SavingsGoalUpdateRequest,
    SavingsSummaryResponse,
)
from ..security import get_current_user
from ..services.savings_service import (
    create_savings_goal,
    delete_savings_goal,
    get_savings_summary,
    list_savings_goals,
    update_savings_goal,
)

router = APIRouter(prefix="/savings-goals", tags=["Savings Goals"])


@router.post("", response_model=SavingsGoalResponse, status_code=status.HTTP_201_CREATED)
def create_goal(
    payload: SavingsGoalCreateRequest,
    current_user: Dict = Depends(get_current_user),
    db: Database = Depends(get_db),
) -> SavingsGoalResponse:
    goal = create_savings_goal(db, current_user["user_id"], payload.model_dump())
    return SavingsGoalResponse(**goal)


@router.get("", response_model=List[SavingsGoalResponse])
def get_goals(
    current_user: Dict = Depends(get_current_user),
    db: Database = Depends(get_db),
) -> List[SavingsGoalResponse]:
    goals = list_savings_goals(db, current_user["user_id"])
    return [SavingsGoalResponse(**g) for g in goals]


@router.get("/summary", response_model=SavingsSummaryResponse)
def get_summary(
    month: Optional[int] = Query(default=None, ge=1, le=12),
    year: Optional[int] = Query(default=None, ge=2020, le=2100),
    current_user: Dict = Depends(get_current_user),
    db: Database = Depends(get_db),
) -> SavingsSummaryResponse:
    summary = get_savings_summary(
        db, current_user["user_id"], month=month, year=year, trigger_notifications=True
    )
    return SavingsSummaryResponse(**summary)


@router.patch("/{goal_id}", response_model=SavingsGoalResponse)
def patch_goal(
    goal_id: str,
    payload: SavingsGoalUpdateRequest,
    current_user: Dict = Depends(get_current_user),
    db: Database = Depends(get_db),
) -> SavingsGoalResponse:
    updated = update_savings_goal(
        db, current_user["user_id"], goal_id, payload.model_dump(exclude_unset=True)
    )
    if not updated:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Savings goal not found.",
        )
    return SavingsGoalResponse(**updated)


@router.delete("/{goal_id}", status_code=status.HTTP_200_OK)
def remove_goal(
    goal_id: str,
    current_user: Dict = Depends(get_current_user),
    db: Database = Depends(get_db),
) -> Dict:
    deleted = delete_savings_goal(db, current_user["user_id"], goal_id)
    if not deleted:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Savings goal not found.",
        )
    return {"message": "Savings goal deleted.", "goal_id": goal_id}
