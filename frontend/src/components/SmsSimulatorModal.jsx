import { useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { MessageSquarePlus, Send, Smartphone, X } from "lucide-react";

/**
 * Manual real bank/UPI SMS submission modal (zero dummy presets or sample data).
 * Uses the exact same POST /transactions/ingest endpoint used by the Android SMS companion app.
 */
export function SmsSimulatorModal({ open, onClose, onIngest }) {
  const [sender, setSender] = useState("");
  const [smsText, setSmsText] = useState("");
  const [loading, setLoading] = useState(false);
  const [feedback, setFeedback] = useState(null);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!smsText.trim()) return;
    setLoading(true);
    setFeedback(null);
    try {
      const res = await onIngest({
        sender: sender.trim() || undefined,
        sms_text: smsText.trim(),
        source: "manual_sms",
      });
      setFeedback({
        type: res.status === "created" ? "success" : "info",
        text: res.message,
      });
      if (res.status === "created") {
        setSmsText("");
        setSender("");
      }
    } catch (err) {
      setFeedback({ type: "error", text: err.message });
    } finally {
      setLoading(false);
    }
  };

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          role="dialog"
          aria-modal="true"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-sm"
        >
          <motion.div
            initial={{ scale: 0.94, y: 12, opacity: 0 }}
            animate={{ scale: 1, y: 0, opacity: 1 }}
            exit={{ scale: 0.95, y: 10, opacity: 0 }}
            className="w-full max-w-lg rounded-3xl border border-emerald-100 bg-white p-6 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <span className="rounded-2xl bg-frog-100 p-2 text-frog-700">
                  <MessageSquarePlus className="h-5 w-5" />
                </span>
                <div>
                  <h3 className="font-display text-lg font-extrabold text-slate-900">
                    Connect / Submit Real Bank SMS
                  </h3>
                  <p className="text-xs text-slate-500">
                    Uses the same <code className="rounded bg-slate-100 px-1">/transactions/ingest</code> API as the Android app
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="rounded-xl p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 flex items-start gap-2 rounded-2xl border border-emerald-100 bg-emerald-50/70 p-3 text-xs text-emerald-900">
              <Smartphone className="mt-0.5 h-4 w-4 shrink-0 text-frog-700" />
              <p>
                A web browser cannot read your phone&apos;s SMS inbox directly. For automatic syncing, install the Android companion app and grant SMS permission — or paste an actual bank/UPI SMS alert below.
              </p>
            </div>

            <form onSubmit={handleSubmit} className="mt-4 space-y-3">
              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  SMS Sender ID (optional)
                </label>
                <input
                  type="text"
                  value={sender}
                  onChange={(e) => setSender(e.target.value)}
                  placeholder="e.g., HDFCBK, ICICIB, AXISBK, SBIINB"
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm outline-none focus:border-frog-600 focus:ring-2 focus:ring-frog-200"
                />
              </div>

              <div>
                <label className="mb-1 block text-xs font-bold text-slate-700">
                  Actual Bank / UPI SMS Alert
                </label>
                <textarea
                  rows={3}
                  value={smsText}
                  onChange={(e) => setSmsText(e.target.value)}
                  placeholder="Paste your bank or UPI transaction SMS here..."
                  className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm outline-none focus:border-frog-600 focus:ring-2 focus:ring-frog-200"
                />
              </div>

              {feedback && (
                <p
                  className={`rounded-xl px-3 py-2 text-xs font-semibold ${
                    feedback.type === "success"
                      ? "bg-emerald-50 text-emerald-800"
                      : feedback.type === "error"
                      ? "bg-red-50 text-red-700"
                      : "bg-sky-50 text-sky-800"
                  }`}
                >
                  {feedback.text}
                </p>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-600"
                >
                  Close
                </button>
                <button
                  type="submit"
                  disabled={loading || !smsText.trim()}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-frog-600 px-5 py-2 text-sm font-bold text-white shadow-md shadow-frog-600/20 transition hover:bg-frog-700 disabled:opacity-60"
                >
                  <Send className="h-4 w-4" />
                  {loading ? "Processing..." : "Process SMS"}
                </button>
              </div>
            </form>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
