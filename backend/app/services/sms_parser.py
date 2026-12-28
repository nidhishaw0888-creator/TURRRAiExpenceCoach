import hashlib
import re
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Optional

# Bank name mappings from sender ID or SMS text
BANK_PATTERNS = [
    (r"\b(HDFC|HDFCBK)\b", "HDFC Bank"),
    (r"\b(ICICI|ICICIB)\b", "ICICI Bank"),
    (r"\b(SBI|SBIINB|SBIPSG|STATE BANK)\b", "State Bank of India"),
    (r"\b(AXIS|AXISBK)\b", "Axis Bank"),
    (r"\b(KOTAK|KOTAKB)\b", "Kotak Mahindra Bank"),
    (r"\b(PNB|PNBSMS)\b", "Punjab National Bank"),
    (r"\b(BOB|BARODA|BANK OF BARODA)\b", "Bank of Baroda"),
    (r"\b(CANARA|CANBNK)\b", "Canara Bank"),
    (r"\b(IDFC|IDFCFB)\b", "IDFC FIRST Bank"),
    (r"\b(YESBNK|YES BANK)\b", "Yes Bank"),
    (r"\b(INDUSB|INDUSIND)\b", "IndusInd Bank"),
    (r"\b(FEDERAL|FEDBNK)\b", "Federal Bank"),
    (r"\b(PAYTM|PYTM)\b", "Paytm Payments Bank"),
    (r"\b(UNION|UBOI)\b", "Union Bank of India"),
]

# Non-transaction spam/OTP/promotional filters
IGNORED_PATTERNS = [
    r"\b(otp|one time password|verification code|do not share)\b",
    r"\b(flat \d+% off|cashback offer|apply now|pre-approved loan|win rs|promo code)\b",
    r"\b(e-statement|statement is generated|bill is due on)\b",
]

AMOUNT_RE = re.compile(
    r"(?:rs\.?|inr|₹)\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)",
    re.IGNORECASE,
)

# Alternate: "debited by 250.00" or "debited with 120"
ALT_AMOUNT_RE = re.compile(
    r"\b(?:debited|credited|spent|paid|received|charged|deducted)\s+(?:by|with|for|of)?\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)\b",
    re.IGNORECASE,
)

REF_ID_PATTERNS = [
    re.compile(r"\b(?:upi\s*ref(?:\s*no\.?)?|utr|rrn|ref(?:\s*no\.?)?|refno|txn\s*id|im\s*ps\s*ref|reference(?:\s*id)?)\s*[:#-]?\s*([A-Z0-9]{6,22})\b", re.IGNORECASE),
    re.compile(r"\binfo\s*[:#-]?\s*UPI/(?:P2[MA]/)?([0-9]{9,18})\b", re.IGNORECASE),
]

ACCOUNT_RE = re.compile(
    r"\b(?:a/c|acct?|account|card)\s*(?:no\.?|ending(?:\s+with)?|xx+)?\s*[:#-]?\s*([xX*]*\d{3,20})\b",
    re.IGNORECASE,
)

DATE_PATTERNS = [
    # 23-12-2026 or 23/12/26 or 2026-12-23
    (re.compile(r"\b(\d{4})[-/](\d{1,2})[-/](\d{1,2})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?\b"), "ymd"),
    (re.compile(r"\b(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?\b"), "dmy"),
    # 23-Dec-2026 or 23 Dec 26 or 23Dec26
    (re.compile(r"\b(\d{1,2})[-\s]?(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Sept|Oct|Nov|Dec)[a-z]*[-\s]?(\d{2,4})\b", re.IGNORECASE), "dMy"),
]

MONTH_MAP = {
    "jan": 1, "feb": 2, "mar": 3, "apr": 4, "may": 5, "jun": 6,
    "jul": 7, "aug": 8, "sep": 9, "sept": 9, "oct": 10, "nov": 11, "dec": 12,
}

MERCHANT_PATTERNS = [
    # UPI info strings like "Info: UPI/P2M/634912345678/ZOMATO/Payments" or "UPI/123456789/SWIGGY"
    re.compile(r"\bUPI/(?:P2[MA]/)?[0-9]{6,18}/([A-Za-z0-9@._&' -]{2,48}?)(?=\s*(?:/|on|ref|refno|bal|avl|\.|$))", re.IGNORECASE),
    re.compile(r"\b(?:paid\s+to|sent\s+to|transfer(?:red)?\s+to|trf\s+to|debited\s+for|charged\s+for|spent\s+for|payment\s+for|to|at|towards|vpa|merchant)\s+([A-Za-z0-9@._&' -]{2,48}?)(?=\s+(?:on\s+\d|on\s+date|via|ref|refno|utr|upi|bal|avl|using|from|not|if|successful|for\s+rs|\.|\(|$)|[.,;]|$)", re.IGNORECASE),
    re.compile(r"\b(?:info|trf\s*to)\s*[:/-]?\s*(?:UPI/(?:P2[MA]/)?[0-9]+/)?([A-Za-z0-9@._&' -]{2,48}?)(?=\s*(?:/|on\s+\d|ref|refno|bal|avl|\.|$))", re.IGNORECASE),
    re.compile(r"\bfrom\s+([A-Za-z0-9@._&' -]{2,48}?)(?=\s+(?:on\s+\d|via|ref|refno|utr|upi|bal|avl|\.|$)|[.,;]|$)", re.IGNORECASE),
]

DEBIT_KEYWORDS = (
    "debited", "spent", "paid", "sent", "withdrawn", "purchase",
    "charged", "deducted", "auto-debit", "auto debit", "autopay",
    "debit of", "payment of", "transferred to", "transfer to", "trf to",
    "fee", "penalty", "charge",
)
CREDIT_KEYWORDS = (
    "credited", "received", "refund", "refunded", "reversed", "reversal",
    "deposited", "cashback credited", "salary credited", "credit of",
)


@dataclass
class ParsedTransaction:
    amount: float
    date: datetime
    merchant: str
    description: str
    bank_name: str
    account_masked: Optional[str]
    payment_method: str
    transaction_type: str  # "debit" or "credit"
    reference_id: Optional[str]
    dedupe_hash: str


def _clean_text(text: str) -> str:
    return re.sub(r"\s+", " ", text.strip())


def _mask_account(raw_account: Optional[str]) -> Optional[str]:
    if not raw_account:
        return None
    digits = re.sub(r"\D", "", raw_account)
    if not digits:
        return None
    last4 = digits[-4:] if len(digits) >= 4 else digits
    return f"XX{last4}"


def _detect_bank(text: str, sender: Optional[str]) -> str:
    combined = f"{sender or ''} {text}".upper()
    for pattern, bank_name in BANK_PATTERNS:
        if re.search(pattern, combined):
            return bank_name
    return "Unknown Bank"


def _detect_payment_method(text: str) -> str:
    lower = text.lower()
    if "upi" in lower or "@" in lower or "vpa" in lower:
        return "UPI"
    if "imps" in lower:
        return "IMPS"
    if "neft" in lower:
        return "NEFT"
    if "rtgs" in lower:
        return "RTGS"
    if "atm" in lower:
        return "ATM"
    if "credit card" in lower:
        return "Credit Card"
    if "debit card" in lower or "pos" in lower:
        return "Debit Card"
    if "netbanking" in lower or "net banking" in lower:
        return "Net Banking"
    if "auto-debit" in lower or "autopay" in lower or "nach" in lower or "ecs" in lower:
        return "Auto-Debit"
    return "Bank Transfer"


def _parse_date(text: str, fallback: Optional[datetime] = None) -> datetime:
    for regex, fmt in DATE_PATTERNS:
        match = regex.search(text)
        if not match:
            continue
        try:
            if fmt == "ymd":
                year, month, day = int(match.group(1)), int(match.group(2)), int(match.group(3))
                hour = int(match.group(4) or 12)
                minute = int(match.group(5) or 0)
                second = int(match.group(6) or 0)
            elif fmt == "dmy":
                day, month, year = int(match.group(1)), int(match.group(2)), int(match.group(3))
                if year < 100:
                    year += 2000
                hour = int(match.group(4) or 12)
                minute = int(match.group(5) or 0)
                second = int(match.group(6) or 0)
            else:
                day = int(match.group(1))
                month = MONTH_MAP[match.group(2).lower()[:3]]
                year = int(match.group(3))
                if year < 100:
                    year += 2000
                hour, minute, second = 12, 0, 0
            return datetime(year, month, day, hour, minute, second, tzinfo=timezone.utc)
        except (ValueError, KeyError):
            continue
    return fallback if fallback is not None else datetime.now(timezone.utc)


def _detect_type(text: str) -> Optional[str]:
    lower = text.lower()
    # Explicit refund/reversal credits (e.g., "debited earlier has been reversed/refunded")
    if (
        re.search(r"\b(refund(?:ed)?|reversal|reversed|cashback\s+credited)\b", lower)
        and "reversal failed" not in lower
        and "refund failed" not in lower
    ):
        return "credit"

    debit_pos = min((lower.find(k) for k in DEBIT_KEYWORDS if k in lower), default=10**9)
    credit_pos = min((lower.find(k) for k in CREDIT_KEYWORDS if k in lower), default=10**9)

    if debit_pos == 10**9 and credit_pos == 10**9:
        return None
    if "debited" in lower and "credited" in lower:
        return "debit" if debit_pos < credit_pos else "credit"
    if credit_pos < debit_pos:
        return "credit"
    return "debit"


def _extract_reference(text: str) -> Optional[str]:
    for regex in REF_ID_PATTERNS:
        match = regex.search(text)
        if match:
            candidate = match.group(1).upper().strip()
            # Filter out accidental words like "NUMBER"
            if any(ch.isdigit() for ch in candidate) and len(candidate) >= 6:
                return candidate
    return None


def _extract_merchant(text: str, tx_type: str) -> str:
    lower = text.lower()
    # Handle bank charges concisely before generic merchant regex
    charge_labels = [
        ("minimum balance", "Minimum Balance Penalty"),
        ("min bal", "Minimum Balance Penalty"),
        ("non-maintenance", "Minimum Balance Penalty"),
        ("amb charge", "Minimum Balance Penalty"),
        ("atm withdrawal fee", "ATM Withdrawal Charges"),
        ("atm charge", "ATM Withdrawal Charges"),
        ("atm txn charge", "ATM Withdrawal Charges"),
        ("annual maintenance", "Debit Card Annual Fee"),
        ("debit card annual", "Debit Card Annual Fee"),
        ("card maintenance", "Debit Card Annual Fee"),
        ("sms banking", "SMS Banking Charges"),
        ("sms alert charge", "SMS Banking Charges"),
        ("sms charge", "SMS Banking Charges"),
        ("neft charge", "NEFT Service Charges"),
        ("imps charge", "IMPS Service Charges"),
        ("service charge", "Bank Service Charges"),
        ("service fee", "Bank Service Fee"),
        ("gst on", "GST on Banking Services"),
    ]
    for phrase, label in charge_labels:
        if phrase in lower:
            return label

    for regex in MERCHANT_PATTERNS:
        match = regex.search(text)
        if match:
            candidate = match.group(1).strip(" :-./")
            # Strip trailing bank tokens like "date 24Dec26" or "Refno"
            candidate = re.sub(r"\s+(?:refno|ref|utr|on|date)\b.*$", "", candidate, flags=re.IGNORECASE).strip(" :-./")
            # Reject false positives that are just account tokens, banks, or numbers
            low_cand = candidate.lower()
            if (
                len(candidate) >= 2
                and not re.fullmatch(r"(?:a/c|acct?|account|xx*\d+|\d+|bank|inr|rs|p2m|p2a|upi)", low_cand)
                and not low_cand.startswith("your a/c")
                and not low_cand.startswith("ac ")
                and not low_cand.startswith("a/c linked")
            ):
                return candidate[:64]

    if "salary" in lower:
        return "Salary Credit"
    if "refund" in lower or "reversed" in lower:
        return "Merchant Refund"
    if "interest" in lower and tx_type == "credit":
        return "Bank Interest"
    return "Unknown Merchant"


def _build_safe_description(
    tx_type: str,
    amount: float,
    merchant: str,
    bank_name: str,
    payment_method: str,
    account_masked: Optional[str],
    raw_lower: str,
) -> str:
    """Create a privacy-safe transaction summary without storing full raw SMS PII/balances."""
    verb = "Paid to" if tx_type == "debit" else "Received from"
    parts = [f"{verb} {merchant}"]
    # Preserve concise banking context keywords useful for categorization/search
    context_tags = []
    for kw in (
        "minimum balance", "min bal", "non-maintenance", "atm", "annual maintenance",
        "debit card", "sms charge", "sms banking", "sms alert", "neft", "imps", "gst",
        "service charge", "service fee", "salary", "refund", "cashback", "reversed",
        "reversal", "interest", "upi", "penalty", "auto-debit", "subscription", "bill",
        "electricity", "broadband", "recharge", "mobile", "rent", "insurance", "emi",
        "petrol", "diesel", "fuel", "hospital", "pharmacy", "movie", "train", "flight",
        "bus", "self transfer", "own account", "internal transfer", "bank charge",
    ):
        if kw in raw_lower and kw not in merchant.lower():
            context_tags.append(kw)
    if context_tags:
        parts.append(f"({', '.join(context_tags[:4])})")
    parts.append(f"via {payment_method} • {bank_name}")
    if account_masked:
        parts.append(f"({account_masked})")
    return " ".join(parts)[:240]


def _compute_dedupe_hash(
    amount: float,
    date: datetime,
    tx_type: str,
    merchant: str,
    bank_name: str,
    reference_id: Optional[str],
) -> str:
    if reference_id:
        payload = f"ref:{reference_id.upper()}:{amount:.2f}:{tx_type}"
    else:
        day_str = date.strftime("%Y-%m-%d")
        norm_merchant = re.sub(r"[^a-z0-9]", "", merchant.lower())
        payload = f"fp:{day_str}:{amount:.2f}:{tx_type}:{norm_merchant}:{bank_name.lower()}"
    return hashlib.sha256(payload.encode("utf-8")).hexdigest()[:32]


def parse_sms_message(
    sms_text: str,
    sender: Optional[str] = None,
    received_at: Optional[datetime] = None,
) -> Optional[ParsedTransaction]:
    """
    Parse an incoming Indian bank or UPI SMS message into structured transaction data.
    Returns None if the SMS is non-transactional (OTP, promo, malformed, etc.).
    """
    if not sms_text or len(sms_text.strip()) < 8:
        return None

    cleaned = _clean_text(sms_text)
    lower = cleaned.lower()

    # Skip OTPs, promos, and statement reminders
    for pattern in IGNORED_PATTERNS:
        if re.search(pattern, lower):
            return None

    # Identify transaction direction
    tx_type = _detect_type(cleaned)
    if tx_type is None:
        return None

    # Extract amount
    amount_match = AMOUNT_RE.search(cleaned) or ALT_AMOUNT_RE.search(cleaned)
    if not amount_match:
        return None
    try:
        amount = round(float(amount_match.group(1).replace(",", "")), 2)
    except ValueError:
        return None
    if amount <= 0 or amount > 100_000_000:
        return None

    # Normalize received_at to UTC
    fallback_dt = received_at
    if fallback_dt is not None and fallback_dt.tzinfo is None:
        fallback_dt = fallback_dt.replace(tzinfo=timezone.utc)

    tx_date = _parse_date(cleaned, fallback=fallback_dt)
    bank_name = _detect_bank(cleaned, sender)
    acc_match = ACCOUNT_RE.search(cleaned)
    account_masked = _mask_account(acc_match.group(1) if acc_match else None)
    payment_method = _detect_payment_method(cleaned)
    reference_id = _extract_reference(cleaned)
    merchant = _extract_merchant(cleaned, tx_type)

    description = _build_safe_description(
        tx_type=tx_type,
        amount=amount,
        merchant=merchant,
        bank_name=bank_name,
        payment_method=payment_method,
        account_masked=account_masked,
        raw_lower=lower,
    )

    dedupe_hash = _compute_dedupe_hash(
        amount=amount,
        date=tx_date,
        tx_type=tx_type,
        merchant=merchant,
        bank_name=bank_name,
        reference_id=reference_id,
    )

    return ParsedTransaction(
        amount=amount,
        date=tx_date,
        merchant=merchant,
        description=description,
        bank_name=bank_name,
        account_masked=account_masked,
        payment_method=payment_method,
        transaction_type=tx_type,
        reference_id=reference_id,
        dedupe_hash=dedupe_hash,
    )
