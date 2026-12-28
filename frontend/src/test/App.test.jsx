import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { AlertToast } from "../components/AlertToast";
import { BrokenGlassOverlay } from "../components/BrokenGlassOverlay";
import { BudgetFrog } from "../components/BudgetFrog";
import { ManualCategoryModal } from "../components/ManualCategoryModal";
import { SavingsGoals } from "../components/SavingsGoals";
import { TurrrFloatingGreeter } from "../components/TurrrFloatingGreeter";
import { TurrrLoginJump } from "../components/TurrrLoginJump";
import { cleanChatText } from "../lib/format";

const baseSummary = {
  budget_configured: true,
  monthly_limit: 10000,
  expenses: 3000,
  remaining_budget: 7000,
  exceeded_by: 0,
  percent_used: 30,
  frog_stage: "happy",
  frog_message: "Ribbit! You're doing great. Keep saving!",
  alert_thresholds: [50, 75, 90, 100],
};

afterEach(() => {
  vi.useRealTimers();
});

describe("BudgetFrog component", () => {
  it("renders all 5 TURRR frog states and unconfigured budget honestly", () => {
    const { rerender } = render(
      <BudgetFrog
        summary={{ ...baseSummary, budget_configured: false, monthly_limit: 0 }}
        reducedMotion={false}
        onToggleReducedMotion={vi.fn()}
      />
    );
    expect(screen.getByText("TURRR Says")).toBeInTheDocument();
    expect(screen.getByText("Not Set")).toBeInTheDocument();

    const stages = [
      { stage: "happy", pct: 25, label: "Happy Frog" },
      { stage: "concerned", pct: 60, label: "Concerned Frog" },
      { stage: "worried", pct: 80, label: "Worried Frog" },
      { stage: "angry", pct: 95, label: "Angry Frog" },
      { stage: "exceeded", pct: 112, label: "Budget Exceeded!" },
    ];

    stages.forEach(({ stage, pct, label }) => {
      rerender(
        <BudgetFrog
          summary={{ ...baseSummary, frog_stage: stage, percent_used: pct }}
          reducedMotion={false}
          onToggleReducedMotion={vi.fn()}
        />
      );
      expect(screen.getByTestId("frog-stage-badge")).toHaveTextContent(label);
    });
  });
});

describe("ManualCategoryModal", () => {
  const sampleTx = {
    transaction_id: "tx-123",
    merchant: "ramesh.k@okaxis",
    amount: 420,
    date: "2026-12-20T12:00:00Z",
    bank_name: "HDFC Bank",
    description: "Paid to ramesh.k@okaxis via UPI",
    category: "Others / Unknown",
  };

  it("displays exactly four options and validates Others custom reason", () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    render(
      <ManualCategoryModal
        transaction={sampleTx}
        onClose={vi.fn()}
        onSubmit={onSubmit}
      />
    );

    expect(screen.getByRole("button", { name: "Food" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Travel" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Bills" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Others" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Others" }));
    const reasonInput = screen.getByLabelText("What did you spend on?");
    fireEvent.change(reasonInput, { target: { value: "Birthday gift" } });
    fireEvent.click(screen.getByRole("button", { name: "Confirm Expense" }));
    expect(onSubmit).toHaveBeenCalledWith("tx-123", {
      category: "Others",
      custom_reason: "Birthday gift",
    });
  });
});

describe("BrokenGlassOverlay 3D forward tongue slap & elastic fractures", () => {
  it("runs exact 3D Z-axis sequence ending with settled cracks and Got it! warning", () => {
    vi.useFakeTimers();
    const onDismiss = vi.fn();
    render(
      <>
        <BudgetFrog
          summary={{ ...baseSummary, frog_stage: "exceeded", exceeded_by: 1500, percent_used: 115 }}
          rageActive={true}
          rageStage="impact"
          reducedMotion={false}
          onToggleReducedMotion={vi.fn()}
        />
        <BrokenGlassOverlay
          visible={true}
          monthlyLimit={10000}
          expenses={11500}
          exceededBy={1500}
          reducedMotion={false}
          onDismiss={onDismiss}
        />
      </>
    );

    // Frog stays in place behind the display, turns red, emits smoke, blurs softly on screen focus
    expect(screen.getByRole("img")).toHaveAttribute("data-frog-color", "red");
    expect(screen.getByTestId("frog-smoke-layer")).toBeInTheDocument();
    expect(document.querySelector('[data-turrr-budget-frog="true"]')).toHaveAttribute(
      "data-depth-blur",
      "true"
    );
    expect(document.querySelector('[data-turrr-frog-mouth="true"]')).toBeInTheDocument();

    const dialog = screen.getByRole("alertdialog");
    expect(dialog).toHaveAttribute("data-frog-stays-in-place", "true");

    // 1. Angry red
    expect(dialog).toHaveAttribute("data-animation-stage", "angry");
    expect(screen.queryByTestId("glass-crack-svg")).not.toBeInTheDocument();

    // 2. Smoke
    act(() => { vi.advanceTimersByTime(600); });
    expect(dialog).toHaveAttribute("data-animation-stage", "smoke");

    // 3. Mouth opens widely
    act(() => { vi.advanceTimersByTime(600); });
    expect(dialog).toHaveAttribute("data-animation-stage", "mouth");
    expect(screen.queryByTestId("glass-crack-svg")).not.toBeInTheDocument();

    // 4. Tiny thin pink tongue starts inside mouth
    act(() => { vi.advanceTimersByTime(400); });
    expect(dialog).toHaveAttribute("data-animation-stage", "tongue_start");
    expect(Number(dialog.getAttribute("data-tongue-z-progress"))).toBeLessThan(0.15);
    expect(screen.getByTestId("giant-tongue-svg")).toHaveAttribute("data-projection", "3d-z-axis");

    // 5. Forward 3D Z-axis tongue rush toward camera
    act(() => { vi.advanceTimersByTime(400); });
    expect(dialog).toHaveAttribute("data-animation-stage", "tongue_forward");
    expect(screen.queryByTestId("glass-crack-svg")).not.toBeInTheDocument();

    // 6. Impact against display glass -> NO cracks yet!
    act(() => { vi.advanceTimersByTime(900); });
    expect(dialog).toHaveAttribute("data-animation-stage", "impact");
    expect(Number(dialog.getAttribute("data-tongue-z-progress"))).toBe(1);
    expect(screen.getByTestId("tongue-tip")).toBeInTheDocument();
    expect(screen.getByTestId("tongue-impact-flash")).toBeInTheDocument();
    expect(screen.queryByTestId("glass-crack-svg")).not.toBeInTheDocument();

    // 7. Inward elastic dent & shake
    act(() => { vi.advanceTimersByTime(320); });
    expect(dialog).toHaveAttribute("data-animation-stage", "dent");
    expect(screen.getByTestId("elastic-dent")).toBeInTheDocument();
    expect(screen.queryByTestId("glass-crack-svg")).not.toBeInTheDocument();

    // 8. Realistic shattered-glass cracks spread outward
    act(() => { vi.advanceTimersByTime(320); });
    expect(dialog).toHaveAttribute("data-animation-stage", "crack");
    expect(screen.getByTestId("glass-crack-svg")).toHaveAttribute("data-fracture-style", "shattered-glass");

    // 9. Cracks settle cleanly
    act(() => { vi.advanceTimersByTime(640); });
    expect(dialog).toHaveAttribute("data-animation-stage", "settle");

    // 10. Final warning card with real amounts and "Got it!" dismiss button
    act(() => { vi.advanceTimersByTime(360); });
    expect(dialog).toHaveAttribute("data-animation-stage", "warning");
    expect(screen.getByText("OH NO! YOU HAVE EXCEEDED YOUR MONTHLY BUDGET!")).toBeInTheDocument();
    expect(screen.getByText("Monthly Budget:")).toBeInTheDocument();
    expect(screen.getByText("Monthly Spending:")).toBeInTheDocument();
    expect(screen.getByText("Amount Exceeded:")).toBeInTheDocument();
    expect(screen.getByText("₹1,500.00")).toBeInTheDocument();
    expect(screen.getByText("₹11,500")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Got it!" }));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });

  it("adapts 3D impact point cleanly on mobile viewport width", () => {
    vi.useFakeTimers();
    const prevWidth = window.innerWidth;
    Object.defineProperty(window, "innerWidth", { writable: true, configurable: true, value: 390 });
    render(
      <BrokenGlassOverlay
        visible={true}
        monthlyLimit={5000}
        expenses={6200}
        exceededBy={1200}
        reducedMotion={false}
        onDismiss={vi.fn()}
      />
    );
    const dialog = screen.getByRole("alertdialog");
    const impactAttr = dialog.getAttribute("data-impact-point") || "0,0";
    const impactX = Number(impactAttr.split(",")[0]);
    expect(impactX).toBeGreaterThan(200);
    expect(impactX).toBeLessThan(390);
    Object.defineProperty(window, "innerWidth", { writable: true, configurable: true, value: prevWidth });
  });
});

describe("cleanChatText formatter & AlertToast", () => {
  it("strips raw markdown asterisks and headings cleanly", () => {
    const out = cleanChatText("## Summary\nYou spent **₹800** on *Food*.\n* Swiggy: ₹500");
    expect(out).not.toContain("**");
    expect(out).not.toContain("##");
    expect(out).toContain("You spent ₹800 on Food.");
    expect(out).toContain("• Swiggy: ₹500");
  });

  it("renders visible alert popup toasts with timestamp and allows dismissing", () => {
    const onDismiss = vi.fn();
    render(
      <AlertToast
        toasts={[
          {
            notification_id: "n-1",
            notification_type: "bank_charge",
            title: "Bank Charge Detected",
            message: "₹23.60 SMS fee deducted.",
            severity: "warning",
            created_at: "2026-12-24T08:30:00Z",
          },
        ]}
        onDismiss={onDismiss}
      />
    );
    expect(screen.getByRole("alert")).toHaveTextContent("Bank Charge Detected");
    expect(screen.getByRole("alert")).toHaveTextContent("24 Dec");
    fireEvent.click(screen.getByRole("button", { name: "Dismiss alert" }));
    expect(onDismiss).toHaveBeenCalledWith("n-1");
  });

  it("plays debit screen-slap mode and auto-returns to dashboard", () => {
    vi.useFakeTimers();
    const onDismiss = vi.fn();
    render(
      <BrokenGlassOverlay
        visible={true}
        triggerMode="debit"
        debitTx={{
          transaction_id: "tx-debit-1",
          merchant: "Swiggy",
          category: "Food",
          amount: 250,
        }}
        reducedMotion={true}
        onDismiss={onDismiss}
      />
    );
    expect(screen.getByText("RIBBIT! NEW DEBIT RECORDED!")).toBeInTheDocument();
    expect(screen.getByText("Swiggy")).toBeInTheDocument();
    act(() => { vi.advanceTimersByTime(1850); });
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });
});

describe("TURRR Login Jump & Floating Greeter", () => {
  it("shows Ribbit welcome back after login jump", () => {
    render(<TurrrLoginJump active={true} reducedMotion={true} onComplete={vi.fn()} />);
    expect(screen.getByText(/Ribbit! Welcome back!/i)).toBeInTheDocument();
  });

  it("hops in a smooth wave across intermediate waypoints with crouch/hop/land phases", () => {
    vi.useFakeTimers();
    render(
      <TurrrFloatingGreeter
        visible={true}
        reducedMotion={false}
        onOpenChat={vi.fn()}
        onDismiss={vi.fn()}
      />
    );
    const greeter = screen.getByTestId("turrr-floating-greeter");
    expect(greeter).toHaveAttribute("data-waypoint-index", "0");
    expect(greeter).toHaveAttribute("data-hop-phase", "idle");

    // Pre-jump crouch
    act(() => { vi.advanceTimersByTime(970); });
    expect(greeter).toHaveAttribute("data-hop-phase", "crouch");

    // Mid-air hop to waypoint 1
    act(() => { vi.advanceTimersByTime(250); });
    expect(greeter).toHaveAttribute("data-hop-phase", "hop");
    expect(greeter).toHaveAttribute("data-waypoint-index", "1");

    // Landing squash
    act(() => { vi.advanceTimersByTime(800); });
    expect(greeter).toHaveAttribute("data-hop-phase", "land");

    // Next cycle advances smoothly to waypoint 2
    act(() => { vi.advanceTimersByTime(360 + 970 + 250); });
    expect(greeter).toHaveAttribute("data-waypoint-index", "2");
  });

  it("renders floating TURRR greeting and allows dismissing", () => {
    const onDismiss = vi.fn();
    render(
      <TurrrFloatingGreeter
        visible={true}
        reducedMotion={true}
        onOpenChat={vi.fn()}
        onDismiss={onDismiss}
      />
    );
    expect(screen.getByText(/Hi! I'M TURRR/i)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Minimize TURRR" }));
    expect(onDismiss).toHaveBeenCalledTimes(1);
  });
});

describe("SavingsGoals component", () => {
  it("clearly separates confirmed saved vs estimated savings and shows status message", () => {
    render(
      <SavingsGoals
        summary={{
          total_monthly_target: 5000,
          confirmed_saved_this_month: 2000,
          estimated_monthly_savings: 3500,
          remaining_to_save: 3000,
          percent_completed: 40,
          status_code: "falling_behind",
          status_message: "Your savings goal is falling behind. You still need to save ₹3,000.00 this month.",
          goals: [
            {
              goal_id: "g-1",
              goal_name: "Emergency Fund",
              target_amount: 50000,
              monthly_target: 5000,
              amount_saved: 10000,
              progress_percent: 20,
              remaining_amount: 40000,
              status: "active",
            },
          ],
        }}
        compact={true}
      />
    );

    expect(screen.getByText("My Savings Goals")).toBeInTheDocument();
    expect(screen.getByText("Confirmed Saved (Month)")).toBeInTheDocument();
    expect(screen.getByText("Estimated Savings*")).toBeInTheDocument();
    expect(screen.getByText(/falling behind/i)).toBeInTheDocument();
    expect(screen.getByText("Emergency Fund")).toBeInTheDocument();
  });
});
