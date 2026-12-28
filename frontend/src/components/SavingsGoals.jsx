import { useState } from "react";
import {
  CheckCircle2,
  PauseCircle,
  PlayCircle,
  Plus,
  Target,
  Trash2,
} from "lucide-react";
import { formatINR, formatShortDate } from "../lib/format";

export function SavingsGoals({
  summary,
  compact = false,
  onCreate,
  onUpdate,
  onDelete,
  onOpenFull,
}) {
  const [showForm, setShowForm] = useState(false);
  const [goalName, setGoalName] = useState("");
  const [targetAmount, setTargetAmount] = useState("");
  const [monthlyTarget, setMonthlyTarget] = useState("");
  const [initialSaved, setInitialSaved] = useState("");
  const [targetDate, setTargetDate] = useState("");
  const [contribGoalId, setContribGoalId] = useState(null);
  const [contribAmount, setContribAmount] = useState("");
  const [contribNote, setContribNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const goals = summary?.goals || [];
  const totalMonthlyTarget = Number(summary?.total_monthly_target || 0);
  const estimated = Number(summary?.estimated_monthly_savings || 0);
  const confirmedThisMonth = Number(summary?.confirmed_saved_this_month || 0);
  const remaining = Number(summary?.remaining_to_save || 0);
  const pct = Math.min(100, Math.max(0, Number(summary?.percent_completed || 0)));
  const statusCode = summary?.status_code || "no_goal";
  const statusMessage =
    summary?.status_message || "No active monthly savings goal yet.";

  const statusTone =
    statusCode === "achieved" || statusCode === "exceeded"
      ? "bg-emerald-50 border-emerald-200 text-emerald-800"
      : statusCode === "falling_behind"
      ? "bg-amber-50 border-amber-200 text-amber-900"
      : "bg-slate-50 border-slate-200 text-slate-600";

  const handleCreate = async (e) => {
    e.preventDefault();
    if (!goalName.trim() || Number(targetAmount) <= 0 || Number(monthlyTarget) <= 0) {
      setError("Please fill in goal name, target amount, and monthly target.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await onCreate({
        goal_name: goalName.trim(),
        target_amount: Number(targetAmount),
        monthly_target: Number(monthlyTarget),
        amount_saved: Number(initialSaved || 0),
        target_date: targetDate || null,
      });
      setGoalName("");
      setTargetAmount("");
      setMonthlyTarget("");
      setInitialSaved("");
      setTargetDate("");
      setShowForm(false);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const handleAddContribution = async (goalId) => {
    const amt = Number(contribAmount);
    if (!Number.isFinite(amt) || amt <= 0) return;
    setBusy(true);
    try {
      await onUpdate(goalId, {
        add_contribution: amt,
        contribution_note: contribNote.trim() || "Confirmed savings contribution",
      });
      setContribGoalId(null);
      setContribAmount("");
      setContribNote("");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section
      data-testid="savings-goals-section"
      className="rounded-3xl border border-emerald-200/80 bg-white p-5 shadow-card sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="rounded-2xl bg-emerald-100 p-2.5 text-emerald-700">
            <Target className="h-5 w-5" />
          </span>
          <div>
            <h3 className="font-display text-base font-extrabold text-slate-900">
              My Savings Goals
            </h3>
            <p className="text-xs text-slate-500">
              Estimated cashflow savings are shown separately from confirmed saved contributions
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {compact && onOpenFull && (
            <button
              type="button"
              onClick={onOpenFull}
              className="rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-800 hover:bg-emerald-100"
            >
              Manage Goals
            </button>
          )}
          {!compact && (
            <button
              type="button"
              onClick={() => setShowForm((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-frog-600 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-frog-700"
            >
              <Plus className="h-4 w-4" />
              New Savings Goal
            </button>
          )}
        </div>
      </div>

      {/* Monthly overview metrics */}
      <div className="mt-4 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-2xl bg-slate-50 p-3.5">
          <p className="text-[11px] font-bold uppercase text-slate-500">Monthly Target</p>
          <p className="tabular-nums mt-1 text-lg font-extrabold text-slate-900">
            {formatINR(totalMonthlyTarget)}
          </p>
        </div>
        <div className="rounded-2xl bg-emerald-50/70 p-3.5">
          <p className="text-[11px] font-bold uppercase text-emerald-700">Confirmed Saved (Month)</p>
          <p className="tabular-nums mt-1 text-lg font-extrabold text-emerald-700">
            {formatINR(confirmedThisMonth)}
          </p>
        </div>
        <div className="rounded-2xl bg-sky-50/70 p-3.5">
          <p className="text-[11px] font-bold uppercase text-sky-700">
            Estimated Savings*
          </p>
          <p className="tabular-nums mt-1 text-lg font-extrabold text-sky-800">
            {formatINR(estimated)}
          </p>
        </div>
        <div className="rounded-2xl bg-amber-50/70 p-3.5">
          <p className="text-[11px] font-bold uppercase text-amber-700">Remaining to Save</p>
          <p className="tabular-nums mt-1 text-lg font-extrabold text-amber-800">
            {formatINR(remaining)}
          </p>
        </div>
      </div>

      <p className="mt-2 text-[11px] text-slate-400">
        *Estimated savings = Eligible income − Eligible expenses (internal transfers excluded; refunds netted). Record explicit contributions below to confirm actual money saved.
      </p>

      {/* Progress bar & TURRR status */}
      <div className="mt-4 space-y-2">
        <div className="flex items-center justify-between text-xs font-bold text-slate-700">
          <span>Monthly Savings Progress</span>
          <span className="tabular-nums">{Number(summary?.percent_completed || 0).toFixed(1)}%</span>
        </div>
        <div className="h-3.5 w-full overflow-hidden rounded-full bg-slate-200/80">
          <div
            data-testid="savings-progress-bar"
            className={`h-full rounded-full transition-all duration-700 ${
              statusCode === "achieved" || statusCode === "exceeded"
                ? "bg-gradient-to-r from-emerald-500 to-green-600"
                : "bg-gradient-to-r from-sky-400 to-emerald-500"
            }`}
            style={{ width: `${pct}%` }}
          />
        </div>
        <p className={`rounded-xl border px-3.5 py-2 text-xs font-semibold ${statusTone}`}>
          {statusMessage}
        </p>
      </div>

      {/* Create Goal Form */}
      {!compact && showForm && (
        <form
          onSubmit={handleCreate}
          className="mt-5 grid grid-cols-1 gap-3 rounded-2xl border border-emerald-200 bg-emerald-50/50 p-4 sm:grid-cols-2"
        >
          <div>
            <label className="mb-1 block text-xs font-bold text-slate-700">Goal Name</label>
            <input
              type="text"
              required
              value={goalName}
              onChange={(e) => setGoalName(e.target.value)}
              placeholder="e.g., Emergency Fund"
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-frog-600"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold text-slate-700">Target Amount (₹)</label>
            <input
              type="number"
              required
              min="1"
              value={targetAmount}
              onChange={(e) => setTargetAmount(e.target.value)}
              placeholder="50000"
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-frog-600"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold text-slate-700">Monthly Savings Target (₹)</label>
            <input
              type="number"
              required
              min="1"
              value={monthlyTarget}
              onChange={(e) => setMonthlyTarget(e.target.value)}
              placeholder="5000"
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-frog-600"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold text-slate-700">Already Confirmed Saved (₹)</label>
            <input
              type="number"
              min="0"
              value={initialSaved}
              onChange={(e) => setInitialSaved(e.target.value)}
              placeholder="0"
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-frog-600"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-bold text-slate-700">Target Date (optional)</label>
            <input
              type="date"
              value={targetDate}
              onChange={(e) => setTargetDate(e.target.value)}
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-frog-600"
            />
          </div>
          <div className="flex items-end justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="rounded-xl border border-slate-200 bg-white px-4 py-2 text-xs font-semibold text-slate-600"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="rounded-xl bg-frog-600 px-5 py-2 text-xs font-bold text-white hover:bg-frog-700 disabled:opacity-60"
            >
              {busy ? "Saving..." : "Create Goal"}
            </button>
          </div>
          {error && (
            <p className="sm:col-span-2 text-xs font-semibold text-red-700">{error}</p>
          )}
        </form>
      )}

      {/* Goals list */}
      {goals.length === 0 ? (
        <p className="mt-4 rounded-2xl bg-slate-50 px-4 py-5 text-center text-xs text-slate-500">
          No savings goals created yet. Click &ldquo;New Savings Goal&rdquo; to set your first monthly target.
        </p>
      ) : (
        <div className="mt-4 grid grid-cols-1 gap-3 md:grid-cols-2">
          {(compact ? goals.slice(0, 2) : goals).map((g) => (
            <div
              key={g.goal_id}
              className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4"
            >
              <div className="flex items-start justify-between gap-2">
                <div>
                  <h4 className="text-sm font-extrabold text-slate-900">{g.goal_name}</h4>
                  <p className="text-xs text-slate-500">
                    Monthly: {formatINR(g.monthly_target)} • Goal: {formatINR(g.target_amount)}
                  </p>
                </div>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[10px] font-bold uppercase ${
                    g.status === "completed"
                      ? "bg-emerald-100 text-emerald-800"
                      : g.status === "paused"
                      ? "bg-slate-200 text-slate-700"
                      : "bg-sky-100 text-sky-800"
                  }`}
                >
                  {g.status}
                </span>
              </div>

              <div className="mt-3">
                <div className="flex justify-between text-xs font-semibold text-slate-700">
                  <span>Confirmed saved: {formatINR(g.amount_saved)}</span>
                  <span className="tabular-nums">{g.progress_percent}%</span>
                </div>
                <div className="mt-1 h-2.5 overflow-hidden rounded-full bg-slate-200">
                  <div
                    className="h-full rounded-full bg-frog-500 transition-all"
                    style={{ width: `${Math.min(100, g.progress_percent)}%` }}
                  />
                </div>
                <p className="mt-1.5 text-[11px] text-slate-500">
                  Remaining: {formatINR(g.remaining_amount)}
                  {g.estimated_completion_date
                    ? ` • Est. completion: ${formatShortDate(g.estimated_completion_date)}`
                    : ""}
                </p>
              </div>

              {!compact && (
                <div className="mt-3 space-y-2">
                  {contribGoalId === g.goal_id ? (
                    <div className="flex flex-wrap gap-2">
                      <input
                        type="number"
                        min="1"
                        placeholder="Amount ₹"
                        value={contribAmount}
                        onChange={(e) => setContribAmount(e.target.value)}
                        className="w-28 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-frog-600"
                      />
                      <input
                        type="text"
                        placeholder="Note (optional)"
                        value={contribNote}
                        onChange={(e) => setContribNote(e.target.value)}
                        className="flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs outline-none focus:border-frog-600"
                      />
                      <button
                        type="button"
                        onClick={() => handleAddContribution(g.goal_id)}
                        disabled={busy}
                        className="rounded-lg bg-frog-600 px-3 py-1.5 text-xs font-bold text-white"
                      >
                        Record
                      </button>
                      <button
                        type="button"
                        onClick={() => setContribGoalId(null)}
                        className="rounded-lg bg-slate-200 px-2.5 py-1.5 text-xs font-semibold text-slate-700"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {g.status === "active" && (
                        <button
                          type="button"
                          onClick={() => setContribGoalId(g.goal_id)}
                          className="rounded-lg bg-emerald-100 px-2.5 py-1 text-xs font-bold text-emerald-800 hover:bg-emerald-200"
                        >
                          + Record Saved Amount
                        </button>
                      )}
                      {g.status === "active" && (
                        <button
                          type="button"
                          onClick={() => onUpdate(g.goal_id, { status: "paused" })}
                          title="Pause goal"
                          className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-200"
                        >
                          <PauseCircle className="h-4 w-4" />
                        </button>
                      )}
                      {g.status === "paused" && (
                        <button
                          type="button"
                          onClick={() => onUpdate(g.goal_id, { status: "active" })}
                          title="Resume goal"
                          className="rounded-lg p-1.5 text-emerald-600 hover:bg-emerald-50"
                        >
                          <PlayCircle className="h-4 w-4" />
                        </button>
                      )}
                      {g.status !== "completed" && (
                        <button
                          type="button"
                          onClick={() => onUpdate(g.goal_id, { status: "completed" })}
                          title="Mark completed"
                          className="rounded-lg p-1.5 text-emerald-600 hover:bg-emerald-50"
                        >
                          <CheckCircle2 className="h-4 w-4" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onDelete(g.goal_id)}
                        title="Delete goal"
                        className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
