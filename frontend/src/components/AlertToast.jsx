import { AnimatePresence, motion } from "framer-motion";
import {
  AlertOctagon,
  AlertTriangle,
  Bell,
  CalendarClock,
  HelpCircle,
  Landmark,
  PiggyBank,
  Sparkles,
  X,
} from "lucide-react";
import { formatTimestamp } from "../lib/format";

const TOAST_META = {
  budget_exceeded: {
    icon: AlertOctagon,
    wrapper: "border-red-300 bg-red-50/95 text-red-950",
    iconBox: "bg-red-100 text-red-600",
    accent: "bg-red-500",
  },
  budget_critical: {
    icon: AlertTriangle,
    wrapper: "border-orange-300 bg-orange-50/95 text-orange-950",
    iconBox: "bg-orange-100 text-orange-600",
    accent: "bg-orange-500",
  },
  budget_warning: {
    icon: AlertTriangle,
    wrapper: "border-amber-300 bg-amber-50/95 text-amber-950",
    iconBox: "bg-amber-100 text-amber-700",
    accent: "bg-amber-500",
  },
  budget_reminder: {
    icon: Bell,
    wrapper: "border-sky-300 bg-sky-50/95 text-sky-950",
    iconBox: "bg-sky-100 text-sky-700",
    accent: "bg-sky-500",
  },
  unusual_spending: {
    icon: AlertTriangle,
    wrapper: "border-purple-300 bg-purple-50/95 text-purple-950",
    iconBox: "bg-purple-100 text-purple-700",
    accent: "bg-purple-500",
  },
  bank_charge: {
    icon: Landmark,
    wrapper: "border-rose-300 bg-rose-50/95 text-rose-950",
    iconBox: "bg-rose-100 text-rose-700",
    accent: "bg-rose-500",
  },
  pending_categorization: {
    icon: HelpCircle,
    wrapper: "border-amber-300 bg-amber-50/95 text-amber-950",
    iconBox: "bg-amber-100 text-amber-700",
    accent: "bg-amber-500",
  },
  savings_achieved: {
    icon: Sparkles,
    wrapper: "border-emerald-300 bg-emerald-50/95 text-emerald-950",
    iconBox: "bg-emerald-100 text-emerald-700",
    accent: "bg-emerald-500",
  },
  savings_exceeded: {
    icon: Sparkles,
    wrapper: "border-emerald-300 bg-emerald-50/95 text-emerald-950",
    iconBox: "bg-emerald-100 text-emerald-700",
    accent: "bg-emerald-500",
  },
  savings_reminder: {
    icon: PiggyBank,
    wrapper: "border-emerald-200 bg-white/95 text-slate-900",
    iconBox: "bg-emerald-100 text-emerald-700",
    accent: "bg-emerald-500",
  },
  savings_falling_behind: {
    icon: PiggyBank,
    wrapper: "border-amber-300 bg-amber-50/95 text-amber-950",
    iconBox: "bg-amber-100 text-amber-700",
    accent: "bg-amber-500",
  },
  recurring_upcoming: {
    icon: CalendarClock,
    wrapper: "border-sky-300 bg-sky-50/95 text-sky-950",
    iconBox: "bg-sky-100 text-sky-700",
    accent: "bg-sky-500",
  },
  end_of_month_summary: {
    icon: Sparkles,
    wrapper: "border-indigo-300 bg-indigo-50/95 text-indigo-950",
    iconBox: "bg-indigo-100 text-indigo-700",
    accent: "bg-indigo-500",
  },
  budget_review: {
    icon: Bell,
    wrapper: "border-emerald-300 bg-emerald-50/95 text-emerald-950",
    iconBox: "bg-emerald-100 text-emerald-700",
    accent: "bg-emerald-500",
  },
};

/**
 * Visible in-app alert popup stack shown across ALL tabs/pages above overlays.
 * Includes title, short message, icon, date/time, dismiss button, and optional action button.
 */
export function AlertToast({
  toasts = [],
  onDismiss,
  onReviewTransaction,
  onOpenHistory,
}) {
  if (!toasts.length) return null;

  return (
    <div
      data-testid="alert-toast-container"
      aria-live="polite"
      className="pointer-events-none fixed inset-x-3 top-20 z-[60] flex flex-col items-end gap-2.5 sm:inset-x-auto sm:right-5 sm:w-full sm:max-w-sm"
    >
      <AnimatePresence>
        {toasts.slice(0, 4).map((toast) => {
          const meta = TOAST_META[toast.notification_type] || {
            icon: Bell,
            wrapper: "border-slate-200 bg-white/95 text-slate-900",
            iconBox: "bg-frog-100 text-frog-700",
            accent: "bg-frog-500",
          };
          const Icon = meta.icon;

          return (
            <motion.div
              key={toast.notification_id}
              role="alert"
              initial={{ opacity: 0, x: 40, scale: 0.94 }}
              animate={{ opacity: 1, x: 0, scale: 1 }}
              exit={{ opacity: 0, x: 48, scale: 0.92 }}
              transition={{ type: "spring", stiffness: 320, damping: 26 }}
              className={`pointer-events-auto relative w-full overflow-hidden rounded-2xl border p-3.5 shadow-2xl backdrop-blur ${meta.wrapper}`}
            >
              <span className={`absolute inset-y-0 left-0 w-1.5 ${meta.accent}`} />
              <div className="flex items-start gap-3 pl-1.5">
                <span className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${meta.iconBox}`}>
                  <Icon className="h-4 w-4" />
                </span>
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <p className="font-display text-xs font-extrabold leading-tight sm:text-sm">
                      {toast.title}
                    </p>
                  </div>
                  <p className="mt-0.5 text-xs leading-snug opacity-90">
                    {toast.message}
                  </p>
                  <p className="mt-1 text-[10px] font-semibold opacity-65">
                    {formatTimestamp(toast.created_at)}
                  </p>
                  <div className="mt-1.5 flex flex-wrap items-center gap-3">
                    {toast.notification_type === "pending_categorization" &&
                      toast.related_transaction_id &&
                      onReviewTransaction && (
                        <button
                          type="button"
                          onClick={() => {
                            onReviewTransaction(toast.related_transaction_id);
                            onDismiss(toast.notification_id);
                          }}
                          className="text-[11px] font-extrabold text-frog-700 hover:underline"
                        >
                          Identify expense →
                        </button>
                      )}
                    {onOpenHistory && (
                      <button
                        type="button"
                        onClick={() => {
                          onOpenHistory();
                          onDismiss(toast.notification_id);
                        }}
                        className="text-[11px] font-bold opacity-75 hover:opacity-100 hover:underline"
                      >
                        View history
                      </button>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onDismiss(toast.notification_id)}
                  aria-label="Dismiss alert"
                  className="shrink-0 rounded-lg p-1 opacity-60 transition hover:bg-black/5 hover:opacity-100"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </motion.div>
          );
        })}
      </AnimatePresence>
    </div>
  );
}
