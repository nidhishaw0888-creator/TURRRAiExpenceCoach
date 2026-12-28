import { useMemo, useState } from "react";
import {
  AlertTriangle,
  Edit3,
  HelpCircle,
  Search,
  Trash2,
} from "lucide-react";
import {
  ALL_CATEGORIES,
  CATEGORY_BADGE_STYLES,
  EMPTY_TRANSACTIONS_MESSAGE,
  formatINR,
  formatShortDate,
} from "../lib/format";

export function TransactionList({
  transactions = [],
  compact = false,
  onEditCategory,
  onDelete,
  title = "Transaction History",
}) {
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("All");
  const [typeFilter, setTypeFilter] = useState("All");
  const [bankFilter, setBankFilter] = useState("All");
  const [statusFilter, setStatusFilter] = useState("All");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");

  const banks = useMemo(() => {
    const set = new Set(transactions.map((t) => t.bank_name).filter(Boolean));
    return ["All", ...Array.from(set).sort()];
  }, [transactions]);

  const filtered = useMemo(() => {
    return transactions.filter((t) => {
      if (categoryFilter !== "All" && t.category !== categoryFilter) return false;
      if (typeFilter !== "All" && t.transaction_type !== typeFilter) return false;
      if (bankFilter !== "All" && t.bank_name !== bankFilter) return false;
      if (statusFilter !== "All" && t.categorization_status !== statusFilter) return false;
      if (startDate && new Date(t.date) < new Date(startDate)) return false;
      if (endDate) {
        const end = new Date(endDate);
        end.setHours(23, 59, 59, 999);
        if (new Date(t.date) > end) return false;
      }
      if (search.trim()) {
        const q = search.trim().toLowerCase();
        const hay = `${t.merchant} ${t.description} ${t.custom_reason || ""} ${t.bank_name}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [transactions, search, categoryFilter, typeFilter, bankFilter, statusFilter, startDate, endDate]);

  const visibleRows = compact ? filtered.slice(0, 8) : filtered;

  return (
    <section className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-card">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-display text-base font-extrabold text-slate-900">
            {title}
          </h3>
          <p className="text-xs text-slate-500">
            Showing {visibleRows.length} of {filtered.length} transactions
          </p>
        </div>
      </div>

      {/* Filters (full view) */}
      {!compact && (
        <div className="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-6">
          <div className="relative lg:col-span-2">
            <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search merchant, description, reason..."
              className="w-full rounded-xl border border-slate-200 py-2 pl-9 pr-3 text-sm outline-none focus:border-frog-600 focus:ring-2 focus:ring-frog-100"
            />
          </div>

          <select
            aria-label="Filter by category"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-frog-600"
          >
            <option value="All">All Categories</option>
            {ALL_CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by type"
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-frog-600"
          >
            <option value="All">Debit & Credit</option>
            <option value="debit">Debit Only</option>
            <option value="credit">Credit Only</option>
          </select>

          <select
            aria-label="Filter by bank"
            value={bankFilter}
            onChange={(e) => setBankFilter(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-frog-600"
          >
            {banks.map((b) => (
              <option key={b} value={b}>
                {b === "All" ? "All Banks" : b}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-frog-600"
          >
            <option value="All">All Statuses</option>
            <option value="pending">Pending Review</option>
            <option value="confirmed">Confirmed</option>
          </select>

          <div className="flex items-center gap-2 sm:col-span-2 lg:col-span-3">
            <label className="text-xs font-semibold text-slate-500">From</label>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs outline-none focus:border-frog-600"
            />
            <label className="text-xs font-semibold text-slate-500">To</label>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs outline-none focus:border-frog-600"
            />
          </div>
        </div>
      )}

      {/* Responsive Table */}
      <div className="mt-4 overflow-x-auto">
        {visibleRows.length === 0 ? (
          <div className="rounded-2xl bg-slate-50 px-4 py-10 text-center text-sm text-slate-500">
            {transactions.length === 0
              ? EMPTY_TRANSACTIONS_MESSAGE
              : "No transactions match your current filters."}
          </div>
        ) : (
          <table className="w-full min-w-[680px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                <th className="pb-3 pr-3">Date</th>
                <th className="pb-3 pr-3">Merchant</th>
                <th className="pb-3 pr-3">Category</th>
                <th className="pb-3 pr-3">Bank / Method</th>
                <th className="pb-3 pr-3">Status</th>
                <th className="pb-3 pr-3 text-right">Amount</th>
                <th className="pb-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visibleRows.map((tx) => {
                const badgeClass =
                  CATEGORY_BADGE_STYLES[tx.category] ||
                  "bg-slate-100 text-slate-700 border-slate-200";
                const isCredit = tx.transaction_type === "credit";
                const isPending = tx.categorization_status === "pending";
                return (
                  <tr
                    key={tx.transaction_id}
                    className={`transition hover:bg-emerald-50/40 ${
                      isPending ? "bg-amber-50/40" : ""
                    }`}
                  >
                    <td className="py-3 pr-3 text-xs font-medium text-slate-600 whitespace-nowrap">
                      {formatShortDate(tx.date)}
                    </td>
                    <td className="py-3 pr-3">
                      <div className="flex items-center gap-1.5">
                        <p className="font-bold text-slate-900">{tx.merchant}</p>
                        {tx.is_unusual && (
                          <span title={tx.unusual_reason || "Unusual spend — review"}>
                            <AlertTriangle className="h-3.5 w-3.5 text-purple-600" />
                          </span>
                        )}
                      </div>
                      <p className="max-w-xs truncate text-xs text-slate-500">
                        {tx.custom_reason ? `Reason: ${tx.custom_reason}` : tx.description}
                      </p>
                    </td>
                    <td className="py-3 pr-3">
                      <span
                        className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-bold ${badgeClass}`}
                      >
                        {tx.category}
                      </span>
                    </td>
                    <td className="py-3 pr-3 text-xs text-slate-600">
                      <span className="font-semibold text-slate-700">{tx.bank_name}</span>
                      <span className="block text-[11px] text-slate-400">
                        {tx.payment_method}
                        {tx.account_masked ? ` • ${tx.account_masked}` : ""}
                      </span>
                    </td>
                    <td className="py-3 pr-3">
                      {isPending ? (
                        <button
                          type="button"
                          onClick={() => onEditCategory && onEditCategory(tx)}
                          className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-bold text-amber-800 hover:bg-amber-200"
                        >
                          <HelpCircle className="h-3 w-3" />
                          Pending
                        </button>
                      ) : (
                        <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                          Confirmed
                        </span>
                      )}
                    </td>
                    <td
                      className={`tabular-nums py-3 pr-3 text-right font-extrabold whitespace-nowrap ${
                        isCredit ? "text-emerald-600" : "text-slate-900"
                      }`}
                    >
                      {isCredit ? "+" : "-"}
                      {formatINR(tx.amount, tx.amount % 1 !== 0)}
                    </td>
                    <td className="py-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        {onEditCategory && tx.transaction_type === "debit" && (
                          <button
                            type="button"
                            onClick={() => onEditCategory(tx)}
                            title="Edit category"
                            className="rounded-lg p-1.5 text-slate-500 transition hover:bg-frog-50 hover:text-frog-700"
                          >
                            <Edit3 className="h-4 w-4" />
                          </button>
                        )}
                        {onDelete && (
                          <button
                            type="button"
                            onClick={() => onDelete(tx.transaction_id)}
                            title="Delete transaction"
                            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-red-50 hover:text-red-600"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
}
