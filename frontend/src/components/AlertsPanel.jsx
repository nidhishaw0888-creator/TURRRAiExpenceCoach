import {
  AlertOctagon,
  AlertTriangle,
  Bell,
  Check,
  HelpCircle,
  Landmark,
} from "lucide-react";
import { formatShortDate } from "../lib/format";

const ALERT_STYLES = {
  budget_exceeded: {
    icon: AlertOctagon,
    bg: "bg-red-50 border-red-200",
    iconColor: "text-red-600",
    label: "Budget Exceeded",
  },
  budget_critical: {
    icon: AlertTriangle,
    bg: "bg-orange-50 border-orange-200",
    iconColor: "text-orange-600",
    label: "Critical Warning",
  },
  budget_warning: {
    icon: AlertTriangle,
    bg: "bg-amber-50 border-amber-200",
    iconColor: "text-amber-600",
    label: "Budget Warning",
  },
  bank_charge: {
    icon: Landmark,
    bg: "bg-rose-50 border-rose-200",
    iconColor: "text-rose-600",
    label: "Bank Charge",
  },
  pending_categorization: {
    icon: HelpCircle,
    bg: "bg-amber-50 border-amber-200",
    iconColor: "text-amber-700",
    label: "Needs Category",
  },
  unusual_spending: {
    icon: AlertTriangle,
    bg: "bg-purple-50 border-purple-200",
    iconColor: "text-purple-700",
    label: "Review Spending",
  },
};

export function AlertsPanel({ alerts = [], onMarkRead, onReviewTransaction }) {
  const unreadCount = alerts.filter((a) => !a.is_read).length;

  return (
    <section className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-card">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Bell className="h-5 w-5 text-frog-600" />
          <h3 className="font-display text-base font-extrabold text-slate-900">
            Alerts & Notifications
          </h3>
        </div>
        {unreadCount > 0 && (
          <span className="rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-bold text-red-700">
            {unreadCount} unread
          </span>
        )}
      </div>

      {alerts.length === 0 ? (
        <p className="mt-4 rounded-2xl bg-slate-50 px-4 py-6 text-center text-sm text-slate-500">
          All clear! No alerts right now.
        </p>
      ) : (
        <ul className="mt-4 max-h-80 space-y-2.5 overflow-y-auto pr-1">
          {alerts.slice(0, 12).map((alert) => {
            const meta = ALERT_STYLES[alert.alert_type] || {
              icon: Bell,
              bg: "bg-slate-50 border-slate-200",
              iconColor: "text-slate-600",
              label: "Reminder",
            };
            const Icon = meta.icon;
            return (
              <li
                key={alert.alert_id}
                className={`flex items-start justify-between gap-3 rounded-2xl border p-3.5 transition ${
                  alert.is_read ? "opacity-65 bg-slate-50 border-slate-200" : meta.bg
                }`}
              >
                <div className="flex items-start gap-2.5">
                  <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${meta.iconColor}`} />
                  <div>
                    <p className="text-[11px] font-bold uppercase tracking-wide text-slate-600">
                      {meta.label} • {formatShortDate(alert.created_at)}
                    </p>
                    <p className="mt-0.5 text-xs font-medium text-slate-800 sm:text-sm">
                      {alert.message}
                    </p>
                    {alert.alert_type === "pending_categorization" &&
                      alert.transaction_id &&
                      onReviewTransaction && (
                        <button
                          type="button"
                          onClick={() => onReviewTransaction(alert.transaction_id)}
                          className="mt-1.5 text-xs font-bold text-frog-700 hover:underline"
                        >
                          Identify expense now →
                        </button>
                      )}
                  </div>
                </div>
                {!alert.is_read && onMarkRead && (
                  <button
                    type="button"
                    onClick={() => onMarkRead(alert.alert_id)}
                    title="Mark as read"
                    className="shrink-0 rounded-lg border border-white bg-white/80 p-1.5 text-slate-600 transition hover:text-frog-700"
                  >
                    <Check className="h-3.5 w-3.5" />
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
