export function formatINR(value, showDecimals = false) {
  const num = Number(value || 0);
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: showDecimals ? 2 : 0,
    maximumFractionDigits: showDecimals ? 2 : 2,
  }).format(num);
}

export function formatShortDate(dateValue) {
  if (!dateValue) return "—";
  const d = new Date(dateValue);
  if (Number.isNaN(d.getTime())) return String(dateValue);
  return d.toLocaleDateString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

export function formatTimestamp(dateValue) {
  if (!dateValue) return "Never synced";
  const d = new Date(dateValue);
  if (Number.isNaN(d.getTime())) return "Never synced";
  return d.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/**
 * Strip raw Markdown asterisks, headings, and backticks from chatbot messages
 * so replies always render like natural, clean human conversation.
 */
export function cleanChatText(text) {
  if (!text) return "";
  let out = String(text).replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  out = out.replace(/```[a-zA-Z0-9_-]*\n?/g, "").replace(/`/g, "");
  for (let i = 0; i < 2; i += 1) {
    out = out.replace(/\*\*\*([^*\n]+?)\*\*\*/g, "$1");
    out = out.replace(/\*\*([^*\n]+?)\*\*/g, "$1");
    out = out.replace(/__([^_\n]+?)__/g, "$1");
    out = out.replace(/(?<!\w)\*([^*\n]+?)\*(?!\w)/g, "$1");
  }
  const lines = out.split("\n").reduce((acc, rawLine) => {
    let line = rawLine.trimEnd();
    line = line.replace(/^\s*#{1,6}\s+/, "");
    line = line.replace(/^\s*[*-]\s+/, "• ");
    if (/^\s*[-*_]{3,}\s*$/.test(line)) return acc;
    line = line.replace(/\*{2,}/g, "");
    line = line.replace(/(?<!\d)\s*\*\s*(?!\d)/g, " ");
    line = line.startsWith("• ")
      ? "• " + line.slice(2).replace(/[ \t]{2,}/g, " ").trim()
      : line.replace(/[ \t]{2,}/g, " ").trim();
    acc.push(line);
    return acc;
  }, []);
  return lines.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

export const CATEGORY_COLORS = {
  Food: "#22C55E",
  Travel: "#0EA5E9",
  "Petrol/Fuel": "#0D9488",
  Bills: "#F59E0B",
  Shopping: "#8B5CF6",
  Entertainment: "#EC4899",
  Healthcare: "#14B8A6",
  Education: "#6366F1",
  "Bank Charges": "#DC2626",
  Income: "#10B981",
  Transfers: "#64748B",
  Refunds: "#06B6D4",
  Others: "#F97316",
  "Others / Unknown": "#94A3B8",
};

export const CATEGORY_BADGE_STYLES = {
  Food: "bg-emerald-50 text-emerald-700 border-emerald-200",
  Travel: "bg-sky-50 text-sky-700 border-sky-200",
  "Petrol/Fuel": "bg-teal-50 text-teal-800 border-teal-200",
  Bills: "bg-amber-50 text-amber-700 border-amber-200",
  Shopping: "bg-violet-50 text-violet-700 border-violet-200",
  Entertainment: "bg-pink-50 text-pink-700 border-pink-200",
  Healthcare: "bg-cyan-50 text-cyan-800 border-cyan-200",
  Education: "bg-indigo-50 text-indigo-700 border-indigo-200",
  "Bank Charges": "bg-red-50 text-red-700 border-red-200",
  Income: "bg-green-50 text-green-700 border-green-200",
  Transfers: "bg-slate-100 text-slate-700 border-slate-200",
  Refunds: "bg-cyan-50 text-cyan-700 border-cyan-200",
  Others: "bg-orange-50 text-orange-700 border-orange-200",
  "Others / Unknown": "bg-amber-50 text-amber-800 border-amber-300",
};

export const ALL_CATEGORIES = [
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
];

export const EMPTY_TRANSACTIONS_MESSAGE =
  "No transactions yet. Your financial insights will appear here once transactions are connected.";
