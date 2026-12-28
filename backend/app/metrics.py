import logging
from typing import Any, Dict, Optional

from prometheus_client import Counter, Histogram

from .config import get_settings

logger = logging.getLogger(__name__)

# Prometheus metrics
HTTP_REQUESTS_TOTAL = Counter(
    "expense_coach_http_requests_total",
    "Total HTTP requests",
    ["method", "path", "status"],
)
SMS_INGESTED_TOTAL = Counter(
    "expense_coach_sms_ingested_total",
    "Total SMS transaction ingestion attempts",
    ["outcome"],
)
MANUAL_CATEGORIZATIONS_TOTAL = Counter(
    "expense_coach_manual_categorizations_total",
    "Total manual expense categorizations completed",
    ["category"],
)
BUDGET_EXCEEDED_EVENTS_TOTAL = Counter(
    "expense_coach_budget_exceeded_events_total",
    "Total budget exceeded events triggered",
)
AI_CHAT_REQUESTS_TOTAL = Counter(
    "expense_coach_ai_chat_requests_total",
    "Total AI coach chat requests",
    ["provider"],
)
AI_RESPONSE_LATENCY_SECONDS = Histogram(
    "expense_coach_ai_response_latency_seconds",
    "Latency of AI coach responses",
)


class LangfuseTracer:
    """Optional Langfuse trace helper that safely no-ops when keys are unset."""

    def __init__(self) -> None:
        self._client: Optional[Any] = None
        self._initialized = False

    def _get_client(self) -> Optional[Any]:
        if self._initialized:
            return self._client
        self._initialized = True
        settings = get_settings()
        if not (settings.LANGFUSE_PUBLIC_KEY and settings.LANGFUSE_SECRET_KEY):
            return None
        try:
            from langfuse import Langfuse

            self._client = Langfuse(
                public_key=settings.LANGFUSE_PUBLIC_KEY,
                secret_key=settings.LANGFUSE_SECRET_KEY,
                host=settings.LANGFUSE_HOST,
            )
            logger.info("Langfuse tracing enabled.")
        except Exception as exc:  # pragma: no cover - optional telemetry
            logger.warning("Langfuse initialization skipped: %s", exc)
            self._client = None
        return self._client

    def record_ai_interaction(
        self,
        user_id: str,
        prompt: str,
        response: str,
        provider: str,
        metadata: Optional[Dict[str, Any]] = None,
    ) -> None:
        client = self._get_client()
        if client is None:
            return
        try:
            if hasattr(client, "create_event"):
                # Langfuse SDK v5+
                client.create_event(
                    name="turrr_ai_chat",
                    input={"prompt": prompt, "user_id": user_id},
                    output={"reply": response},
                    metadata={"provider": provider, "user_id": user_id, **(metadata or {})},
                )
            elif hasattr(client, "trace"):
                # Older Langfuse SDK fallback
                client.trace(
                    name="turrr_ai_chat",
                    user_id=user_id,
                    input={"prompt": prompt},
                    output={"reply": response},
                    metadata={"provider": provider, **(metadata or {})},
                )
        except Exception as exc:  # pragma: no cover - optional telemetry
            logger.debug("Langfuse trace failed: %s", exc)


langfuse_tracer = LangfuseTracer()
