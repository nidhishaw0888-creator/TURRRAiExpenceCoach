import { useEffect, useState } from "react";
import { PiggyBank, Save } from "lucide-react";
import { formatINR } from "../lib/format";

export function BudgetSettings({ summary, onSaveBudget }) {
  const [limit, setLimit] = useState(
    summary?.monthly_limit > 0 ? String(summary.monthly_limit) : ""
  );
  const [thresholds, setThresholds] = useState(
    (summary?.alert_thresholds || [50, 75, 90, 100]).join(", ")
  );
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState(null);

  useEffect(() => {
    if (summary) {
      setLimit(summary.monthly_limit > 0 ? String(summary.monthly_limit) : "");
      setThresholds((summary.alert_thresholds || [50, 75, 90, 100]).join(", "));
    }
  }, [summary]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    const numericLimit = Number(limit);
    if (!Number.isFinite(numericLimit) || numericLimit <= 0) {
      setMessage({ type: "error", text: "Please enter a positive monthly budget amount." });
      return;
    }
    const parsedThresholds = thresholds
      .split(",")
      .map((s) => parseInt(s.trim(), 10))
      .filter((n) => Number.isFinite(n) && n >= 1 && n <= 200);

    setSaving(true);
    setMessage(null);
    try {
      await onSaveBudget({
        monthly_limit: numericLimit,
        alert_thresholds: parsedThresholds.length > 0 ? parsedThresholds : [50, 75, 90, 100],
      });
      setMessage({ type: "success", text: "Monthly budget updated! TURRR recalculated your status." });
    } catch (err) {
      setMessage({ type: "error", text: err.message });
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="mx-auto max-w-2xl rounded-3xl border border-emerald-200/80 bg-white p-6 shadow-card">
      <div className="flex items-center gap-3">
        <span className="rounded-2xl bg-frog-100 p-2.5 text-frog-700">
          <PiggyBank className="h-6 w-6" />
        </span>
        <div>
          <h2 className="font-display text-lg font-extrabold text-slate-900">
            Monthly Budget & Alert Thresholds
          </h2>
          <p className="text-xs text-slate-500">
            All budget math runs on the FastAPI backend as the single source of truth
          </p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="mt-6 space-y-5">
        <div>
          <label className="mb-1.5 block text-sm font-bold text-slate-800">
            Monthly Spending Limit (INR ₹)
          </label>
          <input
            type="number"
            min="100"
            step="50"
            value={limit}
            onChange={(e) => setLimit(e.target.value)}
            className="w-full rounded-2xl border border-slate-300 px-4 py-3 text-lg font-bold tabular-nums outline-none focus:border-frog-600 focus:ring-2 focus:ring-frog-100"
          />
          <p className="mt-1.5 text-xs text-slate-500">
            Current spending this month: <strong>{formatINR(summary?.expenses || 0)}</strong> (
            {Number(summary?.percent_used || 0).toFixed(1)}% used)
          </p>
        </div>

        <div>
          <label className="mb-1.5 block text-sm font-bold text-slate-800">
            Alert Thresholds (% comma-separated)
          </label>
          <input
            type="text"
            value={thresholds}
            onChange={(e) => setThresholds(e.target.value)}
            placeholder="50, 75, 90, 100"
            className="w-full rounded-2xl border border-slate-300 px-4 py-2.5 text-sm font-medium outline-none focus:border-frog-600 focus:ring-2 focus:ring-frog-100"
          />
          <p className="mt-1.5 text-xs text-slate-500">
            Default stages: 50% Reminder • 75% Warning • 90% Critical • 100% Budget Exceeded (triggers Angry Frog & Glass Crack!).
          </p>
        </div>

        {message && (
          <p
            className={`rounded-xl px-4 py-2.5 text-xs font-semibold ${
              message.type === "success"
                ? "bg-emerald-50 text-emerald-800"
                : "bg-red-50 text-red-700"
            }`}
          >
            {message.text}
          </p>
        )}

        <button
          type="submit"
          disabled={saving}
          className="inline-flex items-center gap-2 rounded-2xl bg-frog-600 px-6 py-3 text-sm font-bold text-white shadow-md shadow-frog-600/20 transition hover:bg-frog-700 disabled:opacity-60"
        >
          <Save className="h-4 w-4" />
          {saving ? "Saving..." : "Save Budget Settings"}
        </button>
      </form>
    </section>
  );
}
