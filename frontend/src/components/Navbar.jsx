import { useState } from "react";
import {
  Bell,
  Bot,
  LayoutDashboard,
  ListOrdered,
  LogOut,
  Menu,
  PiggyBank,
  Target,
  User,
  X,
} from "lucide-react";

const NAV_ITEMS = [
  { id: "dashboard", label: "Dashboard", icon: LayoutDashboard },
  { id: "transactions", label: "Transactions", icon: ListOrdered },
  { id: "budget", label: "Budget", icon: PiggyBank },
  { id: "savings", label: "Savings", icon: Target },
  { id: "notifications", label: "Alerts", icon: Bell },
  { id: "coach", label: "TURRR", icon: Bot },
  { id: "profile", label: "Profile", icon: User },
];

export function Navbar({
  activeTab,
  onSelectTab,
  user,
  pendingCount = 0,
  unreadNotifications = 0,
  onLogout,
}) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleSelect = (id) => {
    onSelectTab(id);
    setMobileOpen(false);
  };

  return (
    <header className="sticky top-0 z-40 border-b border-emerald-100/90 bg-white/90 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6">
        {/* Brand with data-turrr-logo landing target for login jump animation */}
        <button
          type="button"
          onClick={() => handleSelect("dashboard")}
          className="flex items-center gap-2.5 text-left"
        >
          <span
            data-turrr-logo
            className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-br from-frog-400 to-frog-600 text-xl shadow-md shadow-frog-600/20"
          >
            🐸
          </span>
          <div>
            <span className="block font-display text-base font-extrabold leading-none text-slate-900">
              TURRR
            </span>
            <span className="text-[11px] font-semibold text-frog-700">
              AI Expense Coach
            </span>
          </div>
        </button>

        {/* Desktop nav */}
        <nav className="hidden items-center gap-1 lg:flex" aria-label="Main Navigation">
          {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
            const active = activeTab === id;
            const badge =
              id === "transactions"
                ? pendingCount
                : id === "notifications"
                ? unreadNotifications
                : 0;
            return (
              <button
                key={id}
                type="button"
                onClick={() => handleSelect(id)}
                className={`relative inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold transition xl:px-3.5 xl:text-sm ${
                  active
                    ? "bg-frog-50 text-frog-800 ring-1 ring-frog-200"
                    : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                }`}
              >
                <Icon className="h-4 w-4" />
                {label}
                {badge > 0 && (
                  <span
                    className={`ml-0.5 inline-flex h-5 min-w-[20px] items-center justify-center rounded-full px-1.5 text-[10px] font-extrabold text-white ${
                      id === "notifications" ? "bg-red-500" : "bg-amber-500"
                    }`}
                  >
                    {badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Right actions */}
        <div className="hidden items-center gap-3 lg:flex">
          <div className="text-right leading-tight">
            <p className="text-xs font-bold text-slate-800">{user?.name || "User"}</p>
            <p className="text-[11px] text-slate-500">{user?.email || ""}</p>
          </div>
          <button
            type="button"
            onClick={onLogout}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-xs font-bold text-slate-700 transition hover:border-red-200 hover:bg-red-50 hover:text-red-700"
          >
            <LogOut className="h-3.5 w-3.5" />
            Logout
          </button>
        </div>

        {/* Mobile menu button */}
        <button
          type="button"
          onClick={() => setMobileOpen((o) => !o)}
          aria-label="Toggle menu"
          className="rounded-xl p-2 text-slate-700 hover:bg-slate-100 lg:hidden"
        >
          {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>

      {/* Mobile drawer */}
      {mobileOpen && (
        <div className="border-t border-slate-100 bg-white px-4 pb-4 pt-2 shadow-lg lg:hidden">
          <div className="space-y-1">
            {NAV_ITEMS.map(({ id, label, icon: Icon }) => {
              const active = activeTab === id;
              const badge =
                id === "transactions"
                  ? pendingCount
                  : id === "notifications"
                  ? unreadNotifications
                  : 0;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => handleSelect(id)}
                  className={`flex w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-sm font-semibold ${
                    active ? "bg-frog-50 text-frog-800" : "text-slate-700"
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <Icon className="h-4 w-4" />
                    {label}
                  </span>
                  {badge > 0 && (
                    <span className="rounded-full bg-amber-500 px-2 py-0.5 text-[10px] font-extrabold text-white">
                      {badge}
                    </span>
                  )}
                </button>
              );
            })}
            <button
              type="button"
              onClick={onLogout}
              className="mt-2 flex w-full items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-3.5 py-2.5 text-sm font-bold text-red-700"
            >
              <LogOut className="h-4 w-4" />
              Logout
            </button>
          </div>
        </div>
      )}
    </header>
  );
}
