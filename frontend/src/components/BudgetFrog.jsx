import { Accessibility, RotateCcw, Sparkles } from "lucide-react";
import { formatINR } from "../lib/format";
import { BudgetProgress } from "./BudgetProgress";
import { FrogMascotSvg } from "./FrogMascotSvg";

const STAGE_META = {
  happy: {
    label: "Happy Frog",
    badge: "bg-emerald-100 text-emerald-800 border-emerald-200",
    surface: "from-emerald-50/90 via-white to-green-50/80 border-emerald-200/80",
  },
  concerned: {
    label: "Concerned Frog",
    badge: "bg-amber-100 text-amber-800 border-amber-200",
    surface: "from-amber-50/70 via-white to-emerald-50/50 border-amber-200/80",
  },
  worried: {
    label: "Worried Frog",
    badge: "bg-orange-100 text-orange-800 border-orange-200",
    surface: "from-orange-50/80 via-white to-amber-50/60 border-orange-200/80",
  },
  angry: {
    label: "Angry Frog",
    badge: "bg-red-100 text-red-800 border-red-300",
    surface: "from-red-50/80 via-white to-orange-50/70 border-red-200",
  },
  exceeded: {
    label: "Budget Exceeded!",
    badge: "bg-red-600 text-white border-red-700",
    surface: "from-red-100/95 via-rose-50/90 to-orange-50/90 border-red-400",
  },
};

export function BudgetFrog({
  summary,
  rageActive = false,
  rageStage = "idle",
  reducedMotion,
  onToggleReducedMotion,
  onReplayExceeded,
  onEditBudget,
}) {
  const baseStage = summary?.frog_stage || "happy";
  const effectiveStage = rageActive ? "exceeded" : baseStage;
  const meta = STAGE_META[effectiveStage] || STAGE_META.happy;
  const percentUsed = Number(summary?.percent_used || 0);
  const monthlyLimit = Number(summary?.monthly_limit || 0);
  const expenses = Number(summary?.expenses || 0);
  const remaining = Number(summary?.remaining_budget || 0);
  const exceededBy = Number(summary?.exceeded_by || 0);
  const message =
    summary?.frog_message || "Ribbit! You're doing great. Keep saving!";

  const isMouthOpen =
    rageActive &&
    (rageStage === "mouth" ||
      rageStage === "tongue_start" ||
      rageStage === "tongue_forward" ||
      rageStage === "impact" ||
      rageStage === "dent" ||
      rageStage === "crack" ||
      rageStage === "settle" ||
      rageStage === "warning");
  const isTongueVisibleInside =
    rageActive &&
    (rageStage === "mouth" ||
      rageStage === "tongue_start" ||
      rageStage === "tongue_forward" ||
      rageStage === "impact" ||
      rageStage === "dent" ||
      rageStage === "crack" ||
      rageStage === "settle" ||
      rageStage === "warning");
  const showSmoke =
    rageActive
      ? rageStage !== "idle"
      : baseStage === "exceeded";
  const intenseSmoke =
    rageActive &&
    (rageStage === "smoke" ||
      rageStage === "mouth" ||
      rageStage === "tongue_start" ||
      rageStage === "tongue_forward" ||
      rageStage === "impact" ||
      rageStage === "dent" ||
      rageStage === "crack");
  // Subtle depth-of-field blur ONLY on the frog behind the glass when focus snaps to the screen surface
  const isBehindGlassFocus =
    rageActive &&
    !reducedMotion &&
    (rageStage === "impact" ||
      rageStage === "dent" ||
      rageStage === "crack" ||
      rageStage === "settle" ||
      rageStage === "warning");

  return (
    <section
      data-testid="budget-frog-card"
      className={`relative overflow-visible rounded-3xl border bg-gradient-to-br ${meta.surface} p-5 shadow-card transition-all duration-300 sm:p-6 ${
        rageActive && !reducedMotion ? "animate-rage-pulse" : ""
      }`}
    >
      <div className="flex flex-col gap-6 lg:flex-row lg:items-center">
        {/* Frog Mascot Column — stays anchored behind the display in its EXACT original position */}
        <div className="flex flex-col items-center justify-center lg:w-52 lg:shrink-0">
          <div
            data-turrr-budget-frog="true"
            data-depth-blur={isBehindGlassFocus ? "true" : "false"}
            className={`relative z-20 transition-[filter] duration-300 ${
              isBehindGlassFocus ? "blur-[2px]" : ""
            }`}
          >
            <FrogMascotSvg
              stage={effectiveStage}
              angryRed={rageActive || baseStage === "exceeded"}
              mouthOpen={isMouthOpen}
              tongueVisibleInside={isTongueVisibleInside}
              tongueOut={baseStage === "exceeded" && !rageActive}
              showSmoke={showSmoke}
              intenseSmoke={intenseSmoke}
              reducedMotion={reducedMotion}
              size={152}
            />
          </div>
          <span
            data-testid="frog-stage-badge"
            className={`mt-2 inline-flex items-center gap-1 rounded-full border px-3 py-1 text-xs font-bold ${meta.badge}`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            {meta.label}
          </span>
        </div>

        {/* Budget Details & Coach Speech Bubble */}
        <div className="flex-1 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="relative max-w-xl rounded-2xl border border-slate-200/80 bg-white px-4 py-3 shadow-sm">
              <p className="text-xs font-bold uppercase tracking-wider text-frog-700">
                TURRR Says
              </p>
              <p
                data-testid="frog-message"
                className="mt-0.5 text-sm font-semibold text-slate-800 sm:text-base"
              >
                &ldquo;{message}&rdquo;
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onToggleReducedMotion}
                aria-pressed={reducedMotion}
                title="Toggle reduced motion accessibility mode"
                className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                  reducedMotion
                    ? "border-frog-600 bg-frog-50 text-frog-800"
                    : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                }`}
              >
                <Accessibility className="h-3.5 w-3.5" />
                {reducedMotion ? "Reduced Motion On" : "Reduced Motion"}
              </button>

              {onReplayExceeded && (
                <button
                  type="button"
                  onClick={onReplayExceeded}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 bg-red-50 px-3 py-1.5 text-xs font-bold text-red-700 transition hover:bg-red-100"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Replay Crack Alert
                </button>
              )}
            </div>
          </div>

          {/* Numeric stats */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-2xl bg-white/85 p-3 ring-1 ring-slate-200/70">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                Monthly Budget
              </p>
              <p className="tabular-nums mt-0.5 text-lg font-extrabold text-slate-900">
                {summary?.budget_configured === false ? "Not Set" : formatINR(monthlyLimit)}
              </p>
            </div>

            <div className="rounded-2xl bg-white/85 p-3 ring-1 ring-slate-200/70">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                Spent So Far
              </p>
              <p className="tabular-nums mt-0.5 text-lg font-extrabold text-slate-900">
                {formatINR(expenses)}
              </p>
            </div>

            <div className="rounded-2xl bg-white/85 p-3 ring-1 ring-slate-200/70">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                {exceededBy > 0 ? "Exceeded By" : "Remaining"}
              </p>
              <p
                className={`tabular-nums mt-0.5 text-lg font-extrabold ${
                  exceededBy > 0 ? "text-red-600" : "text-emerald-700"
                }`}
              >
                {formatINR(exceededBy > 0 ? exceededBy : remaining)}
              </p>
            </div>

            <div className="rounded-2xl bg-white/85 p-3 ring-1 ring-slate-200/70">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                Budget Used
              </p>
              <p
                data-testid="budget-percent-used"
                className={`tabular-nums mt-0.5 text-lg font-extrabold ${
                  exceededBy > 0
                    ? "text-red-600"
                    : percentUsed >= 75
                    ? "text-orange-600"
                    : "text-emerald-700"
                }`}
              >
                {percentUsed.toFixed(1)}%
              </p>
            </div>
          </div>

          <div className="space-y-2">
            <BudgetProgress
              percentUsed={percentUsed}
              thresholds={summary?.alert_thresholds || [50, 75, 90, 100]}
            />
            {onEditBudget && (
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={onEditBudget}
                  className="text-xs font-bold text-frog-700 underline-offset-2 hover:underline"
                >
                  Adjust monthly budget & thresholds →
                </button>
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
