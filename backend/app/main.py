import asyncio
import contextlib
import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from prometheus_client import CONTENT_TYPE_LATEST, generate_latest

from .config import get_settings
from .database import db_manager
from .metrics import HTTP_REQUESTS_TOTAL
from .routers import (
    ai,
    alerts,
    analytics,
    auth,
    budget,
    notifications,
    savings,
    sync,
    transactions,
)
from .services.notification_service import evaluate_scheduled_reminders

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s | %(levelname)s | %(name)s | %(message)s",
)
logger = logging.getLogger(__name__)


async def _reminder_scheduler_loop(interval_seconds: int):
    """Background reminder evaluator so scheduled notifications work even when dashboard is closed."""
    while True:
        try:
            db = db_manager.get_db()
            created = evaluate_scheduled_reminders(db)
            if created > 0:
                logger.info("Scheduled reminder run created %d notification(s).", created)
        except Exception as exc:
            logger.warning("Scheduled reminder check failed: %s", exc)
        await asyncio.sleep(max(60, interval_seconds))


@asynccontextmanager
async def lifespan(_app: FastAPI):
    settings = get_settings()
    db_manager.connect()
    scheduler_task = None
    if settings.ENVIRONMENT != "test":
        scheduler_task = asyncio.create_task(
            _reminder_scheduler_loop(settings.REMINDER_CHECK_INTERVAL_SECONDS)
        )
    try:
        yield
    finally:
        if scheduler_task is not None:
            scheduler_task.cancel()
            with contextlib.suppress(asyncio.CancelledError):
                await scheduler_task
        db_manager.close()


settings = get_settings()
app = FastAPI(
    title=settings.APP_NAME,
    version="2.0.0",
    description="TURRR AI-Powered Expense Coach API with real-data SMS sync, Monthly Savings Goals, Reminder Notifications, Budget Events, and Groq LLM coaching.",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def record_metrics_middleware(request: Request, call_next):
    response = await call_next(request)
    HTTP_REQUESTS_TOTAL.labels(
        method=request.method,
        path=request.url.path,
        status=str(response.status_code),
    ).inc()
    return response


@app.get("/health", tags=["Health"])
def health_check():
    cfg = get_settings()
    return {
        "status": "ok",
        "assistant": "TURRR",
        "database_mode": "mongomock" if db_manager.is_mock else "mongodb",
        "groq_configured": bool(cfg.GROQ_API_KEY),
    }


@app.get("/metrics", tags=["Monitoring"])
def prometheus_metrics():
    return Response(content=generate_latest(), media_type=CONTENT_TYPE_LATEST)


app.include_router(auth.router)
app.include_router(transactions.router)
app.include_router(budget.router)
app.include_router(savings.router)
app.include_router(notifications.router)
app.include_router(sync.router)
app.include_router(alerts.router)
app.include_router(analytics.router)
app.include_router(ai.router)
