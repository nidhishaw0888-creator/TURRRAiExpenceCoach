import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { CATEGORY_COLORS, formatINR } from "../lib/format";

function CurrencyTooltip({ active, payload, label }) {
  if (!active || !payload || payload.length === 0) return null;
  return (
    <div className="rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-xs shadow-lg">
      {label && <p className="mb-1 font-bold text-slate-800">{label}</p>}
      {payload.map((entry) => (
        <p key={entry.name} className="tabular-nums flex items-center gap-2 text-slate-700">
          <span
            className="h-2.5 w-2.5 rounded-full"
            style={{ backgroundColor: entry.color || entry.fill }}
          />
          <span className="font-medium">{entry.name}:</span>
          <span className="font-bold">{formatINR(entry.value)}</span>
        </p>
      ))}
    </div>
  );
}

export function SpendingCharts({ categoryData, monthlyData, trendData }) {
  const categories = categoryData?.categories || [];
  const months = monthlyData?.months || [];
  const daily = trendData?.daily || [];

  return (
    <section className="grid grid-cols-1 gap-5 lg:grid-cols-2">
      {/* Category Pie Chart */}
      <div className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-card">
        <h3 className="font-display text-base font-extrabold text-slate-900">
          Category Breakdown
        </h3>
        <p className="text-xs text-slate-500">Where your money went this month</p>
        {categories.length === 0 ? (
          <div className="flex h-64 items-center justify-center text-sm text-slate-400">
            No expenses recorded yet this month.
          </div>
        ) : (
          <div className="mt-3 grid grid-cols-1 items-center gap-4 sm:grid-cols-2">
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={categories}
                    dataKey="amount"
                    nameKey="category"
                    cx="50%"
                    cy="50%"
                    innerRadius={52}
                    outerRadius={82}
                    paddingAngle={2}
                  >
                    {categories.map((entry) => (
                      <Cell
                        key={entry.category}
                        fill={CATEGORY_COLORS[entry.category] || "#22C55E"}
                      />
                    ))}
                  </Pie>
                  <Tooltip content={<CurrencyTooltip />} />
                </PieChart>
              </ResponsiveContainer>
            </div>
            <ul className="space-y-2 text-xs">
              {categories.slice(0, 7).map((c) => (
                <li key={c.category} className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-2 truncate font-medium text-slate-700">
                    <span
                      className="h-2.5 w-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: CATEGORY_COLORS[c.category] || "#22C55E" }}
                    />
                    {c.category}
                  </span>
                  <span className="tabular-nums font-bold text-slate-900">
                    {formatINR(c.amount)} ({c.percentage}%)
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>

      {/* Monthly Spending Bar Chart */}
      <div className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-card">
        <h3 className="font-display text-base font-extrabold text-slate-900">
          Monthly Spending vs Budget
        </h3>
        <p className="text-xs text-slate-500">6-month outflow overview</p>
        <div className="mt-3 h-60 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={months} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
              <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#64748B" }} />
              <YAxis tick={{ fontSize: 11, fill: "#64748B" }} width={52} />
              <Tooltip content={<CurrencyTooltip />} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Bar dataKey="expenses" name="Expenses" fill="#16A34A" radius={[6, 6, 0, 0]} />
              <Bar dataKey="bank_charges" name="Bank Charges" fill="#DC2626" radius={[6, 6, 0, 0]} />
              <Bar dataKey="budget" name="Budget" fill="#CBD5E1" radius={[6, 6, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Cumulative Spending Trend Line Chart */}
      <div className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-card">
        <h3 className="font-display text-base font-extrabold text-slate-900">
          Spending Trend (Cumulative)
        </h3>
        <p className="text-xs text-slate-500">How fast your spending is climbing</p>
        {daily.length === 0 ? (
          <div className="flex h-56 items-center justify-center text-sm text-slate-400">
            Not enough data to plot trend yet.
          </div>
        ) : (
          <div className="mt-3 h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={daily} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#64748B" }} />
                <YAxis tick={{ fontSize: 11, fill: "#64748B" }} width={52} />
                <Tooltip content={<CurrencyTooltip />} />
                <Line
                  type="monotone"
                  dataKey="cumulative_spend"
                  name="Cumulative"
                  stroke="#16A34A"
                  strokeWidth={3}
                  dot={{ r: 3.5, fill: "#16A34A" }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>

      {/* Daily Expense Overview */}
      <div className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-card">
        <h3 className="font-display text-base font-extrabold text-slate-900">
          Daily Expense Overview
        </h3>
        <p className="text-xs text-slate-500">Day-by-day outflow spikes</p>
        {daily.length === 0 ? (
          <div className="flex h-56 items-center justify-center text-sm text-slate-400">
            No daily spend records yet.
          </div>
        ) : (
          <div className="mt-3 h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={daily} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: "#64748B" }} />
                <YAxis tick={{ fontSize: 11, fill: "#64748B" }} width={52} />
                <Tooltip content={<CurrencyTooltip />} />
                <Bar dataKey="daily_spend" name="Daily Spend" fill="#0EA5E9" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        )}
      </div>
    </section>
  );
}
