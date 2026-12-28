import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Car, HelpCircle, Receipt, UtensilsCrossed, X } from "lucide-react";
import { ALL_CATEGORIES, formatINR, formatShortDate } from "../lib/format";

const OPTIONS = [
  { key: "Food", label: "Food", icon: UtensilsCrossed, color: "hover:border-emerald-400 hover:bg-emerald-50" },
  { key: "Travel", label: "Travel", icon: Car, color: "hover:border-sky-400 hover:bg-sky-50" },
  { key: "Bills", label: "Bills", icon: Receipt, color: "hover:border-amber-400 hover:bg-amber-50" },
  { key: "Others", label: "Others", icon: HelpCircle, color: "hover:border-orange-400 hover:bg-orange-50" },
];

const EXTRA_EDIT_CATEGORIES = ALL_CATEGORIES.filter(
  (c) => !["Food", "Travel", "Bills", "Others", "Others / Unknown", "Income"].includes(c)
);

/**
 * Manual Expense Identification Pop-up.
 * For unknown/pending transactions, shows EXACTLY four choices: Food, Travel, Bills, Others.
 * When Others is selected, reveals the "What did you spend on?" custom reason input.
 * When editing an already-confirmed transaction, also allows picking any extended category.
 */
export function ManualCategoryModal({
  transaction,
  onClose,
  onSubmit,
  submitting = false,
}) {
  const [selected, setSelected] = useState("");
  const [customReason, setCustomReason] = useState("");
  const [error, setError] = useState("");

  const isConfirmedEdit = transaction?.categorization_status === "confirmed";

  useEffect(() => {
    if (transaction) {
      setSelected(
        transaction.category && transaction.category !== "Others / Unknown"
          ? transaction.category
          : ""
      );
      setCustomReason(transaction.custom_reason || "");
      setError("");
    }
  }, [transaction]);

  const handleSave = async (e) => {
    e.preventDefault();
    if (!selected) {
      setError("Please select a category above.");
      return;
    }
    if (selected === "Others" && !customReason.trim()) {
      setError("Please enter what you spent on when selecting Others.");
      return;
    }
    setError("");
    await onSubmit(transaction.transaction_id, {
      category: selected,
      custom_reason: selected === "Others" ? customReason.trim() : null,
    });
  };

  return (
    <AnimatePresence>
      {transaction && (
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-labelledby="manual-cat-title"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-sm"
        >
          <motion.div
            initial={{ scale: 0.94, y: 16, opacity: 0 }}
            animate={{ scale: 1, y: 0, opacity: 1 }}
            exit={{ scale: 0.95, y: 12, opacity: 0 }}
            className="w-full max-w-md rounded-3xl border border-emerald-100 bg-white p-6 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className="inline-flex items-center rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-wide text-amber-800">
                  {isConfirmedEdit ? "Update Category" : "Needs Confirmation"}
                </span>
                <h3
                  id="manual-cat-title"
                  className="mt-2 font-display text-lg font-extrabold leading-snug text-slate-900"
                >
                  {isConfirmedEdit
                    ? "Change this transaction's category"
                    : "We couldn't identify this expense. What did you spend it on?"}
                </h3>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close modal"
                className="rounded-xl p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Transaction details summary */}
            <div className="mt-4 rounded-2xl border border-slate-200 bg-slate-50 p-4">
              <div className="flex items-center justify-between gap-3">
                <span className="truncate text-sm font-bold text-slate-900">
                  {transaction.merchant}
                </span>
                <span className="tabular-nums text-lg font-extrabold text-red-600">
                  {formatINR(transaction.amount, true)}
                </span>
              </div>
              <p className="mt-1 text-xs text-slate-500">
                {formatShortDate(transaction.date)} • {transaction.bank_name}
              </p>
              <p className="mt-1.5 text-xs text-slate-600">
                {transaction.description}
              </p>
            </div>

            <form onSubmit={handleSave} className="mt-5 space-y-4">
              {/* Required four category buttons */}
              <div className="grid grid-cols-2 gap-2.5">
                {OPTIONS.map(({ key, label, icon: Icon, color }) => {
                  const active = selected === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => {
                        setSelected(key);
                        setError("");
                      }}
                      aria-pressed={active}
                      className={`flex items-center gap-2.5 rounded-2xl border-2 px-4 py-3 text-left text-sm font-bold transition ${
                        active
                          ? "border-frog-600 bg-frog-50 text-frog-900 shadow-sm"
                          : `border-slate-200 bg-white text-slate-700 ${color}`
                      }`}
                    >
                      <Icon className={`h-4 w-4 ${active ? "text-frog-600" : "text-slate-500"}`} />
                      {label}
                    </button>
                  );
                })}
              </div>

              {/* Extended category selector only when editing an already confirmed transaction */}
              {isConfirmedEdit && (
                <div className="space-y-1">
                  <label
                    htmlFor="extended-category-select"
                    className="block text-xs font-bold text-slate-600"
                  >
                    Or choose another category
                  </label>
                  <select
                    id="extended-category-select"
                    value={EXTRA_EDIT_CATEGORIES.includes(selected) ? selected : ""}
                    onChange={(e) => {
                      if (e.target.value) {
                        setSelected(e.target.value);
                        setError("");
                      }
                    }}
                    className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-frog-600 focus:ring-2 focus:ring-frog-100"
                  >
                    <option value="">Select another category...</option>
                    {EXTRA_EDIT_CATEGORIES.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Conditional Others input */}
              {selected === "Others" && (
                <div className="space-y-1.5">
                  <label
                    htmlFor="custom-reason-input"
                    className="block text-sm font-bold text-slate-800"
                  >
                    What did you spend on?
                  </label>
                  <input
                    id="custom-reason-input"
                    type="text"
                    value={customReason}
                    onChange={(e) => {
                      setCustomReason(e.target.value);
                      setError("");
                    }}
                    placeholder="e.g., Gifts, personal shopping, college fees, medicines"
                    maxLength={160}
                    autoFocus
                    className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 outline-none transition focus:border-frog-600 focus:ring-2 focus:ring-frog-200"
                  />
                </div>
              )}

              {error && (
                <p className="rounded-xl bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
                  {error}
                </p>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-600 transition hover:bg-slate-50"
                >
                  Later
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="rounded-xl bg-frog-600 px-5 py-2 text-sm font-bold text-white shadow-md shadow-frog-600/20 transition hover:bg-frog-700 disabled:opacity-60"
                >
                  {submitting ? "Saving..." : "Confirm Expense"}
                </button>
              </div>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
