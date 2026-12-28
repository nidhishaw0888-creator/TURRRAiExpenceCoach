import json
import logging
import re
from dataclasses import dataclass
from typing import Dict, List, Optional, Tuple

import httpx
from pymongo.database import Database

from ..config import get_settings

logger = logging.getLogger(__name__)


@dataclass
class ClassificationResult:
    category: str
    confidence_score: float
    categorization_status: str  # "confirmed" or "pending"
    bank_charge_type: Optional[str] = None
    custom_reason: Optional[str] = None


# Supported 13 categories (plus legacy "Others / Unknown" for pending review)
ALLOWED_EXPENSE_CLASSIFICATIONS = {
    "Food",
    "Travel",
    "Petrol/Fuel",
    "Bills",
    "Shopping",
    "Entertainment",
    "Healthcare",
    "Education",
    "Bank Charges",
    "Transfers",
    "Others",
}

# Bank charge detection rules (checked FIRST for debits so charges are never mixed with shopping)
BANK_CHARGE_RULES: List[Tuple[str, str, float]] = [
    (r"\b(min(?:imum)?\s*bal(?:ance)?|non[-\s]?maintenance|amb\s*charges?|mab\s*penalt(?:y|ies)|low\s*balance\s*penalt(?:y|ies)|qab\s*charges?)\b", "Minimum Balance Penalty", 0.98),
    (r"\b(atm\s*(?:withdrawal\s*)?(?:charges?|fees?|penalt(?:y|ies)|txn\s*charges?)|cash\s*withdrawal\s*fees?)\b", "ATM Withdrawal Charges", 0.97),
    (r"\b(annual\s*maintenance|debit\s*card\s*annual|card\s*annual\s*fees?|amc\s*(?:charges?|fees?)|card\s*maintenance|card\s*replacement\s*(?:charges?|fees?))\b", "Debit Card Annual Fee", 0.97),
    (r"\b(sms\s*(?:banking|alert)?\s*(?:charges?|fees?)|sms\s*charges?|alert\s*charges?)\b", "SMS Banking Charges", 0.98),
    (r"\b(neft\s*(?:charges?|fees?)|imps\s*(?:charges?|fees?)|rtgs\s*(?:charges?|fees?))\b", "NEFT / IMPS Service Charges", 0.97),
    (r"\b(gst\s*(?:on\s*bank|on\s*service|on\s*sms|on\s*card|on\s*charge|on\s*fee|@\s*18%)|banking\s*gst|\+\s*gst)\b", "GST on Banking Services", 0.96),
    (r"\b(bank\s*service\s*(?:charges?|fees?)|service\s*(?:charges?|fees?)|folio\s*charges?|cheque\s*(?:bounce|return)|nach\s*return|ecs\s*return|locker\s*rent|statement\s*charges?|convenience\s*fees?|markup\s*fees?|forex\s*fees?|overlimit\s*(?:charges?|fees?)|finance\s*charges?|penal\s*charges?)\b", "Bank Service Fees", 0.94),
    (r"\b(penalt(?:y|ies)|late\s*fees?|processing\s*fees?|bank\s*charges?|maintenance\s*charges?|bank\s*deduction)\b", "Other Bank Deduction", 0.90),
]

# Keywords with confidence scores — checked BEFORE uncertain fallback.
# Keywords longer than 4 chars also match inside concatenated UPI handles (e.g. SWIGGYPAY, INDIANOIL123).
CATEGORY_KEYWORDS: Dict[str, List[Tuple[str, float]]] = {
    "Transfers": [
        ("self transfer", 0.96), ("own account", 0.96), ("internal transfer", 0.96),
        ("fund transfer to self", 0.96), ("transfer to self", 0.95),
        ("savings account transfer", 0.92), ("wallet load", 0.92),
        ("add money to wallet", 0.92), ("fd booking", 0.93), ("fixed deposit", 0.92),
        ("rd installment", 0.92), ("recurring deposit", 0.92),
        ("mutual fund", 0.90), ("zerodha", 0.92), ("groww", 0.90), ("upstox", 0.92),
    ],
    "Petrol/Fuel": [
        ("indian oil", 0.97), ("indianoil", 0.97), ("iocl", 0.96),
        ("hpcl", 0.96), ("hp petrol", 0.96), ("hindustan petroleum", 0.96),
        ("bpcl", 0.96), ("bharat petroleum", 0.96), ("shell petrol", 0.96),
        ("shell fuel", 0.95), ("shell", 0.88), ("nayara", 0.95), ("essar", 0.94),
        ("jio-bp", 0.96), ("jiobp", 0.96), ("reliance petroleum", 0.96),
        ("petrol pump", 0.97), ("petrol bunk", 0.97), ("filling station", 0.96),
        ("fuel station", 0.96), ("service station", 0.84), ("petrol", 0.96),
        ("diesel", 0.95), ("fuel", 0.93), ("cng", 0.92), ("ev charging", 0.94),
        ("ather grid", 0.94),
    ],
    "Food": [
        ("swiggy", 0.97), ("zomato", 0.97), ("dominos", 0.95), ("domino's", 0.95),
        ("mcdonald", 0.95), ("kfc", 0.95), ("pizza hut", 0.95), ("starbucks", 0.95),
        ("burger king", 0.95), ("subway", 0.93), ("cafe", 0.87), ("coffee", 0.86),
        ("restaurant", 0.92), ("bakery", 0.89), ("dhaba", 0.91), ("tiffin", 0.91),
        ("canteen", 0.89), ("mess fee", 0.88), ("blinkit", 0.91), ("zepto", 0.91),
        ("instamart", 0.93), ("bigbasket", 0.92), ("dmart", 0.87), ("grocery", 0.91),
        ("groceries", 0.91), ("supermarket", 0.86), ("kirana", 0.86),
        ("biryani", 0.93), ("haldiram", 0.91), ("eatclub", 0.92), ("faasos", 0.93),
        ("behrouz", 0.93), ("box8", 0.92), ("chai", 0.85), ("tea stall", 0.90),
        ("tea", 0.80), ("food", 0.86), ("dining", 0.88), ("pizza", 0.90),
        ("burger", 0.90), ("meals", 0.85), ("sweet shop", 0.87), ("juice", 0.83),
    ],
    "Travel": [
        ("uber", 0.96), ("ola", 0.95), ("olacabs", 0.96), ("rapido", 0.96),
        ("irctc", 0.97), ("indian railways", 0.97), ("railway", 0.94), ("train", 0.91),
        ("redbus", 0.96), ("abhibus", 0.96), ("tsrtc", 0.96), ("apsrtc", 0.96),
        ("ksrtc", 0.96), ("bus ticket", 0.95), ("bus", 0.84), ("indigo", 0.95),
        ("air india", 0.95), ("vistara", 0.95), ("spicejet", 0.95), ("akasa", 0.94),
        ("flight", 0.92), ("airlines", 0.93), ("makemytrip", 0.96), ("goibibo", 0.95),
        ("cleartrip", 0.95), ("ixigo", 0.94), ("yatra", 0.93), ("metro", 0.91),
        ("fastag", 0.95), ("toll", 0.92), ("cab", 0.89), ("taxi", 0.90),
        ("parking", 0.89), ("oyo", 0.90), ("airbnb", 0.93), ("booking.com", 0.93),
        ("travel", 0.88), ("auto fare", 0.90), ("rickshaw", 0.89), ("namma yatri", 0.95),
    ],
    "Bills": [
        ("electricity", 0.97), ("electric bill", 0.97), ("power bill", 0.96),
        ("bescom", 0.97), ("mseb", 0.97), ("mahavitaran", 0.97), ("tsspdcl", 0.97),
        ("tsnpdcl", 0.97), ("apcpdcl", 0.97), ("apspdcl", 0.97), ("tata power", 0.97),
        ("adani electricity", 0.97), ("cesc", 0.96), ("water bill", 0.96),
        ("gas bill", 0.96), ("indane", 0.93), ("bharat gas", 0.93), ("hp gas", 0.93),
        ("lpg", 0.91), ("airtel", 0.94), ("jio", 0.93), ("jiofiber", 0.96),
        ("vodafone", 0.93), ("vi prepaid", 0.93), ("bsnl", 0.93), ("broadband", 0.95),
        ("act fibernet", 0.96), ("hathway", 0.94), ("excitel", 0.95), ("wifi", 0.89),
        ("recharge", 0.92), ("mobile recharge", 0.95), ("prepaid", 0.88),
        ("postpaid", 0.93), ("utility", 0.91), ("house rent", 0.95), ("pg rent", 0.94),
        ("rent", 0.90), ("insurance", 0.93), ("lic", 0.94), ("credit card bill", 0.96),
        ("emi", 0.91), ("loan emi", 0.95), ("maintenance bill", 0.93),
        ("dth", 0.93), ("tata play", 0.95), ("dish tv", 0.94), ("sun direct", 0.94),
        ("billdesk", 0.88), ("bbps", 0.88), ("municipal tax", 0.94),
    ],
    "Shopping": [
        ("amazon", 0.94), ("flipkart", 0.96), ("myntra", 0.96), ("ajio", 0.96),
        ("nykaa", 0.95), ("meesho", 0.95), ("croma", 0.94), ("reliance digital", 0.95),
        ("vijay sales", 0.94), ("decathlon", 0.95), ("ikea", 0.95), ("westside", 0.93),
        ("zudio", 0.94), ("h&m", 0.93), ("zara", 0.93), ("pantaloons", 0.94),
        ("max fashion", 0.94), ("reliance trends", 0.94), ("lifestyle", 0.89),
        ("shoppers stop", 0.93), ("apple store", 0.94), ("lenskart", 0.94),
        ("firstcry", 0.94), ("boat", 0.86), ("clothing", 0.88), ("apparel", 0.88),
        ("footwear", 0.89), ("electronics", 0.88), ("shopping", 0.89), ("mall", 0.83),
    ],
    "Entertainment": [
        ("netflix", 0.97), ("spotify", 0.97), ("prime video", 0.96), ("amazon prime", 0.96),
        ("hotstar", 0.96), ("disney+", 0.96), ("youtube premium", 0.96), ("sonyliv", 0.96),
        ("zee5", 0.95), ("aha video", 0.95), ("bookmyshow", 0.97), ("pvr", 0.95),
        ("inox", 0.95), ("cinepolis", 0.96), ("cinema", 0.93), ("movie", 0.90),
        ("theatre", 0.88), ("concert", 0.90), ("playstation", 0.95), ("steam", 0.93),
        ("xbox", 0.94), ("jiosaavn", 0.95), ("gaana", 0.94), ("apple music", 0.95),
    ],
    "Healthcare": [
        ("apollo", 0.95), ("pharmeasy", 0.96), ("1mg", 0.96), ("tata 1mg", 0.96),
        ("netmeds", 0.96), ("medplus", 0.96), ("hospital", 0.95), ("clinic", 0.93),
        ("pharmacy", 0.96), ("chemist", 0.93), ("diagnostic", 0.95), ("pathology", 0.94),
        ("practo", 0.95), ("cult.fit", 0.90), ("gym", 0.88), ("fitness", 0.86),
        ("dental", 0.94), ("doctor", 0.93), ("medicine", 0.93), ("medical", 0.91),
        ("health", 0.84), ("optical", 0.87),
    ],
    "Education": [
        ("udemy", 0.96), ("coursera", 0.96), ("upgrad", 0.95), ("byju", 0.95),
        ("unacademy", 0.95), ("scaler", 0.93), ("college", 0.94), ("university", 0.94),
        ("school", 0.93), ("tuition", 0.95), ("exam fee", 0.96), ("books", 0.87),
        ("bookstore", 0.92), ("stationery", 0.91), ("coaching", 0.92), ("edtech", 0.91),
        ("library", 0.89), ("hostel fee", 0.95), ("course", 0.85), ("workshop", 0.85),
    ],
}

# Personal UPI ID heuristic (e.g. ramesh.k@okaxis, 9876543210@ybl) — genuinely ambiguous
PERSONAL_VPA_RE = re.compile(r"^[a-z0-9._-]{3,}@(ok(?:axis|hdfcbank|icici|sbi)|ybl|ibl|axl|paytm|apl|upi)$", re.IGNORECASE)


def normalize_merchant_key(merchant: str) -> str:
    return re.sub(r"[^a-z0-9@]", "", (merchant or "").lower())


def _is_ambiguous_personal_vpa(merchant: str) -> bool:
    m = (merchant or "").strip().lower()
    if not m or m == "unknown merchant":
        return True
    if PERSONAL_VPA_RE.match(m):
        # Still allow clear brand VPAs like swiggy@icici or zomato@hdfcbank to be matched by keywords first
        return True
    return False


def _match_keywords(text: str, merchant_compact: str) -> Tuple[str, float]:
    best_category = "Others / Unknown"
    best_score = 0.0
    for category, kw_list in CATEGORY_KEYWORDS.items():
        for keyword, score in kw_list:
            matched = False
            if re.search(rf"\b{re.escape(keyword)}\b", text):
                matched = True
            elif len(keyword) >= 5 and " " not in keyword and keyword.isalnum():
                # Catch concatenated UPI handles like SWIGGYPAY, ZOMATOLTD, INDIANOIL123, AIRTELFIBER
                if keyword in merchant_compact:
                    matched = True
            elif " " in keyword:
                kw_compact = re.sub(r"[^a-z0-9]", "", keyword)
                if len(kw_compact) >= 7 and kw_compact in merchant_compact:
                    matched = True

            if matched and score > best_score:
                best_score = score
                best_category = category
    return best_category, best_score


def _classify_with_groq_fallback(
    merchant: str, description: str, raw_sms_lower: str
) -> Optional[ClassificationResult]:
    """
    Optional contextual classification via Groq when rule-based matching finds
    no hit on a descriptive merchant name (skips generic personal UPI IDs).
    """
    settings = get_settings()
    if not settings.GROQ_API_KEY or settings.ENVIRONMENT == "test":
        return None
    if _is_ambiguous_personal_vpa(merchant):
        return None

    prompt = (
        "Classify this Indian bank debit transaction into exactly one category from: "
        "Food, Travel, Petrol/Fuel, Bills, Shopping, Entertainment, Healthcare, Education, "
        "Bank Charges, Transfers, Unknown.\n"
        "If the merchant/description is genuinely ambiguous or a random person's name, return Unknown with low confidence.\n"
        f"Merchant: {merchant}\n"
        f"Description: {description}\n"
        f"Context hint: {raw_sms_lower[:200]}\n"
        'Respond strictly in JSON: {"category": "<category>", "confidence": 0.0-1.0}'
    )
    try:
        with httpx.Client(timeout=6.0) as client:
            resp = client.post(
                "https://api.groq.com/openai/v1/chat/completions",
                headers={
                    "Authorization": f"Bearer {settings.GROQ_API_KEY}",
                    "Content-Type": "application/json",
                },
                json={
                    "model": settings.GROQ_MODEL,
                    "messages": [{"role": "user", "content": prompt}],
                    "temperature": 0.0,
                    "max_tokens": 80,
                },
            )
            if resp.status_code >= 400:
                return None
            content = (resp.json()["choices"][0]["message"].get("content") or "").strip()
            match = re.search(r"\{.*\}", content, re.DOTALL)
            if not match:
                return None
            parsed = json.loads(match.group(0))
            cat = str(parsed.get("category", "")).strip()
            conf = float(parsed.get("confidence", 0.0))
            if cat in ALLOWED_EXPENSE_CLASSIFICATIONS and cat != "Others" and conf >= 0.78:
                return ClassificationResult(
                    category=cat,
                    confidence_score=round(min(0.95, conf), 2),
                    categorization_status="confirmed",
                )
    except Exception as exc:
        logger.debug("Optional Groq contextual categorization skipped: %s", exc)
    return None


def classify_transaction(
    merchant: str,
    description: str,
    transaction_type: str,
    raw_sms_lower: str = "",
    db: Optional[Database] = None,
    user_id: Optional[str] = None,
) -> ClassificationResult:
    """
    Confidence-based transaction classifier across all 13 supported categories:
    1. User-specific learned merchant rules (strictly isolated by user_id).
    2. Credit detection (Refunds / Transfers / Income).
    3. Bank Charges (detected BEFORE regular categories).
    4. Smart keyword + normalized brand matching (handles concatenated UPI handles).
    5. Optional Groq contextual classifier for unknown descriptive merchants.
    6. Ambiguous/unknown personal UPI payments stay 'pending' for the manual popup.
    """
    text = f"{merchant} {description} {raw_sms_lower}".lower()
    merchant_compact = re.sub(r"[^a-z0-9]", "", f"{merchant} {description}".lower())

    # 1. Check learned user-specific merchant rules first (strictly per user)
    if db is not None and user_id and merchant and merchant.lower() != "unknown merchant":
        merchant_key = normalize_merchant_key(merchant)
        if merchant_key:
            rule = db.merchant_rules.find_one(
                {"user_id": user_id, "merchant_key": merchant_key},
                {"_id": 0},
            )
            if rule:
                return ClassificationResult(
                    category=rule["category"],
                    confidence_score=0.96,
                    categorization_status="confirmed",
                    custom_reason=rule.get("custom_reason"),
                )

    # 2. Credit transactions: Refunds, Transfers, Income (never counted as expenses)
    if transaction_type == "credit":
        if any(k in text for k in ("refund", "refunded", "reversed", "reversal", "cashback", "chargeback")):
            return ClassificationResult("Refunds", 0.96, "confirmed")
        if any(k in text for k in ("self transfer", "own account", "internal transfer")):
            return ClassificationResult("Transfers", 0.93, "confirmed")
        if any(k in text for k in ("salary", "payroll", "dividend", "interest", "stipend", "freelance", "bonus", "reimbursement", "credited")):
            return ClassificationResult("Income", 0.93, "confirmed")
        return ClassificationResult("Income", 0.86, "confirmed")

    # 3. Debit: Check bank charges BEFORE regular categories
    for pattern, charge_label, confidence in BANK_CHARGE_RULES:
        if re.search(pattern, text):
            return ClassificationResult(
                category="Bank Charges",
                confidence_score=confidence,
                categorization_status="confirmed",
                bank_charge_type=charge_label,
            )

    # 4. Debit: Keyword + normalized brand matching
    best_category, best_score = _match_keywords(text, merchant_compact)
    if best_category != "Others / Unknown" and best_score >= 0.78:
        return ClassificationResult(
            category=best_category,
            confidence_score=round(best_score, 2),
            categorization_status="confirmed",
        )

    # 5. Optional Groq contextual classifier for descriptive unknown merchants
    llm_result = _classify_with_groq_fallback(merchant, description, raw_sms_lower)
    if llm_result is not None:
        return llm_result

    # 6. Truly uncertain / personal UPI / unknown -> save as pending for manual popup
    low_conf = 0.25 if ("@" in merchant or "unknown" in merchant.lower()) else 0.40
    return ClassificationResult(
        category="Others / Unknown",
        confidence_score=low_conf,
        categorization_status="pending",
    )


def save_merchant_rule(
    db: Database,
    user_id: str,
    merchant: str,
    category: str,
    custom_reason: Optional[str] = None,
) -> None:
    """Persist user's manual categorization strictly scoped to that user_id."""
    key = normalize_merchant_key(merchant)
    if not key or key in ("unknownmerchant", "merchant", "upi"):
        return
    db.merchant_rules.update_one(
        {"user_id": user_id, "merchant_key": key},
        {
            "$set": {
                "user_id": user_id,
                "merchant_key": key,
                "merchant_sample": merchant,
                "category": category,
                "custom_reason": custom_reason,
            }
        },
        upsert=True,
    )
