# 🐸 TURRR — AI-Powered Expense Coach

A real-data-driven full-stack personal finance coach featuring **TURRR**, the unified animated frog mascot and Groq-powered AI financial assistant. Built on FastAPI, MongoDB, React + Vite + Tailwind CSS + Framer Motion + Recharts, plus a Kotlin Android SMS Companion app.

---

## Project Structure

```text
ai-expense-coach/
├── backend/
│   ├── app/
│   │   ├── main.py                      # FastAPI entry point, scheduler loop, /health, /metrics
│   │   ├── config.py                    # Pydantic settings (.env, JWT_SECRET/JWT_SECRET_KEY, GROQ_API_KEY)
│   │   ├── database.py                  # MongoDB Atlas connection & unique indexes (mongomock dev fallback)
│   │   ├── models.py                    # Pydantic schemas for transactions, budgets, savings, notifications, AI
│   │   ├── security.py                  # bcrypt password hashing + PyJWT ownership enforcement
│   │   ├── metrics.py                   # Prometheus metrics & optional Langfuse tracing
│   │   ├── services/
│   │   │   ├── sms_parser.py            # Bank/UPI SMS regex parser (masks accounts, blocks OTPs/spam)
│   │   │   ├── categorizer.py           # 12-category + bank charge detector + learned merchant rules
│   │   │   ├── transaction_service.py   # Real SMS ingestion, deduplication & sync status tracking
│   │   │   ├── budget_service.py        # Backend budget math, threshold alerts & persistent budget_events
│   │   │   ├── savings_service.py       # My Savings Goals (confirmed vs estimated savings separation)
│   │   │   ├── notification_service.py  # Deduplicated reminders, preferences & scheduler evaluator
│   │   │   └── ai_coach.py              # TURRR Groq Cloud LLM integration with conversation persistence
│   │   └── routers/
│   │       ├── auth.py                  # /auth/register, /auth/login, /auth/me
│   │       ├── transactions.py          # /transactions, /ingest, /ingest/batch, /{id}/categorize
│   │       ├── budget.py                # /budget, /budget/summary, /budget/events, /events/{id}/seen
│   │       ├── savings.py               # /savings-goals, /savings-goals/summary, /{goal_id}
│   │       ├── notifications.py         # /notifications, /read-all, /settings, /evaluate
│   │       ├── sync.py                  # /sync/status (data source connection & last sync timestamp)
│   │       ├── alerts.py                # /alerts (legacy alert compatibility)
│   │       ├── analytics.py             # /analytics/* and /recurring-expenses
│   │       └── ai.py                    # /ai/chat, /transcribe, /speak, /languages, /conversations, /monthly-insights
│   ├── tests/
│   │   └── test_expense_coach.py
│   ├── requirements.txt
│   ├── .env.example                     # Safe placeholder template (do not commit .env)
│   └── Dockerfile
├── frontend/
│   ├── src/
│   │   ├── components/
│   │   │   ├── Dashboard.jsx            # Real-data dashboard with sync status & empty state
│   │   │   ├── Navbar.jsx               # Brand logo target ([data-turrr-logo]) & live badges
│   │   │   ├── SummaryCards.jsx         # Income, Expenses, Remaining Budget, Bank Charges
│   │   │   ├── BudgetFrog.jsx           # TURRR 5-state budget card & progress bar
│   │   │   ├── FrogMascotSvg.jsx        # Original animated green frog mascot SVG
│   │   │   ├── AlertsPanel.jsx          # Alert history card on dashboard
│   │   │   ├── AlertToast.jsx           # Visible webpage popup toast alerts for real backend events
│   │   │   ├── BrokenGlassOverlay.jsx   # Exact 6-step ANGRY RED → ZOOM → TONGUE → IMPACT → CRACK → WARNING
│   │   │   ├── TurrrLoginJump.jsx       # Login jump animation landing on the actual navbar logo
│   │   │   ├── TurrrFloatingGreeter.jsx # Multi-waypoint hopping bottom frog with arcs & squash/stretch
│   │   │   ├── SavingsGoals.jsx         # My Savings Goals (confirmed vs estimated savings)
│   │   │   ├── NotificationCenter.jsx   # Reminder history, preferences & Browser Notification API
│   │   │   ├── ManualCategoryModal.jsx  # Food / Travel / Bills / Others (+ custom reason)
│   │   │   ├── AICoach.jsx              # TURRR Groq AI chat with saved conversation history
│   │   │   ├── SpendingCharts.jsx       # Recharts pie, bar, line & daily overview charts
│   │   │   ├── BankCharges.jsx          # Dedicated hidden bank deduction tracker
│   │   │   ├── RecurringExpenses.jsx    # Subscription & recurring payment detector
│   │   │   ├── TransactionList.jsx      # Searchable/filterable real transaction table
│   │   │   ├── SmsSimulatorModal.jsx    # Real SMS submission form (zero dummy presets)
│   │   │   ├── BudgetSettings.jsx       # Budget limit & configurable alert thresholds
│   │   │   ├── Login.jsx / Register.jsx
│   │   ├── context/AuthContext.jsx
│   │   ├── lib/api.js & lib/format.js
│   │   └── test/App.test.jsx
│   ├── vercel.json
│   └── Dockerfile
├── android-companion/                   # Kotlin Android SMS Reader companion app
├── monitoring/prometheus.yml
├── docker-compose.yml
├── render.yaml
└── .gitignore                           # Ignores .env, node_modules, .venv, dist
```

---

## Quick Start

### 1. Backend (FastAPI)

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
copy .env.example .env
# Edit backend/.env with your real MongoDB Atlas URI, JWT_SECRET, GROQ_API_KEY, and Langfuse keys
uvicorn app.main:app --reload --port 8000
```

- Swagger API docs: `http://127.0.0.1:8000/docs`
- Health check: `http://127.0.0.1:8000/health`
- Prometheus metrics: `http://127.0.0.1:8000/metrics`

### 2. Frontend (React + Vite)

```powershell
cd frontend
npm install
npm run dev
```

- App: `http://localhost:5173`

---

## Key Features

- **Real Data Only**: Zero hardcoded transactions, zero starter dummy budgets, and zero demo endpoints. Empty accounts clearly show `"No transactions yet. Your financial insights will appear here once transactions are connected."` along with live data source connection status and last-synced timestamp.
- **My Savings Goals**: Create multiple goals, track confirmed contributions separately from estimated cashflow savings (`Eligible income − Eligible expenses`, transfers excluded), pause/resume/complete/delete goals, and receive falling-behind / achieved / exceeded alerts.
- **Reminder Notifications**: Backend scheduled evaluator (`REMINDER_CHECK_INTERVAL_SECONDS`) and event-driven triggers for budget thresholds (50/75/90/100%), monthly budget review, savings targets, upcoming recurring bills, unusual spending, pending categorizations, bank charges, and end-of-month recaps — plus Browser Notification API support and per-category settings.
- **TURRR AI Financial Assistant**: Powered by Groq Cloud (`openai/gpt-oss-20b`) exclusively through the backend with full user-scoped financial context, saved conversation history, follow-up awareness, typing indicator, clear-chat option, plain-text response formatting (no raw Markdown asterisks), and explicit `503` error reporting if `GROQ_API_KEY` is missing.
- **Multilingual Voice Assistant**: Record speech via the mic button (`POST /ai/transcribe` using Groq Whisper `whisper-large-v3` with automatic language detection for English, Telugu, Hindi, Tamil, Kannada, Malayalam, Bengali, Marathi, Gujarati, and mixed speech). Replies are spoken aloud via `POST /ai/speak` using natural neural voices (`edge-tts`, no extra API key required) with play/pause, mute/unmute, single-audio management, and browser `SpeechSynthesis` fallback.
- **Confidence-Based SMS Categorization**: Automatically classifies bank/UPI SMS across 13 categories (including dedicated `Petrol/Fuel`, `Bank Charges`, `Transfers`, `Refunds`, and `Income`) with concatenated UPI merchant matching, optional Groq contextual fallback for descriptive unknown merchants, and user-isolated learned merchant rules.
- **Visible In-App Alert Popups**: Real backend events (budget 50/75/90/100%, exceeded, unusual spending, bank charges, pending categorizations, savings goals, recurring bills) appear as dismissible toast popups (`AlertToast`) without repeating across refreshes, alongside optional permission-gated browser notifications.
- **Dashboard Cleanup**: Duplicate recent transactions list removed from the dashboard while keeping the full Transactions page, summary cards, savings goals, charts, bank charges, alerts, and recurring expenses.
- **TURRR Animations**:
  - **Login Jump**: After authentication, TURRR leaps from the corner onto the actual rendered navbar logo (`[data-turrr-logo]`) with `"Ribbit! Welcome back! 🐸"`.
  - **Bottom Floating Greeter**: Hops smoothly in a continuous wave-like loop across 6 intermediate waypoints (`3% → 19% → 35% → 51% → 67% → 83%` and back) with crouch, curved upward arc, apex, descent, landing squash, rebound stretch, pauses, and rotating speech bubbles (independent of the budget frog).
  - **In-Place Extreme Angry Red Frog Budget Exceeded Sequence**: Triggered strictly when actual eligible expenses exceed the monthly budget (`expenses > monthly_limit`). The frog stays anchored in its **exact original dashboard position** (never zooms or moves to the center), turns bright red, emits layered smoke/steam/embers, opens its mouth, shoots a **giant expanding tongue** across the screen from its mouth coordinates, shakes the screen on impact, cracks the glass ONLY after impact, and shows `"OH NO! YOU HAVE EXCEEDED YOUR MONTHLY BUDGET!"` with budget, spent, exceeded amount, and a personalized tip — persisted via backend `budget_events` so refreshes never replay an already-seen event and new months trigger fresh.
  - Full `reduced-motion` accessibility toggle.

### Voice & AI Environment Variables (`backend/.env`)

```env
GROQ_API_KEY=gsk_your_groq_api_key_here
GROQ_MODEL=openai/gpt-oss-20b
GROQ_STT_MODEL=whisper-large-v3
TTS_ENABLED=true
# Optional: custom designed cartoon frog voice via ElevenLabs Multilingual v2
ELEVENLABS_API_KEY=
ELEVENLABS_VOICE_ID=
ELEVENLABS_MODEL_ID=eleven_multilingual_v2
```

---

## Running Tests

```powershell
# Backend
cd backend
.\.venv\Scripts\python.exe -m pytest -v

# Frontend
cd frontend
npm test
npm run build
```

---

## Security & Secrets Notice

- Real credentials belong ONLY in local `backend/.env` (gitignored) or your deployment platform's secret manager (Render / Vercel environment variables).
- URL-encode special characters in MongoDB Atlas passwords (e.g., `@` → `%40`).
- Never expose `GROQ_API_KEY`, `JWT_SECRET`, or `MONGODB_URI` in frontend code or public repositories.
