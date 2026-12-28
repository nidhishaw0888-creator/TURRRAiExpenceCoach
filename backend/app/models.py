from datetime import datetime
from typing import Dict, List, Literal, Optional

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator, model_validator

ALL_CATEGORIES: List[str] = [
    "Food",
    "Travel",
    "Petrol/Fuel",
    "Bills",
    "Shopping",
    "Entertainment",
    "Healthcare",
    "Education",
    "Bank Charges",
    "Income",
    "Transfers",
    "Refunds",
    "Others",
    "Others / Unknown",
]

MANUAL_POPUP_CATEGORIES: List[str] = ["Food", "Travel", "Bills", "Others"]

EXPENSE_CATEGORIES = {
    "Food",
    "Travel",
    "Petrol/Fuel",
    "Bills",
    "Shopping",
    "Entertainment",
    "Healthcare",
    "Education",
    "Bank Charges",
    "Others",
    "Others / Unknown",
}

DEFAULT_ALERT_THRESHOLDS: List[int] = [50, 75, 90, 100]

DEFAULT_NOTIFICATION_PREFERENCES: Dict[str, bool] = {
    "budget_thresholds": True,
    "budget_review": True,
    "savings_goals": True,
    "recurring_expenses": True,
    "unusual_spending": True,
    "pending_categorization": True,
    "bank_charges": True,
    "end_of_month_summary": True,
}


# ---------- Auth ----------
class UserRegisterRequest(BaseModel):
    name: str = Field(..., min_length=2, max_length=80)
    email: EmailStr
    password: str = Field(..., min_length=6, max_length=128)


class UserLoginRequest(BaseModel):
    email: EmailStr
    password: str = Field(..., min_length=1, max_length=128)


class UserPublic(BaseModel):
    user_id: str
    name: str
    email: str
    created_at: datetime


class AuthResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserPublic


# ---------- Transactions ----------
class TransactionIngestRequest(BaseModel):
    sms_text: str = Field(..., min_length=5, max_length=2000)
    sender: Optional[str] = Field(default=None, max_length=64)
    source: str = Field(default="android_sms", max_length=40)
    received_at: Optional[datetime] = None


class TransactionBatchIngestRequest(BaseModel):
    messages: List[TransactionIngestRequest] = Field(..., min_length=1, max_length=50)


class ManualCategorizeRequest(BaseModel):
    category: str
    custom_reason: Optional[str] = Field(default=None, max_length=160)

    @field_validator("category")
    @classmethod
    def check_manual_category(cls, v: str) -> str:
        valid = set(ALL_CATEGORIES) | {"Others"}
        if v not in valid:
            raise ValueError(f"Unsupported category: {v}")
        return v

    @model_validator(mode="after")
    def validate_custom_reason(self) -> "ManualCategorizeRequest":
        if self.category == "Others":
            cleaned = (self.custom_reason or "").strip()
            if not cleaned:
                raise ValueError(
                    "Please enter what you spent on when selecting 'Others'."
                )
            self.custom_reason = cleaned
        else:
            self.custom_reason = None
        return self


class TransactionUpdateRequest(BaseModel):
    merchant: Optional[str] = Field(default=None, min_length=1, max_length=120)
    description: Optional[str] = Field(default=None, max_length=300)
    category: Optional[str] = None
    custom_reason: Optional[str] = Field(default=None, max_length=160)
    notes: Optional[str] = Field(default=None, max_length=300)

    @field_validator("category")
    @classmethod
    def check_category(cls, v: Optional[str]) -> Optional[str]:
        if v is None:
            return v
        valid = set(ALL_CATEGORIES) | {"Others"}
        if v not in valid:
            raise ValueError(f"Unsupported category: {v}")
        return v

    @model_validator(mode="after")
    def check_others_reason(self) -> "TransactionUpdateRequest":
        if self.category == "Others":
            cleaned = (self.custom_reason or "").strip()
            if not cleaned:
                raise ValueError(
                    "Please provide a custom reason when category is 'Others'."
                )
            self.custom_reason = cleaned
        return self


class TransactionResponse(BaseModel):
    model_config = ConfigDict(extra="ignore")

    transaction_id: str
    user_id: str
    amount: float
    merchant: str
    description: str
    date: datetime
    bank_name: str
    account_masked: Optional[str] = None
    payment_method: str = "Unknown"
    transaction_type: Literal["debit", "credit"]
    category: str
    custom_reason: Optional[str] = None
    confidence_score: float
    categorization_status: Literal["confirmed", "pending"]
    reference_id: Optional[str] = None
    bank_charge_type: Optional[str] = None
    is_bank_charge: bool = False
    is_unusual: bool = False
    unusual_reason: Optional[str] = None
    source: str = "android_sms"
    created_at: datetime


class IngestResult(BaseModel):
    status: Literal["created", "duplicate", "ignored"]
    message: str
    transaction: Optional[TransactionResponse] = None
    needs_manual_categorization: bool = False
    budget_exceeded_triggered: bool = False
    budget_event_id: Optional[str] = None


# ---------- Budget & Budget Events ----------
class BudgetUpsertRequest(BaseModel):
    monthly_limit: float = Field(..., gt=0, le=100_000_000)
    month: Optional[int] = Field(default=None, ge=1, le=12)
    year: Optional[int] = Field(default=None, ge=2020, le=2100)
    alert_thresholds: List[int] = Field(default_factory=lambda: [50, 75, 90, 100])

    @field_validator("alert_thresholds")
    @classmethod
    def validate_thresholds(cls, value: List[int]) -> List[int]:
        if not value:
            return [50, 75, 90, 100]
        cleaned = sorted({int(t) for t in value if 1 <= int(t) <= 200})
        if not cleaned:
            raise ValueError("Alert thresholds must be between 1 and 200.")
        return cleaned


class BudgetUpdateRequest(BaseModel):
    monthly_limit: Optional[float] = Field(default=None, gt=0, le=100_000_000)
    month: Optional[int] = Field(default=None, ge=1, le=12)
    year: Optional[int] = Field(default=None, ge=2020, le=2100)
    alert_thresholds: Optional[List[int]] = None

    @field_validator("alert_thresholds")
    @classmethod
    def validate_thresholds(cls, value: Optional[List[int]]) -> Optional[List[int]]:
        if value is None:
            return None
        cleaned = sorted({int(t) for t in value if 1 <= int(t) <= 200})
        if not cleaned:
            raise ValueError("Alert thresholds must be between 1 and 200.")
        return cleaned


class BudgetEventResponse(BaseModel):
    model_config = ConfigDict(extra="ignore")

    event_id: str
    user_id: str
    event_type: str
    budget_month: int
    budget_year: int
    monthly_limit: float = 0.0
    expenses: float = 0.0
    exceeded_by: float = 0.0
    triggered_at: datetime
    animation_seen: bool = False


class BudgetSummaryResponse(BaseModel):
    month: int
    year: int
    budget_configured: bool = False
    monthly_limit: float
    alert_thresholds: List[int]
    income: float
    expenses: float
    regular_expenses: float
    bank_charges: float
    transfers: float
    refunds: float
    remaining_budget: float
    exceeded_by: float
    percent_used: float
    frog_stage: str
    frog_message: str
    pending_count: int
    unread_alerts_count: int
    transaction_count: int = 0
    category_totals: Dict[str, float]
    budget_exceeded_event_id: Optional[str] = None
    should_play_exceeded_animation: bool = False


# ---------- Savings Goals ----------
class SavingsGoalCreateRequest(BaseModel):
    goal_name: str = Field(..., min_length=2, max_length=100)
    target_amount: float = Field(..., gt=0, le=1_000_000_000)
    monthly_target: float = Field(..., gt=0, le=100_000_000)
    amount_saved: float = Field(default=0.0, ge=0, le=1_000_000_000)
    target_date: Optional[str] = None


class SavingsGoalUpdateRequest(BaseModel):
    goal_name: Optional[str] = Field(default=None, min_length=2, max_length=100)
    target_amount: Optional[float] = Field(default=None, gt=0, le=1_000_000_000)
    monthly_target: Optional[float] = Field(default=None, gt=0, le=100_000_000)
    amount_saved: Optional[float] = Field(default=None, ge=0, le=1_000_000_000)
    add_contribution: Optional[float] = Field(default=None, gt=0, le=100_000_000)
    contribution_note: Optional[str] = Field(default=None, max_length=160)
    target_date: Optional[str] = None
    status: Optional[Literal["active", "paused", "completed"]] = None


class SavingsGoalResponse(BaseModel):
    model_config = ConfigDict(extra="ignore")

    goal_id: str
    user_id: str
    goal_name: str
    target_amount: float
    monthly_target: float
    amount_saved: float
    target_date: Optional[str] = None
    status: Literal["active", "paused", "completed"] = "active"
    progress_percent: float = 0.0
    remaining_amount: float = 0.0
    estimated_completion_date: Optional[str] = None
    created_at: datetime
    updated_at: datetime


class SavingsSummaryResponse(BaseModel):
    month: int
    year: int
    total_monthly_target: float
    total_target_amount: float
    total_confirmed_saved: float
    confirmed_saved_this_month: float
    estimated_monthly_savings: float
    eligible_income: float
    eligible_expenses: float
    transfers_excluded: float
    refunds_credited: float
    remaining_to_save: float
    percent_completed: float
    overall_goal_progress_percent: float
    status_code: Literal["no_goal", "falling_behind", "achieved", "exceeded"]
    status_message: str
    active_goals_count: int
    goals: List[SavingsGoalResponse]


# ---------- Alerts (Legacy) & Notifications ----------
class AlertResponse(BaseModel):
    model_config = ConfigDict(extra="ignore")

    alert_id: str
    user_id: str
    alert_type: str
    severity: str = "info"
    message: str
    transaction_id: Optional[str] = None
    is_read: bool = False
    event_key: Optional[str] = None
    created_at: datetime


class NotificationResponse(BaseModel):
    model_config = ConfigDict(extra="ignore")

    notification_id: str
    user_id: str
    notification_type: str
    title: str
    message: str
    severity: str = "info"
    related_goal_id: Optional[str] = None
    related_transaction_id: Optional[str] = None
    is_read: bool = False
    created_at: datetime


class NotificationSettingsUpdateRequest(BaseModel):
    browser_enabled: Optional[bool] = None
    push_enabled: Optional[bool] = None
    reminder_time: Optional[str] = Field(default=None, pattern=r"^\d{2}:\d{2}$")
    preferences: Optional[Dict[str, bool]] = None


class NotificationSettingsResponse(BaseModel):
    model_config = ConfigDict(extra="ignore")

    user_id: str
    browser_enabled: bool = False
    push_enabled: bool = False
    reminder_time: str = "09:00"
    preferences: Dict[str, bool] = Field(
        default_factory=lambda: dict(DEFAULT_NOTIFICATION_PREFERENCES)
    )
    updated_at: datetime


# ---------- Sync Status ----------
class SyncStatusResponse(BaseModel):
    data_source: str = "android_sms"
    connection_status: Literal["connected", "disconnected"]
    last_synced_at: Optional[datetime] = None
    total_transactions: int = 0
    database_mode: str = "mongodb"
    ai_configured: bool = False


# ---------- AI Coach (TURRR) ----------
class AIChatRequest(BaseModel):
    message: str = Field(..., min_length=1, max_length=1500)
    conversation_id: Optional[str] = None
    month: Optional[int] = Field(default=None, ge=1, le=12)
    year: Optional[int] = Field(default=None, ge=2020, le=2100)
    language: Optional[str] = Field(default="auto", max_length=20)


class AIConversationMessage(BaseModel):
    role: Literal["user", "assistant"]
    content: str
    timestamp: str
    provider: Optional[str] = None
    language: Optional[str] = None
    voice_mood: Optional[str] = None


class AIChatResponse(BaseModel):
    conversation_id: str
    reply: str
    provider: str
    detected_language: str = "en"
    voice_mood: str = "happy"
    context_used: Dict[str, object]
    messages: List[AIConversationMessage]


class AIConversationSummary(BaseModel):
    model_config = ConfigDict(extra="ignore")

    conversation_id: str
    title: str
    message_count: int
    preferred_language: str = "auto"
    created_at: datetime
    updated_at: datetime


class AIConversationDetail(BaseModel):
    model_config = ConfigDict(extra="ignore")

    conversation_id: str
    user_id: str
    title: str
    preferred_language: str = "auto"
    messages: List[AIConversationMessage]
    created_at: datetime
    updated_at: datetime


class AudioTranscribeBase64Request(BaseModel):
    audio_base64: str = Field(..., min_length=10)
    filename: str = Field(default="recording.webm", max_length=120)
    mime_type: str = Field(default="audio/webm", max_length=80)
    language: Optional[str] = Field(default="auto", max_length=20)


class TranscribeResponse(BaseModel):
    text: str
    detected_language: str = "en"
    provider: str


class TTSSpeakRequest(BaseModel):
    text: str = Field(..., min_length=1, max_length=3000)
    language: Optional[str] = Field(default="auto", max_length=20)
    mood: Optional[str] = Field(default="auto", max_length=24)
