import { useEffect, useState } from "react";
import { Bell, Check, CheckCheck, RefreshCw, Settings } from "lucide-react";
import { api } from "../lib/api";
import { formatShortDate } from "../lib/format";

const PREF_LABELS = [
  { key: "budget_thresholds", label: "Budget Thresholds (50%, 75%, 90%, 100%)" },
  { key: "budget_review", label: "Monthly Budget Review" },
  { key: "savings_goals", label: "Monthly Savings Goals & Progress" },
  { key: "recurring_expenses", label: "Upcoming Recurring Expenses" },
  { key: "unusual_spending", label: "Unusual Spending Review" },
  { key: "pending_categorization", label: "Transactions Waiting for Categorization" },
  { key: "bank_charges", label: "Important Bank Charges" },
  { key: "end_of_month_summary", label: "End-of-Month Financial Summary" },
];

export function NotificationCenter({
  notifications = [],
  onMarkRead,
  onMarkAllRead,
  onRefresh,
  onReviewTransaction,
}) {
  const [settings, setSettings] = useState(null);
  const [saving, setSaving] = useState(false);
  const [checking, setChecking] = useState(false);
  const [browserPerm, setBrowserPerm] = useState(() =>
    typeof window !== "undefined" && "Notification" in window
      ? Notification.permission
      : "unsupported"
  );
  const [feedback, setFeedback] = useState("");

  useEffect(() => {
    api
      .getNotificationSettings()
      .then((res) => setSettings(res))
      .catch(() => {});
  }, []);

  const handleTogglePref = async (key) => {
    if (!settings) return;
    const nextPrefs = {
      ...settings.preferences,
      [key]: !settings.preferences[key],
    };
    setSettings({ ...settings, preferences: nextPrefs });
    setSaving(true);
    try {
      const updated = await api.updateNotificationSettings({ preferences: nextPrefs });
      setSettings(updated);
    } finally {
      setSaving(false);
    }
  };

  const handleToggleBrowser = async () => {
    if (typeof window === "undefined" || !("Notification" in window)) {
      setFeedback("Browser notifications are not supported in this browser.");
      return;
    }
    let perm = Notification.permission;
    if (perm !== "granted") {
      perm = await Notification.requestPermission();
      setBrowserPerm(perm);
    }
    const enable = perm === "granted" && !(settings?.browser_enabled);
    const updated = await api.updateNotificationSettings({ browser_enabled: enable });
    setSettings(updated);
    if (enable) {
      setFeedback("Browser notifications enabled! TURRR will alert you for reminders.");
    } else if (perm === "denied") {
      setFeedback("Browser notification permission was denied in browser settings.");
    }
  };

  const handleReminderTime = async (timeValue) => {
    if (!settings) return;
    setSettings({ ...settings, reminder_time: timeValue });
    await api.updateNotificationSettings({ reminder_time: timeValue });
  };

  const handleEvaluateNow = async () => {
    setChecking(true);
    setFeedback("");
    try {
      const res = await api.evaluateReminders();
      setFeedback(`Checked reminders (${res.created_notifications} new notification(s)).`);
      if (onRefresh) await onRefresh();
    } finally {
      setChecking(false);
    }
  };

  const unread = notifications.filter((n) => !n.is_read).length;

  return (
    <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
      {/* Notification history */}
      <section className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-card lg:col-span-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Bell className="h-5 w-5 text-frog-600" />
            <h2 className="font-display text-base font-extrabold text-slate-900">
              Reminders & Notification History
            </h2>
            {unread > 0 && (
              <span className="rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-bold text-red-700">
                {unread} unread
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleEvaluateNow}
              disabled={checking}
              className="inline-flex items-center gap-1 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-1.5 text-xs font-bold text-emerald-800 hover:bg-emerald-100"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${checking ? "animate-spin" : ""}`} />
              Check Reminders
            </button>
            {unread > 0 && (
              <button
                type="button"
                onClick={onMarkAllRead}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <CheckCheck className="h-3.5 w-3.5" />
                Mark All Read
              </button>
            )}
          </div>
        </div>

        {feedback && (
          <p className="mt-3 rounded-xl bg-emerald-50 px-3 py-2 text-xs font-semibold text-emerald-800">
            {feedback}
          </p>
        )}

        {notifications.length === 0 ? (
          <p className="mt-4 rounded-2xl bg-slate-50 py-10 text-center text-sm text-slate-500">
            No notifications yet. Reminders will appear here based on your real financial activity.
          </p>
        ) : (
          <ul className="mt-4 space-y-2.5">
            {notifications.map((n) => (
              <li
                key={n.notification_id}
                className={`flex items-start justify-between gap-3 rounded-2xl border p-4 transition ${
                  n.is_read
                    ? "border-slate-200 bg-slate-50/70 opacity-70"
                    : n.severity === "critical"
                    ? "border-red-200 bg-red-50/80"
                    : n.severity === "warning"
                    ? "border-amber-200 bg-amber-50/80"
                    : n.severity === "success"
                    ? "border-emerald-200 bg-emerald-50/80"
                    : "border-sky-200 bg-sky-50/60"
                }`}
              >
                <div>
                  <p className="text-xs font-extrabold text-slate-900">{n.title}</p>
                  <p className="mt-0.5 text-xs text-slate-700 sm:text-sm">{n.message}</p>
                  <div className="mt-1.5 flex items-center gap-3 text-[11px] text-slate-500">
                    <span>{formatShortDate(n.created_at)}</span>
                    {n.notification_type === "pending_categorization" &&
                      n.related_transaction_id &&
                      onReviewTransaction && (
                        <button
                          type="button"
                          onClick={() => onReviewTransaction(n.related_transaction_id)}
                          className="font-bold text-frog-700 hover:underline"
                        >
                          Identify now →
                        </button>
                      )}
                  </div>
                </div>
                {!n.is_read && (
                  <button
                    type="button"
                    onClick={() => onMarkRead(n.notification_id)}
                    title="Mark as read"
                    className="rounded-lg border border-white bg-white/80 p-1.5 text-slate-600 hover:text-frog-700"
                  >
                    <Check className="h-3.5 w-3.5" />
                  </button>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Settings panel */}
      <aside className="rounded-3xl border border-slate-200/80 bg-white p-5 shadow-card">
        <div className="flex items-center gap-2">
          <Settings className="h-5 w-5 text-frog-600" />
          <h3 className="font-display text-base font-extrabold text-slate-900">
            Notification Settings
          </h3>
        </div>

        {!settings ? (
          <p className="mt-4 text-xs text-slate-500">Loading settings...</p>
        ) : (
          <div className="mt-4 space-y-4">
            {/* Browser notifications toggle */}
            <div className="rounded-2xl border border-emerald-100 bg-emerald-50/50 p-3.5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <p className="text-xs font-bold text-slate-900">Browser Notifications</p>
                  <p className="text-[11px] text-slate-500">
                    Permission: {browserPerm}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleToggleBrowser}
                  className={`rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                    settings.browser_enabled
                      ? "bg-frog-600 text-white"
                      : "border border-slate-300 bg-white text-slate-700"
                  }`}
                >
                  {settings.browser_enabled ? "Enabled" : "Enable"}
                </button>
              </div>
            </div>

            {/* Preferred reminder time */}
            <div>
              <label className="mb-1 block text-xs font-bold text-slate-700">
                Daily Reminder Time
              </label>
              <input
                type="time"
                value={settings.reminder_time || "09:00"}
                onChange={(e) => handleReminderTime(e.target.value)}
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-frog-600"
              />
            </div>

            {/* Category switches */}
            <div className="space-y-2">
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                Categories {saving ? "(saving...)" : ""}
              </p>
              {PREF_LABELS.map(({ key, label }) => {
                const checked = Boolean(settings.preferences?.[key]);
                return (
                  <label
                    key={key}
                    className="flex cursor-pointer items-center justify-between gap-2 rounded-xl border border-slate-100 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50"
                  >
                    <span>{label}</span>
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => handleTogglePref(key)}
                      className="h-4 w-4 accent-frog-600"
                    />
                  </label>
                );
              })}
            </div>
          </div>
        )}
      </aside>
    </div>
  );
}
