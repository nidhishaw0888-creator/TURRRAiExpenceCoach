import { ArrowDownRight, ArrowUpRight, Landmark, Wallet } from "lucide-react";
import { formatINR } from "../lib/format";

export function SummaryCards({ summary }) {
  const income = Number(summary?.income || 0);
  const expenses = Number(summary?.expenses || 0);
  const remaining = Number(summary?.remaining_budget || 0);
  const exceededBy = Number(summary?.exceeded_by || 0);
  const bankCharges = Number(summary?.bank_charges || 0);

  const cards = [
    {
      label: "Monthly Income",
      value: formatINR(income),
      hint: "Credits & salary",
      icon: ArrowUpRight,
      iconBg: "bg-emerald-100 text-emerald-700",
      valueColor: "text-emerald-700",
      border: "border-emerald-100",
    },
    {
      label: "Total Expenses",
      value: formatINR(expenses),
      hint: `Net outflow (excl. transfers)`,
      icon: ArrowDownRight,
      iconBg: "bg-orange-100 text-orange-700",
      valueColor: "text-slate-900",
      border: "border-orange-100",
    },
    {
      label: exceededBy > 0 ? "Budget Exceeded" : "Remaining Budget",
      value:
        summary?.budget_configured === false
          ? "Not Set"
          : formatINR(exceededBy > 0 ? exceededBy : remaining),
      hint:
        summary?.budget_configured === false
          ? "Set a monthly budget"
          : exceededBy > 0
          ? "Above monthly limit"
          : `of ${formatINR(summary?.monthly_limit || 0)}`,
      icon: Wallet,
      iconBg: exceededBy > 0 ? "bg-red-100 text-red-700" : "bg-sky-100 text-sky-700",
      valueColor: exceededBy > 0 ? "text-red-600" : "text-slate-900",
      border: exceededBy > 0 ? "border-red-200" : "border-sky-100",
    },
    {
      label: "Bank Charges",
      value: formatINR(bankCharges, bankCharges % 1 !== 0),
      hint: "Penalties, SMS & service fees",
      icon: Landmark,
      iconBg: "bg-rose-100 text-rose-700",
      valueColor: bankCharges > 0 ? "text-rose-700" : "text-slate-900",
      border: "border-rose-100",
    },
  ];

  return (
    <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {cards.map((card) => {
        const Icon = card.icon;
        return (
          <div
            key={card.label}
            className={`rounded-2xl border ${card.border} bg-white p-5 shadow-card transition hover:-translate-y-0.5 hover:shadow-soft`}
          >
            <div className="flex items-start justify-between">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                  {card.label}
                </p>
                <p className={`tabular-nums mt-2 text-2xl font-extrabold ${card.valueColor}`}>
                  {card.value}
                </p>
                <p className="mt-1 text-xs text-slate-500">{card.hint}</p>
              </div>
              <div className={`rounded-2xl p-2.5 ${card.iconBg}`}>
                <Icon className="h-5 w-5" />
              </div>
            </div>
          </div>
        );
      })}
    </section>
  );
}
