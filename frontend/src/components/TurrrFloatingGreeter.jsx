import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { MessageCircle, X } from "lucide-react";
import { FrogMascotSvg } from "./FrogMascotSvg";

const GREETING_MESSAGES = [
  "Hi! I'M TURRR 🐸",
  "Let's check your expenses!",
  "Ready to save some money?",
  "Don't forget your savings goal!",
  "Let's stay within budget!",
];

// 6 intermediate horizontal waypoints (% across safe bottom viewport track)
const WAYPOINTS = [3, 19, 35, 51, 67, 83];

/**
 * Bottom dashboard frog mascot with a continuous, smooth wave-like hopping loop:
 * Crouch/bend -> curved upward arc -> apex -> gradual descend -> landing squash
 * -> gentle stretch -> short pause -> next intermediate waypoint.
 * Independent of the BudgetFrog angry-red exceeded animation.
 */
export function TurrrFloatingGreeter({
  visible,
  reducedMotion = false,
  onOpenChat,
  onDismiss,
}) {
  const [stepIdx, setStepIdx] = useState(0);
  const [direction, setDirection] = useState(1); // 1 = left→right, -1 = right→left
  const [phase, setPhase] = useState("idle"); // idle | crouch | hop | land
  const [msgIdx, setMsgIdx] = useState(0);
  const [minimized, setMinimized] = useState(false);

  useEffect(() => {
    if (!visible || minimized || reducedMotion) return undefined;

    let cancelled = false;
    const timers = [];

    const wait = (ms, fn) => {
      const id = setTimeout(() => {
        if (!cancelled) fn();
      }, ms);
      timers.push(id);
    };

    const runCycle = (currentIdx, currentDir) => {
      // Short natural pause between hops
      setPhase("idle");
      wait(950, () => {
        // Subtle pre-jump crouch/bend
        setPhase("crouch");
        wait(220, () => {
          let nextDir = currentDir;
          let nextIdx = currentIdx + currentDir;
          if (nextIdx >= WAYPOINTS.length) {
            nextDir = -1;
            nextIdx = WAYPOINTS.length - 2;
          } else if (nextIdx < 0) {
            nextDir = 1;
            nextIdx = 1;
          }

          setDirection(nextDir);
          setStepIdx(nextIdx);
          setPhase("hop");

          // Curved arc airtime
          wait(780, () => {
            // Landing squash & subtle rebound stretch
            setPhase("land");
            if (nextIdx === 0 || nextIdx === WAYPOINTS.length - 1 || nextIdx === 3) {
              setMsgIdx((prev) => (prev + 1) % GREETING_MESSAGES.length);
            }
            wait(340, () => {
              runCycle(nextIdx, nextDir);
            });
          });
        });
      });
    };

    runCycle(0, 1);

    return () => {
      cancelled = true;
      timers.forEach(clearTimeout);
    };
  }, [visible, minimized, reducedMotion]);

  if (!visible) return null;

  if (minimized) {
    return (
      <button
        type="button"
        onClick={() => setMinimized(false)}
        aria-label="Restore TURRR greeting"
        className="fixed bottom-4 right-4 z-30 flex h-12 w-12 items-center justify-center rounded-full border-2 border-frog-400 bg-white text-2xl shadow-lg transition hover:scale-105"
      >
        🐸
      </button>
    );
  }

  const targetLeftPct = reducedMotion ? WAYPOINTS[WAYPOINTS.length - 1] : WAYPOINTS[stepIdx];
  const isNearRightEdge = targetLeftPct >= 58;

  const bodyMotion = reducedMotion
    ? { y: 0, scaleX: 1, scaleY: 1, rotate: 0 }
    : phase === "crouch"
    ? { y: 6, scaleX: 1.18, scaleY: 0.78, rotate: direction > 0 ? 4 : -4 }
    : phase === "hop"
    ? {
        y: [6, -24, -56, -62, -38, -10, 0],
        scaleX: [0.84, 0.88, 0.94, 0.96, 0.9, 0.95, 1],
        scaleY: [1.22, 1.16, 1.08, 1.04, 1.12, 1.06, 1],
        rotate: direction > 0 ? [8, 5, 0, -4, -6, -2, 0] : [-8, -5, 0, 4, 6, 2, 0],
      }
    : phase === "land"
    ? {
        y: [0, 5, -4, 0],
        scaleX: [1.22, 1.18, 0.94, 1],
        scaleY: [0.76, 0.8, 1.08, 1],
        rotate: 0,
      }
    : {
        y: [0, -2, 0],
        scaleX: 1,
        scaleY: 1,
        rotate: 0,
      };

  const bodyTransition =
    phase === "hop"
      ? { duration: 0.78, times: [0, 0.16, 0.36, 0.5, 0.7, 0.88, 1], ease: "easeInOut" }
      : phase === "land"
      ? { duration: 0.34, times: [0, 0.35, 0.72, 1], ease: "easeOut" }
      : phase === "crouch"
      ? { duration: 0.2, ease: "easeIn" }
      : { duration: 0.95, ease: "easeInOut" };

  return (
    <div
      data-testid="turrr-floating-greeter"
      data-waypoint-index={stepIdx}
      data-hop-phase={phase}
      data-direction={direction > 0 ? "right" : "left"}
      className="pointer-events-none fixed inset-x-0 bottom-1.5 z-30 h-32 overflow-hidden px-2 sm:px-4"
    >
      <motion.div
        animate={{ left: `${targetLeftPct}%` }}
        transition={
          reducedMotion
            ? { duration: 0.1 }
            : phase === "hop"
            ? { duration: 0.78, ease: [0.25, 0.46, 0.45, 0.94] }
            : { duration: 0.18 }
        }
        style={{ position: "absolute", bottom: "4px" }}
        className="pointer-events-auto flex flex-col items-center"
      >
        {/* Friendly speech bubble kept safely inside screen edges */}
        <div
          className={`mb-0.5 flex ${
            isNearRightEdge ? "justify-end -translate-x-10" : "justify-start translate-x-6"
          }`}
        >
          <AnimatePresence mode="wait">
            <motion.div
              key={msgIdx}
              initial={{ opacity: 0, y: 5, scale: 0.92 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -4, scale: 0.92 }}
              transition={{ duration: 0.2 }}
              className="flex max-w-[185px] items-center gap-1.5 rounded-2xl border-2 border-frog-300 bg-white/95 px-2.5 py-1.5 shadow-lg backdrop-blur sm:max-w-[200px] sm:px-3"
            >
              <button
                type="button"
                onClick={onOpenChat}
                className="text-left text-[11px] font-extrabold leading-tight text-slate-800 hover:text-frog-700"
              >
                {GREETING_MESSAGES[msgIdx]}
                <span className="mt-0.5 flex items-center gap-1 text-[10px] font-semibold text-frog-600">
                  <MessageCircle className="h-2.5 w-2.5" />
                  Chat with TURRR
                </span>
              </button>
              <button
                type="button"
                onClick={() => (onDismiss ? onDismiss() : setMinimized(true))}
                aria-label="Minimize TURRR"
                className="rounded-md p-0.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              >
                <X className="h-3 w-3" />
              </button>
            </motion.div>
          </AnimatePresence>
        </div>

        {/* Ground shadow shrinks during jump apex */}
        <div className="relative flex flex-col items-center">
          <motion.button
            type="button"
            onClick={onOpenChat}
            aria-label="Open TURRR chat"
            animate={bodyMotion}
            transition={bodyTransition}
            style={{ transformOrigin: "bottom center" }}
            className="cursor-pointer focus:outline-none"
          >
            <div
              style={{
                transform: direction < 0 ? "scaleX(-1)" : "scaleX(1)",
                transition: "transform 0.18s ease",
              }}
            >
              <FrogMascotSvg stage="happy" reducedMotion={true} size={58} />
            </div>
          </motion.button>
          <motion.div
            animate={
              reducedMotion
                ? { scaleX: 1, opacity: 0.18 }
                : phase === "hop"
                ? { scaleX: [1, 0.5, 0.42, 0.65, 1], opacity: [0.22, 0.08, 0.06, 0.12, 0.22] }
                : phase === "crouch" || phase === "land"
                ? { scaleX: 1.25, opacity: 0.28 }
                : { scaleX: 1, opacity: 0.18 }
            }
            transition={{ duration: phase === "hop" ? 0.78 : 0.25 }}
            className="-mt-1.5 h-2 w-10 rounded-full bg-emerald-900"
          />
        </div>
      </motion.div>
    </div>
  );
}
