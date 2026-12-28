import { CalendarClock, Repeat } from "lucide-react";
import { formatINR, formatShortDate } from "../lib/format";

export function RecurringExpenses({ items = [] }) {
  return (
    <section className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-card">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Repeat className="h-5 w-5 text-sky-600" />
          <div>
            <h3 className="font-display text-base font-extrabold text-slate-900">
              Recurring Expenses & Subscriptions
            </h3>
            <p className="text-xs text-slate-500">
              Next payment dates are estimates based on your SMS history
            </p>
          </div>
        </div>
        <span className="rounded-full bg-sky-50 px-2.5 py-0.5 text-xs font-bold text-sky-700">
          {items.length} detected
        </span>
      </div>

      {items.length === 0 ? (
        <p className="mt-4 rounded-2xl bg-slate-50 px-4 py-6 text-center text-sm text-slate-500">
          No recurring payments detected yet. Repeated bills and subscriptions will appear here automatically.
        </p>
      ) : (
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((item, idx) => (
            <div
              key={`${item.merchant}-${idx}`}
              className="rounded-2xl border border-slate-200 bg-slate-50/70 p-4 transition hover:border-sky-200 hover:bg-sky-50/30"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-sm font-bold text-slate-900">
                    {item.merchant}
                  </p>
                  <span className="mt-0.5 inline-block rounded-full bg-white px-2 py-0.5 text-[11px] font-semibold text-sky-700 ring-1 ring-sky-200">
                    {item.frequency}
                  </span>
                </div>
                <p className="tabular-nums text-base font-extrabold text-slate-900">
                  {formatINR(item.amount)}
                </p>
              </div>
              <div className="mt-3 space-y-1 text-xs text-slate-600">
                <p>Last paid: {formatShortDate(item.last_payment_date)}</p>
                <p className="flex items-center gap-1 font-medium text-slate-700">
                  <CalendarClock className="h-3.5 w-3.5 text-sky-600" />
                  Est. next: {formatShortDate(item.estimated_next_date)}{" "}
                  <span className="text-[10px] uppercase text-slate-400">(Estimate)</span>
                </p>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
