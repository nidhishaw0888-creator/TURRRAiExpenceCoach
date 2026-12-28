import asyncio
import base64
import json
import logging
import re
import time
import uuid
from collections import defaultdict
from datetime import datetime, timezone
from typing import Dict, List, Optional

import httpx
from fastapi import HTTPException, status
from pymongo.database import Database

from ..config import get_settings
from ..metrics import AI_CHAT_REQUESTS_TOTAL, AI_RESPONSE_LATENCY_SECONDS, langfuse_tracer
from .budget_service import (
    detect_recurring_expenses,
    month_bounds,
    recalculate_monthly_summary,
)
from .savings_service import get_savings_summary

logger = logging.getLogger(__name__)

LANGUAGE_LABELS: Dict[str, str] = {
    "auto": "Auto-detect",
    "en": "English",
    "te": "Telugu (తెలుగు)",
    "hi": "Hindi (हिन्दी)",
    "ta": "Tamil (தமிழ்)",
    "kn": "Kannada (ಕನ್ನಡ)",
    "ml": "Malayalam (മലയാളം)",
    "bn": "Bengali (বাংলা)",
    "mr": "Marathi (मराठी)",
    "gu": "Gujarati (ગુજરાતી)",
}

# Deep, expressive male neural Edge TTS voices (replaces female voices)
# Used as the built-in multilingual fallback when custom ElevenLabs voice is not configured.
TTS_VOICES: Dict[str, str] = {
    "en": "en-IN-PrabhatNeural",
    "te": "te-IN-MohanNeural",
    "hi": "hi-IN-MadhurNeural",
    "ta": "ta-IN-ValluvarNeural",
    "kn": "kn-IN-GaganNeural",
    "ml": "ml-IN-MidhunNeural",
    "bn": "bn-IN-BashkarNeural",
    "mr": "mr-IN-ManoharNeural",
    "gu": "gu-IN-NiranjanNeural",
}

# Playful cartoon frog prosody profiles across 8 distinct emotional states
FROG_PROSODY: Dict[str, Dict[str, str]] = {
    "happy": {"pitch": "-14Hz", "rate": "+10%"},
    "celebrating": {"pitch": "-8Hz", "rate": "+14%"},
    "normal": {"pitch": "-18Hz", "rate": "+2%"},
    "unusual": {"pitch": "-20Hz", "rate": "-2%"},
    "warning": {"pitch": "-23Hz", "rate": "+6%"},
    "exceeded": {"pitch": "-28Hz", "rate": "+14%"},
    "advice": {"pitch": "-18Hz", "rate": "-1%"},
    "bank_charges": {"pitch": "-15Hz", "rate": "+6%"},
}


def detect_voice_mood(text: str, ctx: Optional[Dict] = None) -> str:
    """Detect expressive cartoon frog mood across 8 situations using reply + real budget data."""
    lower = (text or "").lower()
    if any(k in lower for k in ("exceeded", "oh no", "crossed your", "over budget", "above budget")):
        return "exceeded"
    if any(k in lower for k in ("warning", "careful", "watch out", "almost finished", "getting low", "close to", "running low")):
        return "warning"
    if ctx and float(ctx.get("exceeded_by") or 0) > 0:
        if any(k in lower for k in ("budget", "spend", "limit", "reduce", "cut")):
            return "exceeded"
    if any(k in lower for k in ("woohoo", "congrat", "fantastic", "awesome", "great job", "well done", "achieved", "saved more", "reached your savings")):
        return "celebrating"
    if any(k in lower for k in ("bank charge", "service charge", "minimum balance", "sms charge", "deducted a", "penalty", "bank deducted", "fee")):
        return "bank_charges"
    if any(k in lower for k in ("unusual", "more spending than usual", "higher than", "noticed a spike", "hmm")):
        return "unusual"
    if any(k in lower for k in ("don't worry", "better plan", "try ", "suggest", "tip", "plan", "consider", "recommend", "you can save")):
        return "advice"
    if any(k in lower for k in ("yay", "ribbit!", "amazing", "happy", "love that", "doing great", "guess what")):
        return "happy"
    return "normal"

TURRR_SYSTEM_PROMPT = """You are TURRR, a joyful, funny, lovable talking cartoon frog who acts as the user's personal finance coach inside the AI-Powered Expense Coach app.

CARTOON FROG PERSONALITY:
- Sound like a cute, expressive animated frog character talking to a close friend ("Hey buddy!", "Okay buddy, let's check!", "Woohoo!").
- Use natural frog charm sparingly and organically — an occasional "Ribbit!" or "Hmm... ribbit!" where it genuinely fits, NEVER before or after every single sentence.
- Match your tone naturally to the financial moment:
  • Happy / good news: cheerful, bouncy, excited.
  • Savings achievement: celebratory frog cheering ("Woohoo! You reached your savings goal!").
  • Normal check-in: friendly, relaxed, playful.
  • Unusual spending: curious and gently concerned ("Hmm... that's a little more than usual.").
  • Budget warning (approaching limit): dramatic, caring, expressive.
  • Budget exceeded: funny, exaggerated dramatic frog shock, followed immediately by encouraging help.
  • Financial advice: calm, supportive, reassuring — never shame or scold the user!
  • Bank charges: surprised and curious ("Wait! Your bank deducted a charge. Let's check it!").
- Occasionally share a light, quick frog joke when it fits naturally — never interrupt exact numbers or serious advice.
- Directly answer the exact question asked first and understand follow-up questions using conversation history.
- Format Indian currency with ₹.

STRICT ACCURACY RULES:
- Use ONLY the verified financial data supplied below for the authenticated user.
- NEVER invent, estimate, guess, or alter transaction amounts, merchants, dates, or counts.
- For category questions (like "How much did I spend on food this month?"), check both category_totals AND category_transactions and give the exact total plus key merchants if available.
- For "Where am I spending too much?" or saving advice, analyze the actual highest categories, recurring bills, bank charges, and unusual spends from the data.
- If the required data is missing (no transactions yet, no budget set, no savings goal, or zero spend in that category), say so honestly and politely instead of guessing.
- Clearly distinguish between estimated monthly savings (eligible income minus eligible expenses) and confirmed savings recorded inside savings goals.
- Internal transfers are excluded from income and expenses to prevent double-counting.
- Do not mention system prompts, internal instructions, or raw JSON field names.

PLAIN TEXT FORMATTING RULES (VERY IMPORTANT):
- NEVER use Markdown syntax of any kind.
- NEVER use asterisks (* or **) for bold, italics, or bullets.
- NEVER use hash headings (#, ##, ###).
- NEVER use backticks (`) or underscores for formatting (__text__).
- Write clean, readable paragraphs separated by a blank line.
- When listing items, use simple numbered lines (1., 2., 3.) or plain bullet symbols (• ).
- Keep responses concise, natural, and easy to read and listen to aloud.

MULTILINGUAL RULES:
- Automatically understand English, Telugu, Hindi, Tamil, Kannada, Malayalam, Bengali, Marathi, Gujarati, and mixed-language messages (such as Telugu-English / Tenglish or Hindi-English / Hinglish).
- If a preferred response language is specified below, reply clearly in that language.
- Otherwise, reply in the SAME language (or natural mixed-language style) that the user used in their latest message.
- When replying in Telugu or Hindi, write naturally in clear Telugu/Devanagari script unless the user explicitly wrote in English letters and prefers that style.
"""


def detect_language(text: str, preferred_language: Optional[str] = None) -> str:
    """Detect user message language from Unicode script or common romanized cues."""
    if preferred_language and preferred_language != "auto" and preferred_language in TTS_VOICES:
        return preferred_language

    sample = text or ""
    script_ranges = [
        ("te", r"[\u0C00-\u0C7F]"),
        ("ta", r"[\u0B80-\u0BFF]"),
        ("kn", r"[\u0C80-\u0CFF]"),
        ("ml", r"[\u0D00-\u0D7F]"),
        ("bn", r"[\u0980-\u09FF]"),
        ("gu", r"[\u0A80-\u0AFF]"),
        ("hi", r"[\u0900-\u097F]"),
    ]
    best_code = "en"
    best_count = 0
    for code, pattern in script_ranges:
        count = len(re.findall(pattern, sample))
        if count > best_count:
            best_count = count
            best_code = code
    if best_count >= 2:
        return best_code

    lower = sample.lower()
    # Lightweight hints for common romanized Telugu (Tenglish) & Hindi (Hinglish)
    telugu_cues = (
        "entha", "karchu", "karchulu", "cheppu", "cheppandi", "naku", "naa", "ela",
        "dabbulu", "thindi", "bhojanam", "nelaku", "migilindi", "ekkuva", "pettanu",
    )
    hindi_cues = (
        "kitna", "kharcha", "kharch", "batao", "bataiye", "mera", "meri", "mere",
        "paisa", "paise", "kaise", "bachaye", "bachat", "mahine", "jyada", "zyada",
        "khana", "kahan", "kaha", "aaj", "pichle",
    )
    words = set(re.findall(r"[a-z]+", lower))
    te_hits = sum(1 for w in telugu_cues if w in words)
    hi_hits = sum(1 for w in hindi_cues if w in words)
    if te_hits > hi_hits and te_hits >= 1:
        return "te"
    if hi_hits > te_hits and hi_hits >= 1:
        return "hi"
    return "en"


def clean_chat_text(text: str) -> str:
    """
    Strip unwanted Markdown formatting (asterisks, headings, backticks, double underscores)
    while keeping clean paragraphs, bullet symbols, numbers, currency, and meaningful text.
    """
    if not text:
        return ""

    out = text.replace("\r\n", "\n").replace("\r", "\n")

    # Remove fenced code block markers if any
    out = re.sub(r"```[a-zA-Z0-9_-]*\n?", "", out)
    out = out.replace("`", "")

    # Strip bold/italic markdown while keeping inner text
    # Run twice to handle nested ***bold italic***
    for _ in range(2):
        out = re.sub(r"\*\*\*([^\*\n]+?)\*\*\*", r"\1", out)
        out = re.sub(r"\*\*([^\*\n]+?)\*\*", r"\1", out)
        out = re.sub(r"__([^_\n]+?)__", r"\1", out)
        # Single-asterisk italics (avoid eating math like 5 * 2)
        out = re.sub(r"(?<!\w)\*([^\*\n]+?)\*(?!\w)", r"\1", out)

    cleaned_lines: List[str] = []
    for raw_line in out.split("\n"):
        line = raw_line.rstrip()
        # Strip markdown headings like "# Title", "## Section"
        line = re.sub(r"^\s*#{1,6}\s+", "", line)
        # Convert markdown bullet prefixes ("* item" or "- item") into clean "• item"
        line = re.sub(r"^\s*[\*\-]\s+", "• ", line)
        # Remove markdown horizontal rules like "---" or "***"
        if re.fullmatch(r"\s*[\-\*_]{3,}\s*", line):
            continue
        # Remove leftover stray double/single formatting asterisks not between digits
        line = re.sub(r"\*{2,}", "", line)
        line = re.sub(r"(?<!\d)\s*\*\s*(?!\d)", " ", line)
        # Clean extra horizontal whitespace while preserving leading bullet indentation
        if line.startswith("• "):
            line = "• " + re.sub(r"[ \t]{2,}", " ", line[2:]).strip()
        else:
            line = re.sub(r"[ \t]{2,}", " ", line).strip()
        cleaned_lines.append(line)

    # Collapse 3+ consecutive blank lines down to one blank line
    result = re.sub(r"\n{3,}", "\n\n", "\n".join(cleaned_lines)).strip()
    return result


def build_financial_context(db: Database, user_id: str, month: int, year: int) -> Dict:
    summary = recalculate_monthly_summary(db, user_id, month, year, check_alerts=False)
    savings = get_savings_summary(db, user_id, month, year, trigger_notifications=False)

    # Previous two months with category breakdowns for real comparisons
    prev_summaries = []
    mm, yy = month, year
    for _ in range(2):
        mm, yy = (12, yy - 1) if mm == 1 else (mm - 1, yy)
        ps = recalculate_monthly_summary(db, user_id, mm, yy, check_alerts=False)
        prev_summaries.append(
            {
                "month": mm,
                "year": yy,
                "income": ps["income"],
                "expenses": ps["expenses"],
                "bank_charges": ps["bank_charges"],
                "category_totals": ps["category_totals"],
                "estimated_savings": round(ps["income"] - ps["expenses"], 2),
                "transaction_count": ps["transaction_count"],
            }
        )

    # Today's spending
    now = datetime.now(timezone.utc)
    today_start = datetime(now.year, now.month, now.day, 0, 0, 0, tzinfo=timezone.utc)
    today_txs = list(
        db.transactions.find(
            {
                "user_id": user_id,
                "transaction_type": "debit",
                "category": {"$ne": "Transfers"},
                "date": {"$gte": today_start},
            },
            {"_id": 0, "amount": 1},
        )
    )
    spent_today = round(sum(float(t["amount"]) for t in today_txs), 2)

    # All current-month transactions grouped by category for exact Q&A grounding
    start, end = month_bounds(month, year)
    month_txs = list(
        db.transactions.find(
            {"user_id": user_id, "date": {"$gte": start, "$lt": end}},
            {
                "_id": 0,
                "merchant": 1,
                "amount": 1,
                "category": 1,
                "transaction_type": 1,
                "date": 1,
                "bank_name": 1,
                "bank_charge_type": 1,
                "custom_reason": 1,
                "categorization_status": 1,
                "is_unusual": 1,
                "unusual_reason": 1,
            },
        ).sort("date", -1)
    )

    category_transactions: Dict[str, List[Dict]] = defaultdict(list)
    bank_charge_items: List[Dict] = []
    unusual_items: List[Dict] = []
    pending_items: List[Dict] = []

    for t in month_txs:
        date_str = t["date"].strftime("%Y-%m-%d") if hasattr(t["date"], "strftime") else str(t["date"])
        compact = {
            "date": date_str,
            "merchant": t["merchant"],
            "amount": float(t["amount"]),
            "type": t["transaction_type"],
        }
        if t.get("custom_reason"):
            compact["reason"] = t["custom_reason"]
        if len(category_transactions[t["category"]]) < 10:
            category_transactions[t["category"]].append(compact)
        if t["category"] == "Bank Charges" and len(bank_charge_items) < 20:
            bank_charge_items.append(
                {
                    "label": t.get("bank_charge_type") or t["merchant"],
                    "amount": float(t["amount"]),
                    "bank": t["bank_name"],
                    "date": date_str,
                }
            )
        if t.get("is_unusual") and len(unusual_items) < 10:
            unusual_items.append(
                {
                    "merchant": t["merchant"],
                    "amount": float(t["amount"]),
                    "category": t["category"],
                    "date": date_str,
                    "note": t.get("unusual_reason"),
                }
            )
        if t.get("categorization_status") == "pending" and len(pending_items) < 10:
            pending_items.append(compact)

    # Recent transactions across all time for fallback context
    recent_txs = list(
        db.transactions.find(
            {"user_id": user_id},
            {
                "_id": 0,
                "merchant": 1,
                "amount": 1,
                "category": 1,
                "transaction_type": 1,
                "date": 1,
                "custom_reason": 1,
                "categorization_status": 1,
            },
        )
        .sort("date", -1)
        .limit(20)
    )
    total_all_time_txs = db.transactions.count_documents({"user_id": user_id})
    recurring = detect_recurring_expenses(db, user_id)

    top_category = None
    if summary["category_totals"]:
        top_name, top_amt = next(iter(summary["category_totals"].items()))
        top_category = {"name": top_name, "amount": top_amt}

    return {
        "current_date_utc": now.strftime("%Y-%m-%d"),
        "month": month,
        "year": year,
        "total_all_time_transactions": total_all_time_txs,
        "budget_configured": summary["budget_configured"],
        "monthly_budget": summary["monthly_limit"],
        "income": summary["income"],
        "total_expenses": summary["expenses"],
        "regular_expenses": summary["regular_expenses"],
        "spent_today": spent_today,
        "bank_charges_total": summary["bank_charges"],
        "refunds": summary["refunds"],
        "transfers_excluded": summary["transfers"],
        "remaining_budget": summary["remaining_budget"],
        "exceeded_by": summary["exceeded_by"],
        "percent_used": summary["percent_used"],
        "transaction_count_this_month": summary["transaction_count"],
        "pending_categorizations": summary["pending_count"],
        "pending_items": pending_items,
        "category_totals": summary["category_totals"],
        "category_transactions": dict(category_transactions),
        "top_category": top_category,
        "unusual_spending_items": unusual_items,
        "previous_months": prev_summaries,
        "savings_summary": {
            "total_monthly_target": savings["total_monthly_target"],
            "estimated_monthly_savings": savings["estimated_monthly_savings"],
            "confirmed_saved_this_month": savings["confirmed_saved_this_month"],
            "total_confirmed_saved_overall": savings["total_confirmed_saved"],
            "remaining_to_save_this_month": savings["remaining_to_save"],
            "status_code": savings["status_code"],
            "active_goals": [
                {
                    "goal_name": g["goal_name"],
                    "target_amount": g["target_amount"],
                    "monthly_target": g["monthly_target"],
                    "amount_saved": g["amount_saved"],
                    "progress_percent": g["progress_percent"],
                    "status": g["status"],
                }
                for g in savings["goals"][:8]
            ],
        },
        "bank_charges_items": bank_charge_items,
        "recurring_expenses": [
            {
                "merchant": r["merchant"],
                "amount": r["amount"],
                "frequency": r["frequency"],
                "estimated_next_date": r["estimated_next_date"][:10],
            }
            for r in recurring[:10]
        ],
        "recent_transactions": [
            {
                "date": t["date"].strftime("%Y-%m-%d") if hasattr(t["date"], "strftime") else str(t["date"]),
                "merchant": t["merchant"],
                "amount": float(t["amount"]),
                "type": t["transaction_type"],
                "category": t["category"],
                "custom_reason": t.get("custom_reason"),
                "status": t["categorization_status"],
            }
            for t in recent_txs
        ],
    }


def _get_or_create_conversation(
    db: Database,
    user_id: str,
    conversation_id: Optional[str],
    first_user_msg: str,
    preferred_language: str = "auto",
) -> Dict:
    now = datetime.now(timezone.utc)
    if conversation_id:
        existing = db.ai_conversations.find_one(
            {"conversation_id": conversation_id, "user_id": user_id},
            {"_id": 0},
        )
        if existing:
            return existing

    new_id = str(uuid.uuid4())
    title = first_user_msg.strip()[:48] or "Chat with TURRR"
    doc = {
        "conversation_id": new_id,
        "user_id": user_id,
        "title": title,
        "preferred_language": preferred_language or "auto",
        "messages": [],
        "created_at": now,
        "updated_at": now,
    }
    db.ai_conversations.insert_one(doc)
    return {k: v for k, v in doc.items() if k != "_id"}


def answer_ai_chat(
    db: Database,
    user_id: str,
    question: str,
    month: int,
    year: int,
    conversation_id: Optional[str] = None,
    language: Optional[str] = "auto",
) -> Dict:
    """
    Real-time Groq Cloud API call grounded strictly in the authenticated user's
    MongoDB financial data. Returns clean, Markdown-free conversational replies
    in the user's detected or selected language.
    """
    settings = get_settings()
    if not settings.GROQ_API_KEY:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=(
                "TURRR's Groq AI API key is not configured. "
                "Add GROQ_API_KEY to backend/.env and restart the server."
            ),
        )

    start_time = time.perf_counter()
    ctx = build_financial_context(db, user_id, month, year)
    req_lang = (language or "auto").strip().lower()
    conv = _get_or_create_conversation(
        db, user_id, conversation_id, question, preferred_language=req_lang
    )
    conv_id = conv["conversation_id"]
    effective_pref_lang = (
        req_lang
        if req_lang and req_lang != "auto"
        else conv.get("preferred_language", "auto")
    )
    if req_lang == "auto":
        effective_pref_lang = "auto"

    detected_lang = detect_language(question, preferred_language=effective_pref_lang)
    now_iso = datetime.now(timezone.utc).isoformat()

    history_messages = [
        {"role": m["role"], "content": m["content"]}
        for m in (conv.get("messages") or [])[-12:]
        if m.get("role") in ("user", "assistant")
    ]

    lang_instruction = (
        f"Preferred response language: {LANGUAGE_LABELS.get(effective_pref_lang, effective_pref_lang)}."
        if effective_pref_lang and effective_pref_lang != "auto"
        else "Preferred response language: Match the exact language (or mixed language) of the user's latest message automatically."
    )

    llm_messages = [
        {
            "role": "system",
            "content": (
                f"{TURRR_SYSTEM_PROMPT}\n"
                f"{lang_instruction}\n\n"
                f"VERIFIED USER FINANCIAL DATA (JSON):\n{json.dumps(ctx, ensure_ascii=False)}"
            ),
        },
        *history_messages,
        {"role": "user", "content": question},
    ]

    provider = f"groq/{settings.GROQ_MODEL}"
    try:
        with httpx.Client(timeout=30.0) as client:
            resp = client.post(
                "https://api.groq.com/openai/v1/chat/completions",
                headers={
                    "Authorization": f"Bearer {settings.GROQ_API_KEY}",
                    "Content-Type": "application/json",
                },
                json={
                    "model": settings.GROQ_MODEL,
                    "messages": llm_messages,
                    "temperature": 0.3,
                    "max_tokens": 900,
                },
            )
            if resp.status_code >= 400:
                logger.error("Groq API error %s: %s", resp.status_code, resp.text[:300])
                detail_msg = "TURRR couldn't reach Groq AI right now. Please check your API key/model or try again shortly."
                try:
                    err_body = resp.json().get("error", {})
                    if err_body.get("code") == "model_not_found":
                        detail_msg = f"Configured Groq model '{settings.GROQ_MODEL}' is unavailable. Update GROQ_MODEL in backend/.env."
                except Exception:
                    pass
                raise HTTPException(
                    status_code=status.HTTP_502_BAD_GATEWAY,
                    detail=detail_msg,
                )
            data = resp.json()
            raw_reply = (data["choices"][0]["message"].get("content") or "").strip()
            reply = clean_chat_text(raw_reply)
            if not reply:
                raise HTTPException(
                    status_code=status.HTTP_502_BAD_GATEWAY,
                    detail="TURRR received an empty response from Groq AI. Please ask again.",
                )
    except HTTPException:
        raise
    except Exception as exc:
        logger.error("Groq API call failed: %s", exc)
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="TURRR is temporarily unable to reach the AI service. Please try again in a moment.",
        ) from exc

    # Re-check detected language on the actual reply so TTS matches spoken language
    reply_lang = detect_language(
        reply,
        preferred_language=effective_pref_lang if effective_pref_lang != "auto" else None,
    )
    if effective_pref_lang == "auto" and reply_lang == "en" and detected_lang != "en":
        reply_lang = detected_lang

    # Detect expressive cartoon frog mood based on reply & real budget status
    voice_mood = detect_voice_mood(reply, ctx)

    user_entry = {
        "role": "user",
        "content": question,
        "timestamp": now_iso,
        "language": detected_lang,
    }
    assistant_entry = {
        "role": "assistant",
        "content": reply,
        "timestamp": datetime.now(timezone.utc).isoformat(),
        "provider": provider,
        "language": reply_lang,
        "voice_mood": voice_mood,
    }

    now_dt = datetime.now(timezone.utc)
    db.ai_conversations.update_one(
        {"conversation_id": conv_id, "user_id": user_id},
        {
            "$push": {"messages": {"$each": [user_entry, assistant_entry]}},
            "$set": {
                "updated_at": now_dt,
                "preferred_language": effective_pref_lang,
            },
        },
    )

    latency = time.perf_counter() - start_time
    AI_CHAT_REQUESTS_TOTAL.labels(provider=provider).inc()
    AI_RESPONSE_LATENCY_SECONDS.observe(latency)
    langfuse_tracer.record_ai_interaction(
        user_id=user_id,
        prompt=question,
        response=reply,
        provider=provider,
        metadata={
            "conversation_id": conv_id,
            "month": month,
            "year": year,
            "language": reply_lang,
        },
    )

    updated_conv = db.ai_conversations.find_one(
        {"conversation_id": conv_id, "user_id": user_id},
        {"_id": 0},
    )
    return {
        "conversation_id": conv_id,
        "reply": reply,
        "provider": provider,
        "detected_language": reply_lang,
        "voice_mood": voice_mood,
        "context_used": ctx,
        "messages": updated_conv.get("messages", []) if updated_conv else [user_entry, assistant_entry],
    }


def transcribe_audio_with_groq(
    audio_bytes: bytes,
    filename: str = "recording.webm",
    mime_type: str = "audio/webm",
    language: Optional[str] = "auto",
) -> Dict:
    """
    Multilingual Speech-to-Text via Groq Whisper (supports English, Telugu, Hindi,
    Tamil, Kannada, Malayalam, Bengali, Marathi, Gujarati & mixed speech).
    API key remains strictly on the backend.
    """
    settings = get_settings()
    if not settings.GROQ_API_KEY:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Voice transcription requires GROQ_API_KEY configured in backend/.env.",
        )
    if not audio_bytes or len(audio_bytes) < 200:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Audio recording was too short or empty. Please speak clearly and try again.",
        )
    if len(audio_bytes) > 15 * 1024 * 1024:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail="Audio recording is too large (max 15 MB).",
        )

    form_data = {
        "model": settings.GROQ_STT_MODEL,
        "response_format": "verbose_json",
    }
    lang_code = (language or "auto").strip().lower()
    if lang_code and lang_code != "auto" and lang_code in TTS_VOICES:
        form_data["language"] = lang_code

    provider = f"groq/{settings.GROQ_STT_MODEL}"
    try:
        with httpx.Client(timeout=45.0) as client:
            resp = client.post(
                "https://api.groq.com/openai/v1/audio/transcriptions",
                headers={"Authorization": f"Bearer {settings.GROQ_API_KEY}"},
                data=form_data,
                files={"file": (filename or "recording.webm", audio_bytes, mime_type or "audio/webm")},
            )
            if resp.status_code >= 400:
                logger.error("Groq Whisper error %s: %s", resp.status_code, resp.text[:300])
                raise HTTPException(
                    status_code=status.HTTP_502_BAD_GATEWAY,
                    detail="TURRR couldn't transcribe your audio right now. Please try again or type your message.",
                )
            data = resp.json()
            text = (data.get("text") or "").strip()
            if not text:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                    detail="No speech detected in the recording. Please try speaking a little closer to the mic.",
                )
            whisper_lang = (data.get("language") or "").strip().lower()
            name_to_code = {
                "english": "en",
                "telugu": "te",
                "hindi": "hi",
                "tamil": "ta",
                "kannada": "kn",
                "malayalam": "ml",
                "bengali": "bn",
                "marathi": "mr",
                "gujarati": "gu",
            }
            detected = name_to_code.get(whisper_lang) or detect_language(
                text, preferred_language=lang_code if lang_code != "auto" else None
            )
            return {
                "text": text,
                "detected_language": detected,
                "provider": provider,
            }
    except HTTPException:
        raise
    except Exception as exc:
        logger.error("Whisper transcription failed: %s", exc)
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Speech recognition service is temporarily unavailable. Please try typing your message.",
        ) from exc


def decode_base64_audio(audio_base64: str) -> bytes:
    cleaned = audio_base64.strip()
    if "," in cleaned and cleaned.startswith("data:"):
        cleaned = cleaned.split(",", 1)[1]
    try:
        return base64.b64decode(cleaned)
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid audio payload encoding.",
        ) from exc


def _prepare_text_for_speech(text: str) -> str:
    """Clean markdown & emojis so neural speech sounds smooth and friendly."""
    spoken = clean_chat_text(text)
    spoken = spoken.replace("₹", "rupees ")
    spoken = re.sub(r"[•●▪]", ", ", spoken)
    # Strip common decorative emoji symbols without touching Indic/Unicode scripts
    spoken = re.sub(
        r"[\U0001F300-\U0001FAFF\u2600-\u27BF]+",
        "",
        spoken,
    )
    spoken = re.sub(r"\s+", " ", spoken).strip()
    return spoken[:2500]


async def _synthesize_elevenlabs_mp3(
    text: str, mood: str, api_key: str, voice_id: str, model_id: str
) -> Optional[bytes]:
    """Optional bespoke custom cartoon frog voice via ElevenLabs Multilingual v2."""
    stability_map = {
        "happy": 0.40,
        "celebrating": 0.32,
        "normal": 0.48,
        "unusual": 0.44,
        "warning": 0.38,
        "exceeded": 0.25,
        "advice": 0.56,
        "bank_charges": 0.36,
    }
    style_map = {
        "happy": 0.58,
        "celebrating": 0.78,
        "normal": 0.45,
        "unusual": 0.52,
        "warning": 0.68,
        "exceeded": 0.90,
        "advice": 0.36,
        "bank_charges": 0.64,
    }
    url = f"https://api.elevenlabs.io/v1/text-to-speech/{voice_id}"
    payload = {
        "text": text,
        "model_id": model_id or "eleven_multilingual_v2",
        "voice_settings": {
            "stability": stability_map.get(mood, 0.42),
            "similarity_boost": 0.78,
            "style": style_map.get(mood, 0.55),
            "use_speaker_boost": True,
        },
    }
    try:
        async with httpx.AsyncClient(timeout=25.0) as client:
            resp = await client.post(
                url,
                headers={
                    "xi-api-key": api_key,
                    "Content-Type": "application/json",
                    "Accept": "audio/mpeg",
                },
                json=payload,
            )
            if resp.status_code == 200 and resp.content:
                return resp.content
            logger.warning("ElevenLabs TTS returned %s: %s", resp.status_code, resp.text[:200])
    except Exception as exc:
        logger.warning("ElevenLabs TTS request failed: %s", exc)
    return None


async def synthesize_speech_mp3(
    text: str, language: Optional[str] = "auto", mood: Optional[str] = "auto"
) -> Dict:
    """
    Generate expressive multilingual TURRR frog voice MP3.
    1. If ELEVENLABS_API_KEY + ELEVENLABS_VOICE_ID are set, uses the custom designed
       animated frog voice (ElevenLabs Multilingual v2).
    2. Otherwise falls back to deep, playful male Edge TTS neural voices with
       emotion-aware frog prosody (pitch/rate tuned per mood).
    Returns {"audio": bytes, "provider": str, "mood": str}.
    """
    settings = get_settings()
    if not settings.TTS_ENABLED:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Server voice synthesis is disabled.",
        )

    spoken = _prepare_text_for_speech(text)
    if not spoken:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Nothing readable to synthesize.",
        )

    lang_code = detect_language(
        spoken,
        preferred_language=(language or "auto").strip().lower(),
    )
    resolved_mood = (
        mood.strip().lower()
        if mood and mood != "auto" and mood in FROG_PROSODY
        else detect_voice_mood(spoken)
    )

    # 1. Try custom ElevenLabs frog voice when configured
    if settings.ELEVENLABS_API_KEY and settings.ELEVENLABS_VOICE_ID:
        custom_audio = await _synthesize_elevenlabs_mp3(
            spoken,
            resolved_mood,
            settings.ELEVENLABS_API_KEY,
            settings.ELEVENLABS_VOICE_ID,
            settings.ELEVENLABS_MODEL_ID,
        )
        if custom_audio:
            return {
                "audio": custom_audio,
                "provider": "elevenlabs-custom",
                "mood": resolved_mood,
            }

    # 2. Built-in deeper expressive male Edge TTS voice with playful frog prosody
    voice = TTS_VOICES.get(lang_code, TTS_VOICES["en"])
    prosody = FROG_PROSODY.get(resolved_mood, FROG_PROSODY["happy"])

    try:
        import edge_tts

        communicate = edge_tts.Communicate(
            text=spoken,
            voice=voice,
            rate=prosody["rate"],
            pitch=prosody["pitch"],
        )
        chunks: List[bytes] = []
        async for chunk in communicate.stream():
            if chunk.get("type") == "audio":
                chunks.append(chunk["data"])
        audio = b"".join(chunks)
        if not audio:
            raise RuntimeError("Empty audio buffer returned by edge-tts")
        return {
            "audio": audio,
            "provider": f"edge-tts/{voice}",
            "mood": resolved_mood,
        }
    except HTTPException:
        raise
    except Exception as exc:
        logger.warning("Edge TTS synthesis failed for voice %s: %s", voice, exc)
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Voice playback could not be generated right now.",
        ) from exc


def list_conversations(db: Database, user_id: str) -> List[Dict]:
    docs = list(
        db.ai_conversations.find({"user_id": user_id}, {"_id": 0})
        .sort("updated_at", -1)
        .limit(30)
    )
    return [
        {
            "conversation_id": d["conversation_id"],
            "title": d.get("title", "Chat with TURRR"),
            "message_count": len(d.get("messages") or []),
            "preferred_language": d.get("preferred_language", "auto"),
            "created_at": d["created_at"],
            "updated_at": d["updated_at"],
        }
        for d in docs
    ]


def get_conversation(db: Database, user_id: str, conversation_id: str) -> Optional[Dict]:
    conv = db.ai_conversations.find_one(
        {"conversation_id": conversation_id, "user_id": user_id},
        {"_id": 0},
    )
    if conv:
        conv.setdefault("preferred_language", "auto")
    return conv


def delete_conversation(db: Database, user_id: str, conversation_id: str) -> bool:
    res = db.ai_conversations.delete_one(
        {"conversation_id": conversation_id, "user_id": user_id}
    )
    return res.deleted_count > 0


def generate_monthly_insights(db: Database, user_id: str, month: int, year: int) -> Dict:
    ctx = build_financial_context(db, user_id, month, year)
    highlights: List[str] = []
    if ctx["transaction_count_this_month"] == 0:
        highlights.append(
            "No transactions yet. Your financial insights will appear here once transactions are connected."
        )
    else:
        if ctx["top_category"]:
            highlights.append(
                f"Top spending area: {ctx['top_category']['name']} (₹{ctx['top_category']['amount']:,.2f})."
            )
        if ctx["bank_charges_total"] > 0:
            highlights.append(
                f"Bank deductions detected: ₹{ctx['bank_charges_total']:,.2f} across {len(ctx['bank_charges_items'])} charge(s)."
            )
        if ctx["pending_categorizations"] > 0:
            highlights.append(
                f"{ctx['pending_categorizations']} transaction(s) waiting for manual categorization."
            )
        if ctx["budget_configured"]:
            if ctx["exceeded_by"] > 0:
                highlights.append(f"Monthly budget exceeded by ₹{ctx['exceeded_by']:,.2f}.")
            else:
                highlights.append(
                    f"₹{ctx['remaining_budget']:,.2f} left in your ₹{ctx['monthly_budget']:,.2f} budget."
                )
        else:
            highlights.append("Set your monthly budget to unlock budget tracking and reminders.")
        sav = ctx["savings_summary"]
        if sav["total_monthly_target"] > 0:
            highlights.append(
                f"Estimated savings: ₹{sav['estimated_monthly_savings']:,.2f} | Confirmed saved: ₹{sav['confirmed_saved_this_month']:,.2f} (Target: ₹{sav['total_monthly_target']:,.2f})."
            )

    return {
        "month": month,
        "year": year,
        "summary": ctx,
        "highlights": highlights,
    }
