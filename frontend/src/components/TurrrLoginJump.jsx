import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { FrogMascotSvg } from "./FrogMascotSvg";

/**
 * Login Welcome Animation A:
 * After successful login, TURRR enters from the bottom-right corner, arcs across
 * the screen, and lands dead-center on the actual rendered logo ([data-turrr-logo])
 * with a playful bounce and "Ribbit! Welcome back!" greeting.
 */
export function TurrrLoginJump({ active, reducedMotion = false, onComplete }) {
  const [target, setTarget] = useState(null);
  const [phase, setPhase] = useState("jumping"); // jumping | landed

  useEffect(() => {
    if (!active) return undefined;

    if (reducedMotion) {
      setPhase("landed");
      const done = setTimeout(() => onComplete && onComplete(), 1100);
      return () => clearTimeout(done);
    }

    // Measure actual navbar logo coordinates dynamically across screen sizes
    const measure = () => {
      const el = document.querySelector("[data-turrr-logo]");
      if (el) {
        const rect = el.getBoundingClientRect();
        setTarget({
          x: rect.left + rect.width / 2 - 40,
          y: rect.top + rect.height / 2 - 40,
        });
      } else {
        setTarget({ x: 36, y: 12 });
      }
    };

    const raf = requestAnimationFrame(measure);
    const landTimer = setTimeout(() => setPhase("landed"), 950);
    const finishTimer = setTimeout(() => onComplete && onComplete(), 2550);

    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(landTimer);
      clearTimeout(finishTimer);
    };
  }, [active, reducedMotion, onComplete]);

  if (!active) return null;

  const vw = typeof window !== "undefined" ? window.innerWidth : 1024;
  const vh = typeof window !== "undefined" ? window.innerHeight : 768;
  const startX = vw - 110;
  const startY = vh - 120;
  const endX = target ? target.x : 40;
  const endY = target ? target.y : 12;
  const midX = (startX + endX) / 2;
  const midY = Math.max(20, Math.min(startY, endY) - 140);

  return (
    <AnimatePresence>
      <motion.div
        data-testid="turrr-login-jump"
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        className="pointer-events-none fixed inset-0 z-[60]"
      >
        <motion.div
          initial={
            reducedMotion
              ? { x: endX, y: endY, scale: 1 }
              : { x: startX, y: startY, scale: 1.25 }
          }
          animate={
            reducedMotion
              ? { x: endX, y: endY, scale: 1 }
              : {
                  x: [startX, midX, endX],
                  y: [startY, midY, endY],
                  scale: [1.25, 1.45, 0.92, 1.12, 1],
                }
          }
          transition={{
            duration: reducedMotion ? 0.2 : 0.95,
            ease: "easeOut",
            times: reducedMotion ? undefined : [0, 0.45, 0.82, 0.92, 1],
          }}
          className="fixed left-0 top-0 flex items-center gap-2"
        >
          <FrogMascotSvg stage="happy" reducedMotion={reducedMotion} size={80} />
          {phase === "landed" && (
            <motion.div
              initial={{ opacity: 0, scale: 0.7, x: -8 }}
              animate={{ opacity: 1, scale: 1, x: 0 }}
              transition={{ type: "spring", stiffness: 420, damping: 20 }}
              className="whitespace-nowrap rounded-2xl border-2 border-frog-400 bg-white px-4 py-2 text-sm font-extrabold text-frog-800 shadow-xl"
            >
              Ribbit! Welcome back! 🐸
            </motion.div>
          )}
        </motion.div>
      </motion.div>
    </AnimatePresence>
  );
}
