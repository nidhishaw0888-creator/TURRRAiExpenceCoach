export function BudgetProgress({ percentUsed = 0, thresholds = [50, 75, 90, 100] }) {
  const clamped = Math.min(100, Math.max(0, Number(percentUsed || 0)));

  let barClass = "from-emerald-400 to-green-600";
  if (percentUsed >= 100) {
    barClass = "from-red-500 via-red-600 to-rose-700";
  } else if (percentUsed >= 90) {
    barClass = "from-orange-500 to-red-600";
  } else if (percentUsed >= 75) {
    barClass = "from-amber-400 to-orange-500";
  } else if (percentUsed >= 50) {
    barClass = "from-lime-400 to-amber-400";
  }

  return (
    <div className="w-full">
      <div className="relative h-4 w-full overflow-hidden rounded-full bg-slate-200/80 shadow-inner">
        <div
          data-testid="budget-progress-bar"
          className={`h-full rounded-full bg-gradient-to-r ${barClass} transition-all duration-700 ease-out`}
          style={{ width: `${clamped}%` }}
        />
        {/* Threshold markers */}
        {thresholds
          .filter((t) => t > 0 && t < 100)
          .map((t) => (
            <div
              key={t}
              title={`${t}% threshold`}
              className="absolute top-0 h-full w-0.5 bg-white/80"
              style={{ left: `${t}%` }}
            />
          ))}
      </div>
      <div className="mt-1.5 flex justify-between text-[11px] font-medium text-slate-500 tabular-nums">
        <span>0%</span>
        <span>50%</span>
        <span>75%</span>
        <span>90%</span>
        <span>100%</span>
      </div>
    </div>
  );
}
