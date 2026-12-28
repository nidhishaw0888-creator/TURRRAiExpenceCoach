import logging
from typing import Any, Optional

from pymongo import ASCENDING, DESCENDING, MongoClient
from pymongo.database import Database
from pymongo.errors import PyMongoError

from .config import get_settings

logger = logging.getLogger(__name__)


class DatabaseManager:
    def __init__(self) -> None:
        self.client: Optional[Any] = None
        self.db: Optional[Database] = None
        self.is_mock: bool = False
        self.last_error: Optional[str] = None

    def connect(self, use_mock: Optional[bool] = None) -> Database:
        settings = get_settings()
        should_mock = settings.USE_MOCK_DB if use_mock is None else use_mock

        if should_mock:
            return self._connect_mock(settings.MONGODB_DB_NAME)

        try:
            client = MongoClient(
                settings.MONGODB_URI,
                serverSelectionTimeoutMS=10000,
                tz_aware=True,
            )
            client.admin.command("ping")
            self.client = client
            self.db = client[settings.MONGODB_DB_NAME]
            self.is_mock = False
            self.last_error = None
            self.ensure_indexes()
            logger.info("Connected to MongoDB database '%s'.", settings.MONGODB_DB_NAME)
            return self.db
        except PyMongoError as exc:
            self.last_error = str(exc)
            if settings.ALLOW_MOCK_DB_FALLBACK:
                logger.warning(
                    "MongoDB unavailable (%s). Falling back to embedded mongomock store.",
                    exc,
                )
                return self._connect_mock(settings.MONGODB_DB_NAME)
            raise

    def _connect_mock(self, db_name: str) -> Database:
        import mongomock

        self.client = mongomock.MongoClient(tz_aware=True)
        self.db = self.client[db_name]
        self.is_mock = True
        self.ensure_indexes()
        logger.info("Connected to embedded mongomock database '%s'.", db_name)
        return self.db

    def ensure_indexes(self) -> None:
        if self.db is None:
            return

        # Users
        self.db.users.create_index([("email", ASCENDING)], unique=True)
        self.db.users.create_index([("user_id", ASCENDING)], unique=True)

        # Transactions
        self.db.transactions.create_index([("transaction_id", ASCENDING)], unique=True)
        self.db.transactions.create_index(
            [("user_id", ASCENDING), ("date", DESCENDING)]
        )
        self.db.transactions.create_index(
            [("user_id", ASCENDING), ("category", ASCENDING)]
        )
        # Migrate legacy compound sparse indexes (which treated multiple ref-less SMS as duplicates)
        # to partialFilterExpression safely without failing startup on existing Atlas clusters.
        for idx_name, key_spec, partial_expr in (
            ("uniq_user_reference_id", [("user_id", ASCENDING), ("reference_id", ASCENDING)], {"reference_id": {"$type": "string"}}),
            ("uniq_user_dedupe_hash", [("user_id", ASCENDING), ("dedupe_hash", ASCENDING)], {"dedupe_hash": {"$type": "string"}}),
        ):
            try:
                existing_info = self.db.transactions.index_information()
                if idx_name in existing_info and "partialFilterExpression" not in existing_info[idx_name]:
                    self.db.transactions.drop_index(idx_name)
            except Exception:
                pass
            self.db.transactions.create_index(
                key_spec,
                unique=True,
                partialFilterExpression=partial_expr,
                name=idx_name,
            )

        # Budgets
        self.db.budgets.create_index(
            [("user_id", ASCENDING), ("month", ASCENDING), ("year", ASCENDING)],
            unique=True,
        )

        # Budget Events (tracks one-time exceeded animations per month/year)
        self.db.budget_events.create_index([("event_id", ASCENDING)], unique=True)
        self.db.budget_events.create_index(
            [
                ("user_id", ASCENDING),
                ("event_type", ASCENDING),
                ("budget_month", ASCENDING),
                ("budget_year", ASCENDING),
            ],
            unique=True,
            name="uniq_user_budget_event_period",
        )

        # Savings Goals
        self.db.savings_goals.create_index([("goal_id", ASCENDING)], unique=True)
        self.db.savings_goals.create_index(
            [("user_id", ASCENDING), ("status", ASCENDING)]
        )

        # Notifications (unified reminders & alerts)
        self.db.notifications.create_index(
            [("notification_id", ASCENDING)], unique=True
        )
        self.db.notifications.create_index(
            [("user_id", ASCENDING), ("created_at", DESCENDING)]
        )
        self.db.notifications.create_index(
            [("user_id", ASCENDING), ("event_key", ASCENDING)],
            sparse=True,
            name="idx_user_notif_event_key",
        )

        # Notification Settings
        self.db.notification_settings.create_index(
            [("user_id", ASCENDING)], unique=True
        )

        # Legacy Alerts (kept indexed for backwards compatibility)
        self.db.alerts.create_index([("alert_id", ASCENDING)], unique=True)
        self.db.alerts.create_index(
            [("user_id", ASCENDING), ("created_at", DESCENDING)]
        )
        self.db.alerts.create_index(
            [("user_id", ASCENDING), ("event_key", ASCENDING)],
            sparse=True,
        )

        # AI Conversations
        self.db.ai_conversations.create_index(
            [("conversation_id", ASCENDING)], unique=True
        )
        self.db.ai_conversations.create_index(
            [("user_id", ASCENDING), ("updated_at", DESCENDING)]
        )

        # Spending summaries
        self.db.spending_summaries.create_index(
            [("user_id", ASCENDING), ("month", ASCENDING), ("year", ASCENDING)],
            unique=True,
        )

        # Learned merchant rules
        self.db.merchant_rules.create_index(
            [("user_id", ASCENDING), ("merchant_key", ASCENDING)],
            unique=True,
        )

        # Sync status metadata per user
        self.db.sync_status.create_index([("user_id", ASCENDING)], unique=True)

    def get_db(self) -> Database:
        if self.db is None:
            return self.connect()
        return self.db

    def close(self) -> None:
        if self.client is not None:
            self.client.close()
            self.client = None
            self.db = None


db_manager = DatabaseManager()


def get_db() -> Database:
    return db_manager.get_db()
