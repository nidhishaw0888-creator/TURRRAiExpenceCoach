import { useCallback, useEffect, useRef, useState } from "react";
import {
  HelpCircle,
  MessageSquarePlus,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Wifi,
  WifiOff,
} from "lucide-react";
import { api } from "../lib/api";
import {
  EMPTY_TRANSACTIONS_MESSAGE,
  formatINR,
  formatShortDate,
  formatTimestamp,
} from "../lib/format";
import { AICoach } from "./AICoach";
import { AlertsPanel } from "./AlertsPanel";
import { AlertToast } from "./AlertToast";
import { BankCharges } from "./BankCharges";
import { BrokenGlassOverlay } from "./BrokenGlassOverlay";
import { BudgetFrog } from "./BudgetFrog";
import { BudgetSettings } from "./BudgetSettings";
import { ManualCategoryModal } from "./ManualCategoryModal";
import { Navbar } from "./Navbar";
import { NotificationCenter } from "./NotificationCenter";
import { RecurringExpenses } from "./RecurringExpenses";
import { SavingsGoals } from "./SavingsGoals";
import { SmsSimulatorModal } from "./SmsSimulatorModal";
import { SpendingCharts } from "./SpendingCharts";
import { SummaryCards } from "./SummaryCards";
import { TransactionList } from "./TransactionList";
import { TurrrFloatingGreeter } from "./TurrrFloatingGreeter";
import { TurrrLoginJump } from "./TurrrLoginJump";

export function Dashboard({
  user,
  justLoggedIn = false,
  onClearJustLoggedIn,
  onLogout,
}) {
  const [activeTab, setActiveTab] = useState("dashboard");
  const [summary, setSummary] = useState(null);
  const [savingsSummary, setSavingsSummary] = useState(null);
  const [syncStatus, setSyncStatus] = useState(null);
  const [transactions, setTransactions] = useState([]);
  const [notifications, setNotifications] = useState([]);
  const [alerts, setAlerts] = useState([]);
  const [categoryData, setCategoryData] = useState(null);
  const [monthlyData, setMonthlyData] = useState(null);
  const [trendData, setTrendData] = useState(null);
  const [bankChargesData, setBankChargesData] = useState(null);
  const [recurringData, setRecurringData] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [activeToasts, setActiveToasts] = useState([]);

  // Modals & TURRR animation state
  const [activeManualTx, setActiveManualTx] = useState(null);
  const [categorizing, setCategorizing] = useState(false);
  const [smsOpen, setSmsOpen] = useState(false);
  const [showGlassOverlay, setShowGlassOverlay] = useState(false);
  const [overlayTriggerMode, setOverlayTriggerMode] = useState("budget_exceeded");
  const [overlayDebitTx, setOverlayDebitTx] = useState(null);
  const [rageStage, setRageStage] = useState("idle");
  const [activeBudgetEventId, setActiveBudgetEventId] = useState(null);
  const [isOffline, setIsOffline] = useState(() =>
    typeof navigator !== "undefined" ? !navigator.onLine : false
  );
  const [showLoginJump, setShowLoginJump] = useState(Boolean(justLoggedIn));
  const [showFloatingGreeter, setShowFloatingGreeter] = useState(false);
  const [reducedMotion, setReducedMotion] = useState(() => {
    if (typeof window !== "undefined" && window.matchMedia) {
      return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    }
    return false;
  });

  // Trigger Login Jump Animation A exactly once per successful login session
  useEffect(() => {
    if (justLoggedIn) {
      setShowLoginJump(true);
      setShowFloatingGreeter(false);
    } else {
      setShowFloatingGreeter(true);
    }
  }, [justLoggedIn]);

  const handleLoginJumpComplete = useCallback(() => {
    setShowLoginJump(false);
    setShowFloatingGreeter(true);
    if (onClearJustLoggedIn) onClearJustLoggedIn();
  }, [onClearJustLoggedIn]);

  const userKey = user?.user_id || "anon";
  const toastStorageKey = `turrr_shown_toast_ids_${userKey}`;
  const playedDebitsStorageKey = `turrr_played_debit_ids_${userKey}`;

  const seenNotifIdsRef = useRef(new Set());
  const toastTimersRef = useRef(new Map());
  const browserNotifsInitializedRef = useRef(false);
  const suppressPendingToastTxIdsRef = useRef(new Set());
  const pendingManualTxQueueRef = useRef(null);
  const animationQueueRef = useRef([]);
  const isOverlayPlayingRef = useRef(false);
  const initializedDebitsRef = useRef(false);

  const loadStoredIdSet = useCallback((key) => {
    try {
      const raw = localStorage.getItem(key);
      const arr = raw ? JSON.parse(raw) : [];
      return new Set(Array.isArray(arr) ? arr : []);
    } catch {
      return new Set();
    }
  }, []);

  const saveStoredId = useCallback(
    (key, id) => {
      if (!id) return;
      try {
        const set = loadStoredIdSet(key);
        set.add(id);
        const trimmed = Array.from(set).slice(-300);
        localStorage.setItem(key, JSON.stringify(trimmed));
      } catch {
        // ignore storage errors
      }
    },
    [loadStoredIdSet]
  );

  const dismissToast = useCallback((notificationId) => {
    setActiveToasts((prev) =>
      prev.filter((t) => t.notification_id !== notificationId)
    );
    const timer = toastTimersRef.current.get(notificationId);
    if (timer) {
      clearTimeout(timer);
      toastTimersRef.current.delete(notificationId);
    }
  }, []);

  const enqueueInAppToasts = useCallback(
    (notifList) => {
      const shownIds = loadStoredIdSet(toastStorageKey);
      const freshUnread = notifList
        .filter((n) => {
          if (n.is_read || shownIds.has(n.notification_id)) return false;
          // Prevent duplicate confirmation popup when ManualCategoryModal is already opening for this tx
          if (
            n.notification_type === "pending_categorization" &&
            n.related_transaction_id &&
            suppressPendingToastTxIdsRef.current.has(n.related_transaction_id)
          ) {
            saveStoredId(toastStorageKey, n.notification_id);
            return false;
          }
          return true;
        })
        .slice(0, 4);

      if (freshUnread.length === 0) return;

      freshUnread.forEach((n) => {
        saveStoredId(toastStorageKey, n.notification_id);
        if (n.severity !== "critical") {
          const timer = setTimeout(() => {
            dismissToast(n.notification_id);
          }, 8000);
          toastTimersRef.current.set(n.notification_id, timer);
        }
      });

      setActiveToasts((prev) => {
        const existing = new Set(prev.map((p) => p.notification_id));
        const additions = freshUnread.filter(
          (n) => !existing.has(n.notification_id)
        );
        return [...additions, ...prev].slice(0, 4);
      });
    },
    [dismissToast, loadStoredIdSet, saveStoredId, toastStorageKey]
  );

  // Queue-based frog screen-slap animation controller (never overlaps!)
  const playNextAnimation = useCallback(() => {
    if (isOverlayPlayingRef.current) return;
    const nextItem = animationQueueRef.current.shift();
    if (!nextItem) return;

    isOverlayPlayingRef.current = true;
    setOverlayTriggerMode(nextItem.mode);
    setOverlayDebitTx(nextItem.tx || null);
    setActiveBudgetEventId(nextItem.budgetEventId || null);
    setShowGlassOverlay(true);
  }, []);

  const enqueueFrogSlap = useCallback(
    (item) => {
      if (item.tx?.transaction_id) {
        const played = loadStoredIdSet(playedDebitsStorageKey);
        if (played.has(item.tx.transaction_id)) return;
        saveStoredId(playedDebitsStorageKey, item.tx.transaction_id);
      }
      // Prevent duplicate queueing of the same budget event ID
      if (
        item.budgetEventId &&
        animationQueueRef.current.some((q) => q.budgetEventId === item.budgetEventId)
      ) {
        return;
      }
      animationQueueRef.current.push(item);
      playNextAnimation();
    },
    [loadStoredIdSet, playNextAnimation, playedDebitsStorageKey, saveStoredId]
  );

  useEffect(() => {
    return () => {
      toastTimersRef.current.forEach((timer) => clearTimeout(timer));
      toastTimersRef.current.clear();
    };
  }, []);

  const dispatchBrowserNotifications = useCallback((notifList, settingsObj) => {
    if (
      typeof window === "undefined" ||
      !("Notification" in window) ||
      Notification.permission !== "granted" ||
      !settingsObj?.browser_enabled
    ) {
      return;
    }

    if (!browserNotifsInitializedRef.current) {
      notifList.forEach((n) => seenNotifIdsRef.current.add(n.notification_id));
      browserNotifsInitializedRef.current = true;
      return;
    }

    notifList.forEach((n) => {
      if (!n.is_read && !seenNotifIdsRef.current.has(n.notification_id)) {
        seenNotifIdsRef.current.add(n.notification_id);
        try {
          new window.Notification(n.title || "TURRR Reminder", {
            body: n.message,
          });
        } catch {
          // ignore browser notification restrictions
        }
      }
    });
  }, []);

  const fetchAll = useCallback(async () => {
    try {
      setError("");
      const [
        sumRes,
        savRes,
        syncRes,
        txRes,
        notifRes,
        notifSettingsRes,
        alertsRes,
        catRes,
        monthRes,
        trendRes,
        bankRes,
        recRes,
      ] = await Promise.all([
        api.getBudgetSummary(),
        api.getSavingsSummary(),
        api.getSyncStatus(),
        api.listTransactions({ limit: 300 }),
        api.listNotifications(false),
        api.getNotificationSettings(),
        api.listAlerts(false),
        api.getCategoryAnalytics(),
        api.getMonthlyAnalytics(6),
        api.getTrendAnalytics(),
        api.getBankChargesAnalytics(),
        api.getRecurringExpenses(),
      ]);

      setSummary(sumRes);
      setSavingsSummary(savRes);
      setSyncStatus(syncRes);
      setTransactions(txRes);
      setNotifications(notifRes);
      enqueueInAppToasts(notifRes);
      dispatchBrowserNotifications(notifRes, notifSettingsRes);
      setAlerts(alertsRes);
      setCategoryData(catRes);
      setMonthlyData(monthRes);
      setTrendData(trendRes);
      setBankChargesData(bankRes);
      setRecurringData(recRes.recurring_expenses || []);

      // On first load, seed existing debit IDs as already seen so refreshes NEVER replay old debits
      if (!initializedDebitsRef.current) {
        txRes.forEach((t) => {
          if (t.transaction_type === "debit" && t.category !== "Transfers") {
            saveStoredId(playedDebitsStorageKey, t.transaction_id);
          }
        });
        initializedDebitsRef.current = true;
      }

      // Trigger one-time budget exceeded animation ONLY if backend event is unseen
      if (sumRes.should_play_exceeded_animation && sumRes.budget_exceeded_event_id) {
        enqueueFrogSlap({
          mode: "budget_exceeded",
          budgetEventId: sumRes.budget_exceeded_event_id,
        });
      }
    } catch (err) {
      setError(err.message || "Unable to load dashboard data from the server.");
    } finally {
      setLoading(false);
    }
  }, [
    dispatchBrowserNotifications,
    enqueueFrogSlap,
    enqueueInAppToasts,
    playedDebitsStorageKey,
    saveStoredId,
  ]);

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  // Real-time background notification & new-debit listener across ALL tabs/pages + offline reconnect
  useEffect(() => {
    const pollRealtime = async () => {
      if (typeof navigator !== "undefined" && !navigator.onLine) {
        setIsOffline(true);
        return;
      }
      setIsOffline(false);
      try {
        const [notifRes, notifSettingsRes, txRes] = await Promise.all([
          api.listNotifications(false),
          api.getNotificationSettings(),
          api.listTransactions({ limit: 50 }),
        ]);
        setNotifications(notifRes);
        enqueueInAppToasts(notifRes);
        dispatchBrowserNotifications(notifRes, notifSettingsRes);

        // Detect any brand-new debit arrived in the background (e.g., Android SMS companion app)
        if (initializedDebitsRef.current && Array.isArray(txRes)) {
          const played = loadStoredIdSet(playedDebitsStorageKey);
          const freshDebits = txRes
            .filter(
              (t) =>
                t.transaction_type === "debit" &&
                t.category !== "Transfers" &&
                !played.has(t.transaction_id)
            )
            .reverse();
          freshDebits.forEach((tx) => {
            enqueueFrogSlap({ mode: "debit", tx });
          });
          if (freshDebits.length > 0) {
            setTransactions((prev) => {
              const ids = new Set(prev.map((p) => p.transaction_id));
              const add = freshDebits.filter((d) => !ids.has(d.transaction_id));
              return add.length > 0 ? [...add, ...prev] : prev;
            });
          }
        }
      } catch {
        // Keep silent on transient background polling errors
      }
    };

    const interval = setInterval(pollRealtime, 15000);
    const onOnline = () => {
      setIsOffline(false);
      pollRealtime();
      fetchAll();
    };
    const onOffline = () => setIsOffline(true);

    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      clearInterval(interval);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, [
    dispatchBrowserNotifications,
    enqueueFrogSlap,
    enqueueInAppToasts,
    fetchAll,
    loadStoredIdSet,
    playedDebitsStorageKey,
  ]);

  const handleDismissGlassOverlay = useCallback(async () => {
    setShowGlassOverlay(false);
    isOverlayPlayingRef.current = false;

    if (activeBudgetEventId) {
      try {
        await api.markBudgetEventSeen(activeBudgetEventId);
      } catch {
        // ignore network hiccup on dismiss
      }
      setActiveBudgetEventId(null);
    }

    // Play next queued debit animation if any; otherwise open pending manual categorization modal if queued
    if (animationQueueRef.current.length > 0) {
      setTimeout(() => {
        playNextAnimation();
      }, 260);
    } else if (pendingManualTxQueueRef.current) {
      const txToReview = pendingManualTxQueueRef.current;
      pendingManualTxQueueRef.current = null;
      setActiveManualTx(txToReview);
    }
  }, [activeBudgetEventId, playNextAnimation]);

  const handleIngestSms = async (payload) => {
    const res = await api.ingestSms(payload);
    const savedTx = res.transaction;

    // Suppress duplicate toast confirmation when we are opening the single modal directly
    if (res.status === "created" && res.needs_manual_categorization && savedTx?.transaction_id) {
      suppressPendingToastTxIdsRef.current.add(savedTx.transaction_id);
    }

    await fetchAll();

    if (res.status === "created" && savedTx) {
      const isOutgoingDebit =
        savedTx.transaction_type === "debit" && savedTx.category !== "Transfers";

      // Queue the frog animation ONLY for new outgoing debits (never credits/refunds/salary)
      if (res.budget_exceeded_triggered) {
        if (res.needs_manual_categorization) {
          pendingManualTxQueueRef.current = savedTx;
        }
        enqueueFrogSlap({
          mode: "budget_exceeded",
          budgetEventId: res.budget_event_id || null,
          tx: savedTx,
        });
      } else if (isOutgoingDebit) {
        if (res.needs_manual_categorization) {
          pendingManualTxQueueRef.current = savedTx;
        }
        enqueueFrogSlap({
          mode: "debit",
          tx: savedTx,
        });
      } else if (res.needs_manual_categorization) {
        setSmsOpen(false);
        setActiveManualTx(savedTx);
      }

      if (res.needs_manual_categorization) {
        setSmsOpen(false);
      }
    }
    return res;
  };

  const handleManualCategorize = async (transactionId, payload) => {
    setCategorizing(true);
    try {
      await api.categorizeTransaction(transactionId, payload);
      setActiveManualTx(null);
      suppressPendingToastTxIdsRef.current.add(transactionId);
      // Dismiss any pending_categorization toast tied to this transaction immediately
      setActiveToasts((prev) =>
        prev.filter((t) => t.related_transaction_id !== transactionId)
      );
      await fetchAll();
    } finally {
      setCategorizing(false);
    }
  };

  const handleDeleteTransaction = async (transactionId) => {
    await api.deleteTransaction(transactionId);
    await fetchAll();
  };

  const handleSaveBudget = async (payload) => {
    const res = await api.saveBudget(payload);
    await fetchAll();
    if (res?.summary?.should_play_exceeded_animation) {
      enqueueFrogSlap({
        mode: "budget_exceeded",
        budgetEventId: res.summary.budget_exceeded_event_id || null,
      });
    }
  };

  const handleCreateGoal = async (payload) => {
    await api.createSavingsGoal(payload);
    await fetchAll();
  };

  const handleUpdateGoal = async (goalId, payload) => {
    await api.updateSavingsGoal(goalId, payload);
    await fetchAll();
  };

  const handleDeleteGoal = async (goalId) => {
    await api.deleteSavingsGoal(goalId);
    await fetchAll();
  };

  const handleMarkNotificationRead = async (notificationId) => {
    await api.markNotificationRead(notificationId);
    setNotifications((prev) =>
      prev.map((n) =>
        n.notification_id === notificationId ? { ...n, is_read: true } : n
      )
    );
  };

  const handleMarkAllNotificationsRead = async () => {
    await api.markAllNotificationsRead();
    setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
  };

  const handleMarkAlertRead = async (alertId) => {
    await api.markAlertRead(alertId);
    setAlerts((prev) =>
      prev.map((a) => (a.alert_id === alertId ? { ...a, is_read: true } : a))
    );
  };

  const handleReviewTransactionById = (txId) => {
    const found = transactions.find((t) => t.transaction_id === txId);
    if (found) setActiveManualTx(found);
  };

  const pendingTransactions = transactions.filter(
    (t) => t.categorization_status === "pending"
  );
  const unreadNotifications = notifications.filter((n) => !n.is_read).length;
  const isConnected = syncStatus?.connection_status === "connected";
  const topCategoryEntry = summary?.category_totals
    ? Object.entries(summary.category_totals).sort((a, b) => b[1] - a[1])[0]
    : null;
  const topCategory = topCategoryEntry
    ? { name: topCategoryEntry[0], amount: topCategoryEntry[1] }
    : null;

  return (
    <div className="min-h-screen pb-32">
      <Navbar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        user={user}
        pendingCount={pendingTransactions.length}
        unreadNotifications={unreadNotifications}
        onLogout={onLogout}
      />

      {/* Visible In-App Popup Alerts for real backend notifications */}
      <AlertToast
        toasts={activeToasts}
        onDismiss={dismissToast}
        onReviewTransaction={handleReviewTransactionById}
        onOpenHistory={() => setActiveTab("notifications")}
      />

      {/* Login Animation A: TURRR jumps onto actual navbar logo */}
      <TurrrLoginJump
        active={showLoginJump}
        reducedMotion={reducedMotion}
        onComplete={handleLoginJumpComplete}
      />

      {/* Login Animation B: Floating bottom TURRR greeter */}
      <TurrrFloatingGreeter
        visible={showFloatingGreeter && !showGlassOverlay && activeTab !== "coach"}
        reducedMotion={reducedMotion}
        onOpenChat={() => setActiveTab("coach")}
        onDismiss={() => setShowFloatingGreeter(false)}
      />

      {/* Dramatic Sequenced Angry Red Frog Screen-Slap Overlay (frog stays in original position!) */}
      <BrokenGlassOverlay
        visible={showGlassOverlay}
        triggerMode={overlayTriggerMode}
        debitTx={overlayDebitTx}
        monthlyLimit={summary?.monthly_limit || 0}
        expenses={summary?.expenses || 0}
        exceededBy={summary?.exceeded_by || 0}
        reducedMotion={reducedMotion}
        onStageChange={setRageStage}
        onDismiss={handleDismissGlassOverlay}
        onReplay={() => {
          isOverlayPlayingRef.current = true;
          setShowGlassOverlay(true);
        }}
      />

      {/* Manual Expense Identification Pop-up */}
      <ManualCategoryModal
        transaction={activeManualTx}
        onClose={() => setActiveManualTx(null)}
        onSubmit={handleManualCategorize}
        submitting={categorizing}
      />

      {/* Real Bank/UPI SMS Submission Modal (no dummy presets) */}
      <SmsSimulatorModal
        open={smsOpen}
        onClose={() => setSmsOpen(false)}
        onIngest={handleIngestSms}
      />

      <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6">
        {/* Header & live sync status bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="font-display text-2xl font-extrabold tracking-tight text-slate-900">
              Hi, {user?.name?.split(" ")[0] || "Friend"} 👋
            </h1>
            <div className="mt-1 flex flex-wrap items-center gap-3 text-xs font-medium text-slate-500">
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-bold ${
                  isConnected
                    ? "bg-emerald-100 text-emerald-800"
                    : "bg-slate-200 text-slate-600"
                }`}
              >
                {isConnected ? (
                  <Wifi className="h-3.5 w-3.5" />
                ) : (
                  <WifiOff className="h-3.5 w-3.5" />
                )}
                {isConnected ? "Data Source Connected" : "Data Source Disconnected"}
              </span>
              <span>Last synced: {formatTimestamp(syncStatus?.last_synced_at)}</span>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {pendingTransactions.length > 0 && (
              <button
                type="button"
                onClick={() => setActiveManualTx(pendingTransactions[0])}
                className="inline-flex items-center gap-1.5 rounded-xl border border-amber-300 bg-amber-100 px-3.5 py-2 text-xs font-extrabold text-amber-900 shadow-sm hover:bg-amber-200"
              >
                <HelpCircle className="h-4 w-4" />
                {pendingTransactions.length} Pending
              </button>
            )}
            <button
              type="button"
              onClick={() => setSmsOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-frog-600 px-4 py-2 text-xs font-bold text-white shadow-md shadow-frog-600/20 hover:bg-frog-700"
            >
              <MessageSquarePlus className="h-4 w-4" />
              Connect / Add SMS
            </button>
            <button
              type="button"
              onClick={fetchAll}
              title="Refresh & sync from backend"
              aria-label="Refresh dashboard"
              className="rounded-xl border border-slate-200 bg-white p-2 text-slate-600 hover:bg-slate-50"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            </button>
          </div>
        </div>

        {isOffline && (
          <div
            role="status"
            className="rounded-2xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-xs font-bold text-amber-900"
          >
            You appear to be offline. Pending alerts will appear automatically once you reconnect.
          </div>
        )}

        {error && (
          <div className="rounded-2xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">
            {error}
          </div>
        )}

        {/* Loading state */}
        {loading ? (
          <div className="flex flex-col items-center justify-center rounded-3xl border border-slate-200 bg-white py-20 text-slate-500">
            <span className="animate-bounce text-4xl">🐸</span>
            <p className="mt-3 text-sm font-semibold">Loading your real financial data...</p>
          </div>
        ) : (
          <>
            {/* Honest empty state (no fabricated numbers!) */}
            {activeTab === "dashboard" && transactions.length === 0 && (
              <div
                data-testid="empty-transactions-banner"
                className="flex flex-wrap items-center justify-between gap-4 rounded-3xl border border-dashed border-slate-300 bg-white p-6 shadow-sm"
              >
                <div className="flex items-start gap-3">
                  <Smartphone className="mt-0.5 h-6 w-6 shrink-0 text-frog-600" />
                  <div>
                    <p className="font-display text-sm font-extrabold text-slate-900">
                      {EMPTY_TRANSACTIONS_MESSAGE}
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      Install the Android SMS companion app with SMS permissions, or submit an actual bank/UPI SMS alert via the button on the right.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSmsOpen(true)}
                  className="rounded-xl bg-frog-600 px-4 py-2 text-xs font-bold text-white hover:bg-frog-700"
                >
                  Connect SMS Source
                </button>
              </div>
            )}

            {activeTab === "dashboard" && (
              <>
                <SummaryCards summary={summary} />

                <BudgetFrog
                  summary={summary}
                  rageActive={showGlassOverlay}
                  rageStage={rageStage}
                  reducedMotion={reducedMotion}
                  onToggleReducedMotion={() => setReducedMotion((v) => !v)}
                  onReplayExceeded={() => setShowGlassOverlay(true)}
                  onEditBudget={() => setActiveTab("budget")}
                />

                <SavingsGoals
                  summary={savingsSummary}
                  compact={true}
                  onOpenFull={() => setActiveTab("savings")}
                />

                {pendingTransactions.length > 0 && (
                  <section className="rounded-3xl border border-amber-300 bg-amber-50/80 p-5 shadow-card">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <HelpCircle className="h-5 w-5 text-amber-700" />
                        <h3 className="font-display text-base font-extrabold text-amber-900">
                          Pending Categorization ({pendingTransactions.length})
                        </h3>
                      </div>
                      <p className="text-xs font-medium text-amber-800">
                        Help TURRR identify unknown UPI payments
                      </p>
                    </div>
                    <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                      {pendingTransactions.slice(0, 6).map((tx) => (
                        <div
                          key={tx.transaction_id}
                          className="flex items-center justify-between gap-3 rounded-2xl border border-amber-200 bg-white p-3.5"
                        >
                          <div className="min-w-0">
                            <p className="truncate text-sm font-bold text-slate-900">
                              {tx.merchant}
                            </p>
                            <p className="text-xs text-slate-500">
                              {formatShortDate(tx.date)} • {formatINR(tx.amount, true)}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => setActiveManualTx(tx)}
                            className="shrink-0 rounded-xl bg-amber-500 px-3 py-1.5 text-xs font-bold text-white hover:bg-amber-600"
                          >
                            Identify
                          </button>
                        </div>
                      ))}
                    </div>
                  </section>
                )}

                <SpendingCharts
                  categoryData={categoryData}
                  monthlyData={monthlyData}
                  trendData={trendData}
                />

                <BankCharges data={bankChargesData} />

                <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                  <AlertsPanel
                    alerts={alerts}
                    onMarkRead={handleMarkAlertRead}
                    onReviewTransaction={handleReviewTransactionById}
                  />
                  <RecurringExpenses items={recurringData} />
                </div>
              </>
            )}

            {activeTab === "transactions" && (
              <TransactionList
                transactions={transactions}
                compact={false}
                onEditCategory={(tx) => setActiveManualTx(tx)}
                onDelete={handleDeleteTransaction}
              />
            )}

            {activeTab === "budget" && (
              <div className="space-y-6">
                <BudgetFrog
                  summary={summary}
                  rageActive={showGlassOverlay}
                  rageStage={rageStage}
                  reducedMotion={reducedMotion}
                  onToggleReducedMotion={() => setReducedMotion((v) => !v)}
                  onReplayExceeded={() => setShowGlassOverlay(true)}
                />
                <BudgetSettings summary={summary} onSaveBudget={handleSaveBudget} />
              </div>
            )}

            {activeTab === "savings" && (
              <SavingsGoals
                summary={savingsSummary}
                compact={false}
                onCreate={handleCreateGoal}
                onUpdate={handleUpdateGoal}
                onDelete={handleDeleteGoal}
              />
            )}

            {activeTab === "notifications" && (
              <NotificationCenter
                notifications={notifications}
                onMarkRead={handleMarkNotificationRead}
                onMarkAllRead={handleMarkAllNotificationsRead}
                onRefresh={fetchAll}
                onReviewTransaction={handleReviewTransactionById}
              />
            )}

            {activeTab === "coach" && <AICoach />}

            {activeTab === "profile" && (
              <section className="mx-auto max-w-2xl space-y-5">
                <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-card">
                  <h2 className="font-display text-lg font-extrabold text-slate-900">
                    Profile & Account
                  </h2>
                  <div className="mt-4 space-y-2 text-sm text-slate-700">
                    <p><strong>Name:</strong> {user?.name}</p>
                    <p><strong>Email:</strong> {user?.email}</p>
                    <p><strong>Member since:</strong> {formatShortDate(user?.created_at)}</p>
                    <p>
                      <strong>Database Mode:</strong>{" "}
                      <span className="rounded-md bg-slate-100 px-2 py-0.5 text-xs font-bold">
                        {syncStatus?.database_mode || "—"}
                      </span>
                    </p>
                    <p>
                      <strong>TURRR AI (Groq):</strong>{" "}
                      <span
                        className={`rounded-md px-2 py-0.5 text-xs font-bold ${
                          syncStatus?.ai_configured
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-amber-100 text-amber-800"
                        }`}
                      >
                        {syncStatus?.ai_configured ? "Configured" : "Not configured"}
                      </span>
                    </p>
                  </div>
                </div>

                <div className="rounded-3xl border border-emerald-200 bg-emerald-50/60 p-6">
                  <div className="flex items-start gap-3">
                    <Smartphone className="mt-0.5 h-6 w-6 text-frog-700" />
                    <div>
                      <h3 className="font-display text-base font-extrabold text-slate-900">
                        Android SMS Companion App
                      </h3>
                      <p className="mt-1 text-xs leading-relaxed text-slate-600">
                        A web browser cannot read your phone&apos;s SMS inbox directly. Install the included Kotlin companion app (<code className="rounded bg-white px-1">android-companion/</code>), grant SMS read permission, and sign in to automatically sync eligible bank & UPI alerts securely to <code className="rounded bg-white px-1">POST /transactions/ingest</code>.
                      </p>
                    </div>
                  </div>
                </div>

                <div className="rounded-3xl border border-slate-200 bg-white p-6">
                  <div className="flex items-start gap-3">
                    <ShieldCheck className="mt-0.5 h-6 w-6 text-emerald-600" />
                    <div>
                      <h3 className="font-display text-base font-extrabold text-slate-900">
                        Privacy & Security
                      </h3>
                      <p className="mt-1 text-xs leading-relaxed text-slate-600">
                        We never request bank passwords or UPI PINs. Raw SMS OTPs, promotional messages, and full account numbers are discarded or masked (<code className="rounded bg-slate-100 px-1">XX4821</code>) before storage. All API keys stay strictly on the FastAPI backend.
                      </p>
                    </div>
                  </div>
                </div>
              </section>
            )}
          </>
        )}
      </main>
    </div>
  );
}
