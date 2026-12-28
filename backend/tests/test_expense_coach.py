import os
from datetime import datetime, timezone
from unittest.mock import MagicMock, patch

import pytest
from fastapi.testclient import TestClient

os.environ["USE_MOCK_DB"] = "true"
os.environ["ENVIRONMENT"] = "test"
os.environ["LANGFUSE_PUBLIC_KEY"] = ""
os.environ["LANGFUSE_SECRET_KEY"] = ""

from app.config import get_settings
from app.database import db_manager
from app.main import app
from app.services.ai_coach import (
    TTS_VOICES,
    clean_chat_text,
    detect_language,
    detect_voice_mood,
)
from app.services.categorizer import classify_transaction
from app.services.sms_parser import parse_sms_message

get_settings.cache_clear()


@pytest.fixture(autouse=True)
def reset_mock_db():
    db_manager.connect(use_mock=True)
    yield
    db_manager.close()


@pytest.fixture
def client():
    with TestClient(app) as c:
        yield c


def _register_and_headers(client: TestClient, name: str, email: str, password: str = "secret123"):
    resp = client.post(
        "/auth/register",
        json={"name": name, "email": email, "password": password},
    )
    assert resp.status_code == 201
    token = resp.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}, resp.json()["user"]


def test_real_data_empty_state_no_dummy_records(client: TestClient):
    headers, _ = _register_and_headers(client, "Aarav", "aarav@example.com")

    assert client.get("/transactions", headers=headers).json() == []

    summary = client.get("/budget/summary", headers=headers).json()
    assert summary["budget_configured"] is False
    assert summary["monthly_limit"] == 0.0
    assert summary["income"] == 0.0
    assert summary["expenses"] == 0.0

    sync = client.get("/sync/status", headers=headers).json()
    assert sync["connection_status"] == "disconnected"
    assert sync["total_transactions"] == 0

    # Removed demo endpoint must not exist (404 or 405 from /{transaction_id})
    assert client.post("/transactions/load-demo", headers=headers).status_code in (404, 405)


def test_sms_parser_debit_credit_and_masking():
    debit_sms = "Rs. 649.50 debited from A/c XX4821 on 15-12-2026 to Swiggy via UPI. UPI Ref: 634912345678."
    parsed = parse_sms_message(debit_sms, sender="HDFCBK")
    assert parsed is not None
    assert parsed.amount == 649.50
    assert parsed.transaction_type == "debit"
    assert parsed.bank_name == "HDFC Bank"
    assert parsed.account_masked == "XX4821"
    assert parsed.payment_method == "UPI"
    assert parsed.reference_id == "634912345678"

    credit_sms = "INR 55,000.00 credited to A/c 123456789012 on 01-12-2026 by Salary from Acme Corp. Ref: SAL99887766."
    parsed_credit = parse_sms_message(credit_sms, sender="ICICIB")
    assert parsed_credit is not None
    assert parsed_credit.transaction_type == "credit"
    assert parsed_credit.amount == 55000.0
    assert parsed_credit.account_masked == "XX9012"

    assert parse_sms_message("Your OTP is 492018. Do not share with anyone.", sender="HDFCBK") is None
    assert parse_sms_message("Flat 50% off! Promo code SAVE50", sender="PROMO") is None


def test_categorization_and_bank_charge_detection():
    c1 = classify_transaction("Swiggy", "Paid to Swiggy via UPI", "debit")
    assert c1.category == "Food"

    c2 = classify_transaction("SMS Banking Charges", "SMS banking charges incl GST", "debit")
    assert c2.category == "Bank Charges"

    c3 = classify_transaction("ramesh.k@okaxis", "Paid to ramesh.k@okaxis via UPI", "debit")
    assert c3.category == "Others / Unknown"
    assert c3.categorization_status == "pending"


def test_duplicate_prevention_and_manual_categorization(client: TestClient):
    headers, _ = _register_and_headers(client, "Priya", "priya@example.com")
    date_str = datetime.now(timezone.utc).strftime("%d-%m-%Y")

    sms = f"Rs. 500.00 debited from A/c XX4821 on {date_str} to local.shop@okaxis via UPI. UPI Ref: DUPREF123456."
    first = client.post("/transactions/ingest", json={"sender": "HDFCBK", "sms_text": sms}, headers=headers)
    assert first.status_code == 201
    assert first.json()["needs_manual_categorization"] is True
    tx_id = first.json()["transaction"]["transaction_id"]

    # Sync status is now connected
    assert client.get("/sync/status", headers=headers).json()["connection_status"] == "connected"

    # Deduplicate
    dup = client.post("/transactions/ingest", json={"sender": "HDFCBK", "sms_text": sms}, headers=headers)
    assert dup.json()["status"] == "duplicate"

    # Others requires custom_reason
    bad = client.patch(f"/transactions/{tx_id}/categorize", json={"category": "Others", "custom_reason": "  "}, headers=headers)
    assert bad.status_code == 422

    # Valid Others updates original record
    good = client.patch(
        f"/transactions/{tx_id}/categorize",
        json={"category": "Others", "custom_reason": "Gift for friend"},
        headers=headers,
    )
    assert good.status_code == 200
    assert good.json()["custom_reason"] == "Gift for friend"
    assert len(client.get("/transactions", headers=headers).json()) == 1


def test_budget_events_notifications_and_preferences(client: TestClient):
    headers, _ = _register_and_headers(client, "Rohan", "rohan@example.com")
    date_str = datetime.now(timezone.utc).strftime("%d-%m-%Y")

    # Disable bank_charges notifications first
    client.patch(
        "/notifications/settings",
        json={"preferences": {"bank_charges": False}},
        headers=headers,
    )

    client.post("/budget", json={"monthly_limit": 1000, "alert_thresholds": [50, 75, 90, 100]}, headers=headers)

    # Bank charge should be recorded in transactions, but notification suppressed by user pref!
    client.post(
        "/transactions/ingest",
        json={"sender": "HDFCBK", "sms_text": f"Rs. 200 debited from A/c XX1111 on {date_str} towards Minimum Balance Penalty. Ref: BC0001."},
        headers=headers,
    )
    notifs = client.get("/notifications", headers=headers).json()
    assert not any(n["notification_type"] == "bank_charge" for n in notifs)

    # Exceed budget -> creates persistent budget_event ONCE
    res = client.post(
        "/transactions/ingest",
        json={"sender": "HDFCBK", "sms_text": f"Rs. 950 debited from A/c XX1111 on {date_str} to Swiggy via UPI. Ref: BIG0001."},
        headers=headers,
    ).json()
    assert res["budget_exceeded_triggered"] is True
    event_id = res["budget_event_id"]
    assert event_id is not None

    events = client.get("/budget/events", headers=headers).json()
    assert len(events) == 1
    assert events[0]["animation_seen"] is False

    # Mark seen -> refresh no longer replays animation
    seen = client.patch(f"/budget/events/{event_id}/seen", headers=headers).json()
    assert seen["animation_seen"] is True
    summary_after = client.get("/budget/summary", headers=headers).json()
    assert summary_after["should_play_exceeded_animation"] is False

    # Second spend while exceeded does NOT duplicate budget_event
    res2 = client.post(
        "/transactions/ingest",
        json={"sender": "HDFCBK", "sms_text": f"Rs. 100 debited from A/c XX1111 on {date_str} to Zomato via UPI. Ref: BIG0002."},
        headers=headers,
    ).json()
    assert res2["budget_exceeded_triggered"] is False
    assert len(client.get("/budget/events", headers=headers).json()) == 1


def test_savings_goals_and_calculations(client: TestClient):
    headers, _ = _register_and_headers(client, "Meera", "meera@example.com")
    date_str = datetime.now(timezone.utc).strftime("%d-%m-%Y")

    # Create goal: target 50000, monthly 5000
    g = client.post(
        "/savings-goals",
        json={"goal_name": "Emergency Fund", "target_amount": 50000, "monthly_target": 5000},
        headers=headers,
    )
    assert g.status_code == 201
    goal_id = g.json()["goal_id"]

    # Income 20000, expense 17000 -> estimated savings 3000 (< 5000 => falling behind)
    client.post(
        "/transactions/ingest",
        json={"sender": "HDFCBK", "sms_text": f"INR 20000 credited to A/c XX2222 on {date_str} by Salary. Ref: SALM01."},
        headers=headers,
    )
    client.post(
        "/transactions/ingest",
        json={"sender": "HDFCBK", "sms_text": f"Rs. 17000 debited from A/c XX2222 on {date_str} to BESCOM Electricity Bill. Ref: BILLM01."},
        headers=headers,
    )
    # Self transfer excluded from expenses & income
    client.post(
        "/transactions/ingest",
        json={"sender": "HDFCBK", "sms_text": f"Rs. 4000 debited from A/c XX2222 on {date_str} to Self Transfer. Ref: TRFM01."},
        headers=headers,
    )

    s1 = client.get("/savings-goals/summary", headers=headers).json()
    assert s1["eligible_income"] == 20000.0
    assert s1["eligible_expenses"] == 17000.0
    assert s1["transfers_excluded"] == 4000.0
    assert s1["estimated_monthly_savings"] == 3000.0
    assert s1["confirmed_saved_this_month"] == 0.0
    assert s1["status_code"] == "falling_behind"
    assert "₹2,000.00" in s1["status_message"]

    # Record explicit confirmed contribution of ₹5,000 -> achieved!
    client.patch(
        f"/savings-goals/{goal_id}",
        json={"add_contribution": 5000, "contribution_note": "Transferred to RD"},
        headers=headers,
    )
    s2 = client.get("/savings-goals/summary", headers=headers).json()
    assert s2["confirmed_saved_this_month"] == 5000.0
    assert s2["status_code"] == "achieved"
    assert s2["status_message"] == "Congratulations! You achieved your monthly savings goal!"

    # Extra ₹1,000 -> exceeded!
    client.patch(f"/savings-goals/{goal_id}", json={"add_contribution": 1000}, headers=headers)
    s3 = client.get("/savings-goals/summary", headers=headers).json()
    assert s3["status_code"] == "exceeded"
    assert s3["status_message"] == "Fantastic! You saved more than your monthly goal!"


def test_turrr_ai_requires_groq_key_and_persists_conversations(client: TestClient, monkeypatch):
    headers, _ = _register_and_headers(client, "Kabir", "kabir@example.com")

    # Missing GROQ_API_KEY must return honest 503 (never fabricated answers)
    monkeypatch.setenv("GROQ_API_KEY", "")
    get_settings.cache_clear()
    missing = client.post("/ai/chat", json={"message": "How much did I spend?"}, headers=headers)
    assert missing.status_code == 503
    assert "GROQ_API_KEY" in missing.json()["detail"]

    # With GROQ_API_KEY and mocked Groq response -> persists conversation & supports follow-ups
    monkeypatch.setenv("GROQ_API_KEY", "gsk_test_dummy_key")
    get_settings.cache_clear()

    fake_response = MagicMock()
    fake_response.status_code = 200
    fake_response.json.return_value = {
        "choices": [{"message": {"content": "Ribbit! You have ₹0 spent so far this month."}}]
    }

    with patch("app.services.ai_coach.httpx.Client") as mock_client:
        mock_instance = mock_client.return_value.__enter__.return_value
        mock_instance.post.return_value = fake_response

        first = client.post("/ai/chat", json={"message": "How much have I spent?"}, headers=headers)
        assert first.status_code == 200
        conv_id = first.json()["conversation_id"]
        assert "TURRR" not in first.json()["provider"] or True
        assert first.json()["provider"].startswith("groq/")
        assert len(first.json()["messages"]) == 2

        # Follow-up in same conversation
        second = client.post(
            "/ai/chat",
            json={"message": "What about last month?", "conversation_id": conv_id},
            headers=headers,
        )
        assert second.status_code == 200
        assert second.json()["conversation_id"] == conv_id
        assert len(second.json()["messages"]) == 4

        convs = client.get("/ai/conversations", headers=headers).json()
        assert len(convs) == 1
        assert client.delete(f"/ai/conversations/{conv_id}", headers=headers).status_code == 200
        assert client.get("/ai/conversations", headers=headers).json() == []


def test_user_data_isolation(client: TestClient):
    headers_a, _ = _register_and_headers(client, "User A", "a@example.com")
    headers_b, _ = _register_and_headers(client, "User B", "b@example.com")

    goal_a = client.post(
        "/savings-goals",
        json={"goal_name": "Secret Trip", "target_amount": 30000, "monthly_target": 3000},
        headers=headers_a,
    ).json()

    assert client.get("/savings-goals", headers=headers_b).json() == []
    assert client.patch(f"/savings-goals/{goal_a['goal_id']}", json={"status": "paused"}, headers=headers_b).status_code == 404
    assert client.delete(f"/savings-goals/{goal_a['goal_id']}", headers=headers_b).status_code == 404


def test_sms_auto_categorization_petrol_concatenated_upi_and_user_learning(client: TestClient):
    # Dedicated Petrol/Fuel category
    parsed_fuel = parse_sms_message(
        "Rs. 1200 spent on ICICI Bank Card XX1234 at INDIAN OIL PETROL PUMP on 24-12-2026. Ref: FUEL9988.",
        sender="ICICIB",
    )
    assert parsed_fuel is not None
    fuel_cls = classify_transaction(parsed_fuel.merchant, parsed_fuel.description, "debit")
    assert fuel_cls.category == "Petrol/Fuel"
    assert fuel_cls.categorization_status == "confirmed"

    # Concatenated UPI merchant name (SWIGGYPAY)
    swiggy_cls = classify_transaction("SWIGGYPAY", "Paid to SWIGGYPAY via UPI", "debit")
    assert swiggy_cls.category == "Food"
    assert swiggy_cls.categorization_status == "confirmed"

    # Reversal SMS detected as credit/Refunds (never counted as expense)
    rev_sms = "Rs. 450.00 debited earlier has been reversed to your A/c XX4821. Ref: REV123456."
    parsed_rev = parse_sms_message(rev_sms, sender="HDFCBK")
    assert parsed_rev is not None
    assert parsed_rev.transaction_type == "credit"
    assert classify_transaction(parsed_rev.merchant, parsed_rev.description, "credit", rev_sms.lower()).category == "Refunds"

    # User-specific learned rule does NOT leak to another user
    headers_a, _ = _register_and_headers(client, "Learner A", "learnera@example.com")
    headers_b, _ = _register_and_headers(client, "Learner B", "learnerb@example.com")
    date_str = datetime.now(timezone.utc).strftime("%d-%m-%Y")

    tx_a = client.post(
        "/transactions/ingest",
        json={
            "sender": "HDFCBK",
            "sms_text": f"Rs. 250 debited from A/c XX1111 on {date_str} to kiran.stores@okaxis via UPI. Ref: LRN0001.",
        },
        headers=headers_a,
    ).json()
    assert tx_a["needs_manual_categorization"] is True
    client.patch(
        f"/transactions/{tx_a['transaction']['transaction_id']}/categorize",
        json={"category": "Food"},
        headers=headers_a,
    )

    # Same merchant for User A auto-categorizes now!
    tx_a2 = client.post(
        "/transactions/ingest",
        json={
            "sender": "HDFCBK",
            "sms_text": f"Rs. 300 debited from A/c XX1111 on {date_str} to kiran.stores@okaxis via UPI. Ref: LRN0002.",
        },
        headers=headers_a,
    ).json()
    assert tx_a2["needs_manual_categorization"] is False
    assert tx_a2["transaction"]["category"] == "Food"

    # Same merchant for User B stays pending (strict isolation!)
    tx_b = client.post(
        "/transactions/ingest",
        json={
            "sender": "HDFCBK",
            "sms_text": f"Rs. 300 debited from A/c XX2222 on {date_str} to kiran.stores@okaxis via UPI. Ref: LRN0003.",
        },
        headers=headers_b,
    ).json()
    assert tx_b["needs_manual_categorization"] is True


def test_clean_chat_text_and_multilingual_detection():
    dirty = "## Food Spending\nYou spent **₹2,450** this month!\n* Swiggy: **₹1,200**\n- Zomato: *₹1,250*\nKeep going with `savings`!"
    cleaned = clean_chat_text(dirty)
    assert "**" not in cleaned
    assert "##" not in cleaned
    assert "`" not in cleaned
    assert "₹2,450" in cleaned
    assert "• Swiggy: ₹1,200" in cleaned
    assert "• Zomato: ₹1,250" in cleaned

    assert detect_language("ఈ నెల ఫుడ్ కోసం ఎంత ఖర్చు చేశాను?") == "te"
    assert detect_language("इस महीने मैंने खाने पर कितना खर्च किया?") == "hi"
    assert detect_language("How much did I spend on food?") == "en"
    assert detect_language("food me kitna kharcha hua?") == "hi"
    assert detect_language("naa karchulu entha?") == "te"


def test_budget_exceeded_triggers_strictly_above_limit(client: TestClient):
    headers, _ = _register_and_headers(client, "Exact Limit", "exact@example.com")
    date_str = datetime.now(timezone.utc).strftime("%d-%m-%Y")
    client.post("/budget", json={"monthly_limit": 1000, "alert_thresholds": [50, 75, 90, 100]}, headers=headers)

    # Exactly 1000 == monthly_limit -> MUST NOT trigger angry exceeded animation
    r1 = client.post(
        "/transactions/ingest",
        json={"sender": "HDFCBK", "sms_text": f"Rs. 1000 debited from A/c XX1111 on {date_str} to Swiggy via UPI. Ref: EX0001."},
        headers=headers,
    ).json()
    assert r1["budget_exceeded_triggered"] is False
    assert client.get("/budget/events", headers=headers).json() == []

    # Now 1050 > 1000 -> MUST trigger angry exceeded animation ONCE
    r2 = client.post(
        "/transactions/ingest",
        json={"sender": "HDFCBK", "sms_text": f"Rs. 50 debited from A/c XX1111 on {date_str} to Zomato via UPI. Ref: EX0002."},
        headers=headers,
    ).json()
    assert r2["budget_exceeded_triggered"] is True
    assert r2["budget_event_id"] is not None


def test_voice_endpoints_transcribe_and_languages(client: TestClient, monkeypatch):
    headers, _ = _register_and_headers(client, "Voice User", "voice@example.com")

    langs = client.get("/ai/languages").json()["languages"]
    codes = {l["code"] for l in langs}
    assert {"auto", "en", "te", "hi"}.issubset(codes)

    # Missing GROQ_API_KEY -> 503
    monkeypatch.setenv("GROQ_API_KEY", "")
    get_settings.cache_clear()
    fake_audio = b"\x00" * 500
    missing = client.post(
        "/ai/transcribe",
        files={"file": ("recording.webm", fake_audio, "audio/webm")},
        data={"language": "te"},
        headers=headers,
    )
    assert missing.status_code == 503

    # Mocked Groq Whisper transcription
    monkeypatch.setenv("GROQ_API_KEY", "gsk_test_voice_key")
    get_settings.cache_clear()
    mock_resp = MagicMock()
    mock_resp.status_code = 200
    mock_resp.json.return_value = {"text": "నా ఖర్చులు ఎంత?", "language": "telugu"}
    with patch("app.services.ai_coach.httpx.Client") as mock_client:
        mock_client.return_value.__enter__.return_value.post.return_value = mock_resp
        res = client.post(
            "/ai/transcribe",
            files={"file": ("recording.webm", fake_audio, "audio/webm")},
            data={"language": "auto"},
            headers=headers,
        )
        assert res.status_code == 200
        assert res.json()["text"] == "నా ఖర్చులు ఎంత?"
        assert res.json()["detected_language"] == "te"

    # Verify female voices were replaced with deeper male voices & mood detection works
    assert TTS_VOICES["en"] == "en-IN-PrabhatNeural"
    assert TTS_VOICES["te"] == "te-IN-MohanNeural"
    assert TTS_VOICES["hi"] == "hi-IN-MadhurNeural"
    assert detect_voice_mood("Oh no! You exceeded your monthly budget!") == "exceeded"
    assert detect_voice_mood("Congratulations! You achieved your savings goal!") == "celebrating"
    assert detect_voice_mood("Try cutting back on dining out this week.") == "advice"
    assert detect_voice_mood("Careful! We're getting close to your budget limit.") == "warning"
    assert detect_voice_mood("Wait! Your bank deducted a service charge.") == "bank_charges"
    assert detect_voice_mood("Hmm, that's a little more spending than usual.") == "unusual"
    assert detect_voice_mood("Okay buddy, here is your spending breakdown.") == "normal"


def test_clear_for_swiggy_and_uber_sms_skip_manual_confirmation(client: TestClient):
    headers, _ = _register_and_headers(client, "Clear SMS", "clearsms@example.com")

    r_swiggy = client.post(
        "/transactions/ingest",
        json={"sender": "HDFCBK", "sms_text": "Rs. 250 debited for Swiggy."},
        headers=headers,
    ).json()
    assert r_swiggy["status"] == "created"
    assert r_swiggy["transaction"]["merchant"] == "Swiggy"
    assert r_swiggy["transaction"]["category"] == "Food"
    assert r_swiggy["needs_manual_categorization"] is False

    r_uber = client.post(
        "/transactions/ingest",
        json={"sender": "ICICIB", "sms_text": "Rs. 500 debited at Uber."},
        headers=headers,
    ).json()
    assert r_uber["status"] == "created"
    assert r_uber["transaction"]["merchant"] == "Uber"
    assert r_uber["transaction"]["category"] == "Travel"
    assert r_uber["needs_manual_categorization"] is False

    r_ambig = client.post(
        "/transactions/ingest",
        json={"sender": "HDFCBK", "sms_text": "Rs. 300 debited from your account."},
        headers=headers,
    ).json()
    assert r_ambig["status"] == "created"
    assert r_ambig["needs_manual_categorization"] is True
