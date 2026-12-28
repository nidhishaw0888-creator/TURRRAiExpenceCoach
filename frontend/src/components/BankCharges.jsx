import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Landmark, ShieldAlert } from "lucide-react";
import { formatINR, formatShortDate } from "../lib/format";

export function BankCharges({ data }) {
  const total = Number(data?.total_this_month || 0);
  const charges = data?.charges || [];
  const monthlyComparison = data?.monthly_comparison || [];
  const byBank = data?.by_bank || [];

  return (
    <section className="rounded-3xl border border-rose-200/90 bg-gradient-to-br from-rose-50/60 via-white to-white p-5 shadow-card sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <span className="rounded-2xl bg-rose-100 p-2.5 text-rose-700">
            <Landmark className="h-5 w-5" />
          </span>
          <div>
            <h3 className="font-display text-base font-extrabold text-slate-900">
              Bank Charges & Hidden Deductions
            </h3>
            <p className="text-xs text-slate-500">
              Tracked separately from your regular shopping & personal expenses
            </p>
          </div>
        </div>
        <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-2 text-right">
          <p className="text-[11px] font-bold uppercase tracking-wide text-rose-700">
            This Month
          </p>
          <p className="tabular-nums text-xl font-extrabold text-rose-700">
            {formatINR(total, true)}
          </p>
        </div>
      </div>

      <div className="mt-5 grid grid-cols-1 gap-5 lg:grid-cols-2">
        {/* Individual deductions */}
        <div className="space-y-2.5">
          <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
            Individual Deductions ({charges.length})
          </p>
          {charges.length === 0 ? (
            <div className="flex items-center gap-2 rounded-2xl border border-emerald-100 bg-emerald-50/60 p-4 text-sm font-medium text-emerald-800">
              <ShieldAlert className="h-4 w-4 text-emerald-600" />
              Zero hidden bank deductions detected this month!
            </div>
          ) : (
            <ul className="space-y-2">
              {charges.map((c) => (
                <li
                  key={c.transaction_id}
                  className="flex items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold text-slate-900">
                      {c.bank_charge_type || c.merchant}
                    </p>
                    <p className="text-xs text-slate-500">
                      {c.bank_name} • {formatShortDate(c.date)}
                      {c.account_masked ? ` • ${c.account_masked}` : ""}
                    </p>
                  </div>
                  <span className="tabular-nums shrink-0 rounded-xl bg-rose-50 px-2.5 py-1 text-sm font-extrabold text-rose-700">
                    -{formatINR(c.amount, true)}
                  </span>
                </li>
              ))}
            </ul>
          )}

          {byBank.length > 0 && (
            <div className="flex flex-wrap gap-2 pt-1">
              {byBank.map((b) => (
                <span
                  key={b.bank_name}
                  className="rounded-full border border-rose-200 bg-rose-50 px-3 py-1 text-xs font-semibold text-rose-800"
                >
                  {b.bank_name}: {formatINR(b.total, true)}
                </span>
              ))}
            </div>
          )}
        </div>

        {/* Month-by-month comparison chart */}
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-slate-500">
            Month-by-Month Comparison
          </p>
          <div className="mt-2 h-52 w-full rounded-2xl border border-slate-100 bg-slate-50/70 p-2">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={monthlyComparison}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#64748B" }} />
                <YAxis tick={{ fontSize: 11, fill: "#64748B" }} width={44} />
                <Tooltip
                  formatter={(v) => [formatINR(v, true), "Bank Charges"]}
                  contentStyle={{ borderRadius: 12, fontSize: 12 }}
                />
                <Bar dataKey="total" fill="#E11D48" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </section>
  );
}
