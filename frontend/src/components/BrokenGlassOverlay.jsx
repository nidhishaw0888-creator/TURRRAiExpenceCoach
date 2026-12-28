import { useCallback, useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { AlertCircle, RotateCcw } from "lucide-react";
import { formatINR } from "../lib/format";

/**
 * True 3D perspective Z-axis projection for a frog tongue shooting FORWARD
 * directly from behind the display straight toward the viewer's camera!
 *
 * The frog stays pinned at z = 0 (behind the glass).
 * As progress `p` grows from 0 -> 1, the tongue tip advances from z = 0
 * straight toward the glass plane (z = focalLength * 0.84), obeying
 * perspective division: s(z) = f / (f - z).
 *
 * Near the mouth (z ≈ 0), the tongue is slender & organic.
 * Width ONLY appears to expand as true 3D perspective brings the tip
 * closer to the camera — creating the authentic illusion of a thin
 * elastic tongue rushing OUT of the screen toward the viewer!
 */
function build3DForwardTongueGeometry(mouthX, mouthY, targetX, targetY, progress) {
  const p = Math.max(0.03, Math.min(1, progress));
  const f = 520; // virtual camera focal distance
  const maxZ = f * 0.8; // tip lands right against the display glass plane

  const slices = 24;
  const leftEdge = [];
  const rightEdge = [];
  const centerLine = [];
  const baseHalfWidth = 5.0; // slender organic tongue root inside the mouth

  // Compute straight line angle once so normals never flip mid-ribbon
  const travelDx = targetX - mouthX;
  const travelDy = targetY - mouthY;
  const travelLen = Math.hypot(travelDx, travelDy) || 1;
  const defaultNx = -travelDy / travelLen;
  const defaultNy = travelDx / travelLen;

  for (let i = 0; i <= slices; i += 1) {
    const u = i / slices;
    // Overall normalized Z parameter (0 at mouth -> p at advancing tip -> 1.0 at glass impact)
    const zParam = u * p;
    const z = maxZ * zParam;
    const scale = f / Math.max(70, f - z);

    // Smoothly interpolate from exact mouth (zParam=0) to exact glass impact point (zParam=1)
    // with a gentle upward insect-catch arc and elastic wave ripple
    const arcLift = Math.sin(zParam * Math.PI) * 18 * (1 - zParam * 0.45);
    const elasticWobble =
      Math.sin(zParam * Math.PI * 2.4 + p * 4.5) * 3.0 * zParam * (1 - zParam) * (p < 0.98 ? 1 : 0.2);

    const sx = mouthX + travelDx * Math.pow(zParam, 0.96) + defaultNx * elasticWobble;
    const sy = mouthY + travelDy * Math.pow(zParam, 1.08) - arcLift + defaultNy * elasticWobble;

    // Perspective-foreshortened half-width: thin near mouth, widens smoothly only as Z approaches camera
    const perspectiveGrow = Math.pow(scale, 1.08);
    const taper = 0.85 + 0.15 * Math.sin(u * Math.PI * 0.5);
    const halfW = baseHalfWidth * perspectiveGrow * taper;

    centerLine.push({ x: sx, y: sy, z, scale, halfW });
  }

  for (let i = 0; i < centerLine.length; i += 1) {
    const curr = centerLine[i];
    const prev = centerLine[Math.max(0, i - 1)];
    const next = centerLine[Math.min(centerLine.length - 1, i + 1)];
    const dx = next.x - prev.x;
    const dy = next.y - prev.y;
    const len = Math.hypot(dx, dy);
    let nx = defaultNx;
    let ny = defaultNy;
    if (len > 0.8) {
      nx = -dy / len;
      ny = dx / len;
      // Keep normal sign aligned with defaultNx/defaultNy to prevent ribbon twisting
      if (nx * defaultNx + ny * defaultNy < 0) {
        nx = -nx;
        ny = -ny;
      }
    }
    leftEdge.push({
      x: curr.x + nx * curr.halfW,
      y: curr.y + ny * curr.halfW,
    });
    rightEdge.push({
      x: curr.x - nx * curr.halfW,
      y: curr.y - ny * curr.halfW,
    });
  }

  const tip = centerLine[centerLine.length - 1];

  // Closed tapered ribbon polygon path from mouth -> tip -> mouth
  let polyD = `M ${leftEdge[0].x.toFixed(1)} ${leftEdge[0].y.toFixed(1)}`;
  for (let i = 1; i < leftEdge.length; i += 1) {
    polyD += ` L ${leftEdge[i].x.toFixed(1)} ${leftEdge[i].y.toFixed(1)}`;
  }
  polyD += ` A ${(tip.halfW * 1.06).toFixed(1)} ${(tip.halfW * 0.9).toFixed(1)} 0 0 1 ${rightEdge[
    rightEdge.length - 1
  ].x.toFixed(1)} ${rightEdge[rightEdge.length - 1].y.toFixed(1)}`;
  for (let i = rightEdge.length - 2; i >= 0; i -= 1) {
    polyD += ` L ${rightEdge[i].x.toFixed(1)} ${rightEdge[i].y.toFixed(1)}`;
  }
  polyD += " Z";

  // Centerline for subtle anatomical tongue groove + glossy highlight
  let grooveD = `M ${centerLine[0].x.toFixed(1)} ${centerLine[0].y.toFixed(1)}`;
  for (let i = 1; i < centerLine.length; i += 1) {
    grooveD += ` L ${centerLine[i].x.toFixed(1)} ${centerLine[i].y.toFixed(1)}`;
  }

  return {
    polyD,
    grooveD,
    tipX: tip.x,
    tipY: tip.y,
    tipHalfW: tip.halfW,
    tipScale: tip.scale,
  };
}

/**
 * Generates a realistic shattered-glass pattern matching the uploaded reference:
 * - Dense crushed angular impact core packed with micro-fractures & dust flecks
 * - ~15 sharp, jagged, straight-segmented (polygonal L, NO wavy curves) major radials
 * - Wide glossy silver/white fracture wedges along major splits
 * - Irregular angular cross-cracks & secondary branching splinters
 * - Crisp translucent angular glass-fragment polygons with subtle specular highlights
 */
function buildRealisticShatteredGlass(cx, cy, vw, vh) {
  const rand = (seed) => {
    const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
    return x - Math.floor(x);
  };
  const maxR = Math.hypot(Math.max(cx, vw - cx), Math.max(cy, vh - cy)) + 80;

  // 15 irregular radial angles (inspired directly by the uploaded reference image)
  const baseAngles = [
    -150, -124, -104, -88, -66, -42, -26, -4, 18, 42, 68, 92, 114, 140, 166,
  ];
  const radialPoints = [];
  const majors = [];
  const wedges = [];
  const branches = [];

  baseAngles.forEach((deg, idx) => {
    const rad = ((deg + (rand(idx * 17) - 0.5) * 6) * Math.PI) / 180;
    const isLong = idx % 3 !== 2 || idx === 11 || idx === 14;
    const isWideWedge = [0, 5, 9, 13, 14].includes(idx);
    const totalDist = isLong ? maxR : maxR * (0.28 + rand(idx * 23) * 0.28);
    const steps = isLong ? 7 : 4;

    const pts = [{ x: cx, y: cy }];
    let curAngle = rad;
    for (let s = 1; s <= steps; s += 1) {
      const frac = s / steps;
      const dist = totalDist * Math.pow(frac, 1.08);
      // Sharp angular kinks (never smooth curves)
      curAngle += (rand(idx * 41 + s * 13) - 0.5) * 0.085;
      pts.push({
        x: cx + Math.cos(curAngle) * dist,
        y: cy + Math.sin(curAngle) * dist,
      });
    }
    radialPoints.push(pts);

    const d = pts
      .map((p, i) => `${i === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
      .join(" ");

    majors.push({
      id: `maj-${idx}`,
      d,
      width: isWideWedge ? 2.6 : isLong ? 1.55 : 1.05,
      opacity: isLong ? 0.96 : 0.78,
      delay: Math.min(0.14, idx * 0.008),
    });

    // Glossy split-glass wedge ribbon along prominent fractures (like reference corners)
    if (isWideWedge && pts.length >= 4) {
      const upper = [];
      const lower = [];
      for (let s = 1; s < pts.length; s += 1) {
        const p = pts[s];
        const prev = pts[s - 1];
        const len = Math.hypot(p.x - prev.x, p.y - prev.y) || 1;
        const nx = -(p.y - prev.y) / len;
        const ny = (p.x - prev.x) / len;
        const spread = s === 1 ? 0.8 : 1.4 + s * 1.15 * (0.65 + rand(idx * 19 + s) * 0.6);
        upper.push(`${(p.x + nx * spread).toFixed(1)},${(p.y + ny * spread).toFixed(1)}`);
        lower.unshift(`${(p.x - nx * spread * 0.65).toFixed(1)},${(p.y - ny * spread * 0.65).toFixed(1)}`);
      }
      wedges.push({
        id: `wdg-${idx}`,
        points: `${pts[0].x.toFixed(1)},${pts[0].y.toFixed(1)} ${upper.join(" ")} ${lower.join(" ")}`,
        opacity: 0.24 + rand(idx * 7) * 0.16,
      });
    }

    // Secondary sharp angular branches splitting off major cracks
    const branchCount = isLong ? 3 : 1;
    for (let b = 0; b < branchCount; b += 1) {
      const anchorIdx = Math.min(pts.length - 2, 1 + b + Math.floor(rand(idx * 31 + b) * 2));
      const a = pts[anchorIdx];
      const next = pts[anchorIdx + 1];
      const segAngle = Math.atan2(next.y - a.y, next.x - a.x);
      const side = (idx + b) % 2 === 0 ? 1 : -1;
      const bAngle = segAngle + side * (0.38 + rand(idx * 53 + b * 7) * 0.52);
      const bLen = (isLong ? 42 : 24) + rand(idx * 61 + b * 11) * (maxR * 0.18);
      const midX = a.x + Math.cos(bAngle) * bLen * 0.52;
      const midY = a.y + Math.sin(bAngle) * bLen * 0.52;
      const endAngle = bAngle + (rand(idx * 71 + b * 17) - 0.5) * 0.35;
      const endX = midX + Math.cos(endAngle) * bLen * 0.52;
      const endY = midY + Math.sin(endAngle) * bLen * 0.52;
      branches.push({
        id: `br-${idx}-${b}`,
        d: `M ${a.x.toFixed(1)} ${a.y.toFixed(1)} L ${midX.toFixed(1)} ${midY.toFixed(1)} L ${endX.toFixed(1)} ${endY.toFixed(1)}`,
        width: 0.65 + rand(idx * 29 + b) * 0.9,
        opacity: 0.65 + rand(idx * 37 + b) * 0.3,
        delay: 0.08 + b * 0.05 + anchorIdx * 0.02,
      });
    }
  });

  // Irregular angular cross-cracks between adjacent major radials (dense near core, sparse outward)
  const crossCracks = [];
  const shards = [];
  const tierFracs = [
    [0.045, 0.075],
    [0.095, 0.145],
    [0.18, 0.27],
    [0.34, 0.49],
  ];

  const pointAlongRadial = (rIdx, dist) => {
    const pts = radialPoints[rIdx];
    let acc = 0;
    for (let i = 1; i < pts.length; i += 1) {
      const segLen = Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
      if (acc + segLen >= dist || i === pts.length - 1) {
        const localT = segLen > 0 ? Math.min(1, Math.max(0, (dist - acc) / segLen)) : 0;
        return {
          x: pts[i - 1].x + (pts[i].x - pts[i - 1].x) * localT,
          y: pts[i - 1].y + (pts[i].y - pts[i - 1].y) * localT,
        };
      }
      acc += segLen;
    }
    return pts[pts.length - 1];
  };

  tierFracs.forEach(([minF, maxF], tIdx) => {
    for (let i = 0; i < baseAngles.length; i += 1) {
      const skipChance = tIdx === 0 ? 0.12 : tIdx === 1 ? 0.22 : tIdx === 2 ? 0.42 : 0.62;
      if (rand(tIdx * 97 + i * 19) < skipChance) continue;
      const nextI = (i + 1) % baseAngles.length;
      const d1 = maxR * (minF + rand(tIdx * 59 + i * 11) * (maxF - minF));
      const d2 = maxR * (minF + rand(tIdx * 67 + i * 13) * (maxF - minF));
      const p1 = pointAlongRadial(i, d1);
      const p2 = pointAlongRadial(nextI, d2);
      const mx = (p1.x + p2.x) / 2 + (rand(tIdx * 73 + i * 7) - 0.5) * (10 + tIdx * 8);
      const my = (p1.y + p2.y) / 2 + (rand(tIdx * 79 + i * 5) - 0.5) * (10 + tIdx * 8);

      crossCracks.push({
        id: `cc-${tIdx}-${i}`,
        d: `M ${p1.x.toFixed(1)} ${p1.y.toFixed(1)} L ${mx.toFixed(1)} ${my.toFixed(1)} L ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`,
        width: tIdx === 0 ? 1.55 : tIdx === 1 ? 1.25 : 0.9,
        opacity: tIdx === 0 ? 0.9 : tIdx === 1 ? 0.8 : tIdx === 2 ? 0.66 : 0.5,
        delay: 0.06 + tIdx * 0.055,
      });

      // Sharp angular transparent glass fragment polygon highlights
      if (rand(tIdx * 83 + i * 29) > (tIdx === 3 ? 0.6 : 0.42)) {
        const inner =
          tIdx === 0
            ? { x: cx, y: cy }
            : pointAlongRadial(i, d1 * (0.58 + rand(i * 43 + tIdx) * 0.16));
        shards.push({
          id: `sh-${tIdx}-${i}`,
          points: `${inner.x.toFixed(1)},${inner.y.toFixed(1)} ${p1.x.toFixed(1)},${p1.y.toFixed(1)} ${mx.toFixed(1)},${my.toFixed(1)} ${p2.x.toFixed(1)},${p2.y.toFixed(1)}`,
          fill: (i + tIdx) % 3 === 0 ? "#E2E8F0" : "#FFFFFF",
          opacity: 0.09 + rand(tIdx * 47 + i * 31) * (tIdx === 0 ? 0.28 : 0.16),
          delay: 0.07 + tIdx * 0.05,
        });
      }
    }
  });

  // Dense crushed-glass impact core (numerous short jagged micro-cracks & bright chips)
  const coreLines = [];
  const coreChips = [];
  const coreRadius = Math.min(vw, vh) < 500 ? 48 : 74;

  for (let k = 0; k < 56; k += 1) {
    const a1 = rand(k * 17 + 3) * Math.PI * 2;
    const rStart = rand(k * 23 + 5) * coreRadius * 0.52;
    const segLen = 10 + rand(k * 29 + 7) * coreRadius * 0.72;
    const a2 = a1 + (rand(k * 37 + 11) - 0.5) * 1.15;
    const x1 = cx + Math.cos(a1) * rStart;
    const y1 = cy + Math.sin(a1) * rStart;
    const x2 = x1 + Math.cos(a2) * segLen;
    const y2 = y1 + Math.sin(a2) * segLen;
    coreLines.push({
      id: `cl-${k}`,
      d: `M ${x1.toFixed(1)} ${y1.toFixed(1)} L ${x2.toFixed(1)} ${y2.toFixed(1)}`,
      width: 0.6 + rand(k * 43) * 1.35,
      opacity: 0.55 + rand(k * 47) * 0.43,
    });
  }

  for (let c = 0; c < 34; c += 1) {
    const ang = rand(c * 59 + 1) * Math.PI * 2;
    const dist = rand(c * 61 + 2) * coreRadius * 0.92;
    const px = cx + Math.cos(ang) * dist;
    const py = cy + Math.sin(ang) * dist;
    const sz = 2.5 + rand(c * 67 + 3) * 9.5;
    const rot = rand(c * 71) * Math.PI * 2;
    const v1 = `${(px + Math.cos(rot) * sz).toFixed(1)},${(py + Math.sin(rot) * sz).toFixed(1)}`;
    const v2 = `${(px + Math.cos(rot + 2.1) * sz * 0.85).toFixed(1)},${(py + Math.sin(rot + 2.1) * sz * 0.85).toFixed(1)}`;
    const v3 = `${(px + Math.cos(rot + 4.3) * sz * 0.65).toFixed(1)},${(py + Math.sin(rot + 4.3) * sz * 0.65).toFixed(1)}`;
    coreChips.push({
      id: `ch-${c}`,
      points: `${v1} ${v2} ${v3}`,
      opacity: 0.25 + rand(c * 73) * 0.58,
    });
  }

  return { majors, wedges, branches, crossCracks, shards, coreLines, coreChips, coreRadius };
}

/**
 * 3D Angry Frog Forward Screen-Slap Animation (Storyboard Panels 1–6):
 *
 * Exact 11-step sequence:
 *   1. angry          — Frog stays behind screen in original spot, turns bright red
 *   2. smoke          — Dark grey & reddish smoke clouds, steam bursts & embers
 *   3. mouth          — Mouth opens widely
 *   4. tongue_start   — Tiny thin pink tongue peeks inside center of open mouth
 *   5. tongue_forward — TRUE 3D Z-axis projection shoots tongue FORWARD toward camera
 *   6. impact         — Tongue tip hits the display, flattens with glossy motion blur & flash
 *   7. dent           — Screen dents inward at exact impact point, shakes strongly, elastic ripple
 *   8. crack          — Irregular curved elastic cracks stretch, branch, widen & wobble
 *   9. settle         — Cracks settle cleanly with specular highlights (angry frog blurred behind!)
 *  10. warning        — Shows "OH NO! YOU HAVE EXCEEDED YOUR MONTHLY BUDGET!" card + "Got it!" button
 */
export function BrokenGlassOverlay({
  visible,
  triggerMode = "budget_exceeded", // "budget_exceeded" | "debit"
  debitTx = null,
  monthlyLimit = 0,
  expenses = 0,
  exceededBy = 0,
  reducedMotion = false,
  onStageChange,
  onDismiss,
  onReplay,
}) {
  // idle | angry | smoke | mouth | tongue_start | tongue_forward | impact | dent | crack | settle | warning
  const [stage, setStage] = useState("idle");
  const [runKey, setRunKey] = useState(0);
  const [zProgress, setZProgress] = useState(0.04); // 0.04 (tiny inside mouth) -> 1.0 (slaps glass!)
  const [mouthOrigin, setMouthOrigin] = useState({ x: 220, y: 290 });
  const [viewport, setViewport] = useState({ w: 1280, h: 720 });

  useEffect(() => {
    if (onStageChange) onStageChange(stage);
  }, [stage, onStageChange]);

  const measureMouthOrigin = useCallback(() => {
    if (typeof window === "undefined") return;
    const vw = window.innerWidth || 1280;
    const vh = window.innerHeight || 720;
    setViewport({ w: vw, h: vh });

    const mouthEl = document.querySelector('[data-turrr-frog-mouth="true"]');
    if (mouthEl && typeof mouthEl.getBoundingClientRect === "function") {
      const mRect = mouthEl.getBoundingClientRect();
      if (mRect.width > 0 || mRect.height > 0) {
        setMouthOrigin({
          x: Math.round(mRect.left + mRect.width / 2),
          y: Math.round(mRect.top + mRect.height / 2),
        });
        return;
      }
    }

    const frogEl = document.querySelector('[data-turrr-budget-frog="true"]');
    if (frogEl && typeof frogEl.getBoundingClientRect === "function") {
      const fRect = frogEl.getBoundingClientRect();
      if (fRect.width > 0 && fRect.height > 0) {
        setMouthOrigin({
          x: Math.round(fRect.left + fRect.width * 0.5),
          y: Math.round(fRect.top + fRect.height * 0.55),
        });
        return;
      }
    }

    setMouthOrigin({ x: Math.round(vw * 0.25), y: Math.round(vh * 0.36) });
  }, []);

  useEffect(() => {
    if (!visible) return;
    measureMouthOrigin();
    const onResize = () => measureMouthOrigin();
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [visible, stage, runKey, measureMouthOrigin]);

  // Exact sequential timeline
  useEffect(() => {
    if (!visible) {
      setStage("idle");
      setZProgress(0.04);
      return undefined;
    }

    if (reducedMotion) {
      setStage("warning");
      setZProgress(1);
      return undefined;
    }

    setStage("angry");
    setZProgress(0.04);
    const timers = [
      setTimeout(() => setStage("smoke"), 580),
      setTimeout(() => setStage("mouth"), 1180),
      setTimeout(() => {
        setStage("tongue_start");
        setZProgress(0.09);
      }, 1580),
      setTimeout(() => setStage("tongue_forward"), 1980),
      setTimeout(() => setStage("impact"), 2860),
      setTimeout(() => setStage("dent"), 3180),
      setTimeout(() => setStage("crack"), 3480),
      setTimeout(() => setStage("settle"), 4120),
      setTimeout(() => setStage("warning"), 4460),
    ];

    return () => timers.forEach(clearTimeout);
  }, [visible, reducedMotion, runKey]);

  // For normal (non-exceeded) debit reactions, auto-return to normal dashboard after showing brief summary
  useEffect(() => {
    if (!visible || stage !== "warning" || triggerMode !== "debit") return undefined;
    const autoCloseTimer = setTimeout(() => {
      if (onDismiss) onDismiss();
    }, reducedMotion ? 1800 : 2100);
    return () => clearTimeout(autoCloseTimer);
  }, [visible, stage, triggerMode, reducedMotion, onDismiss]);

  // Continuous 3D Z-axis tongue advance (smooth accelerating rush toward the camera!)
  useEffect(() => {
    if (reducedMotion) return undefined;
    if (stage === "tongue_forward") {
      const start = performance.now();
      let rafId = 0;
      const tick = (now) => {
        const t = Math.min(1, (now - start) / 860);
        // Elastic ease-in-out rush accelerating toward the viewer's glass
        const eased = t < 0.35 ? 0.25 * (t / 0.35) : 0.25 + 0.75 * Math.pow((t - 0.35) / 0.65, 1.35);
        setZProgress(0.09 + eased * 0.91);
        if (t < 1) rafId = requestAnimationFrame(tick);
      };
      rafId = requestAnimationFrame(tick);
      return () => cancelAnimationFrame(rafId);
    }
    if (stage === "impact" || stage === "dent") {
      setZProgress(1.0);
    } else if (stage === "crack") {
      setZProgress(0.55);
    }
    return undefined;
  }, [stage, reducedMotion]);

  const handleInternalReplay = () => {
    setRunKey((k) => k + 1);
    if (onReplay) onReplay();
  };

  const vw = viewport.w;
  const vh = viewport.h;
  const isMobile = vw < 640;

  // Impact point right in front of the viewer (lower-center/center display glass like Panel 5)
  const impactX = Math.round(vw * 0.52);
  const impactY = isMobile ? Math.round(vh * 0.56) : Math.round(vh * 0.54);

  const tongue3D = useMemo(
    () =>
      build3DForwardTongueGeometry(
        mouthOrigin.x,
        mouthOrigin.y,
        impactX,
        impactY,
        zProgress
      ),
    [mouthOrigin.x, mouthOrigin.y, impactX, impactY, zProgress]
  );

  const fractures = useMemo(
    () => buildRealisticShatteredGlass(impactX, impactY, vw, vh),
    [impactX, impactY, vw, vh]
  );

  const showTongue =
    stage === "tongue_start" ||
    stage === "tongue_forward" ||
    stage === "impact" ||
    stage === "dent";
  const showImpactTipPressed = stage === "impact" || stage === "dent";
  const showElasticDent = stage === "impact" || stage === "dent";
  const showFractures = stage === "crack" || stage === "settle" || stage === "warning";
  const showWarning = stage === "warning";

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          role="alertdialog"
          aria-live="assertive"
          aria-label="Budget Exceeded Alert"
          data-animation-stage={stage}
          data-tongue-z-progress={zProgress.toFixed(2)}
          data-frog-stays-in-place="true"
          data-tongue-origin={`${mouthOrigin.x},${mouthOrigin.y}`}
          data-impact-point={`${impactX},${impactY}`}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: reducedMotion ? 0.1 : 0.22 }}
          className={`pointer-events-none fixed inset-0 z-40 overflow-hidden ${
            (stage === "impact" || stage === "dent") && !reducedMotion
              ? "animate-heavy-screen-shake"
              : ""
          }`}
        >
          {/* Ambient cinematic depth dimming keeping the red frog visible behind the glass */}
          <motion.div
            animate={{
              opacity:
                stage === "angry"
                  ? 0.24
                  : stage === "smoke" || stage === "mouth"
                  ? 0.34
                  : stage === "impact" || stage === "dent"
                  ? 0.5
                  : 0.44,
            }}
            transition={{ duration: 0.32 }}
            className="absolute inset-0 bg-gradient-to-br from-slate-950/35 via-red-950/20 to-slate-950/45"
          />

          {/* Inward glass dent & expanding elastic ripple on contact */}
          <AnimatePresence>
            {showElasticDent && (
              <div
                data-testid="elastic-dent"
                style={{ left: impactX, top: impactY }}
                className="pointer-events-none absolute z-20 -translate-x-1/2 -translate-y-1/2"
              >
                <motion.div
                  initial={{ scale: 0.25, opacity: 0.85 }}
                  animate={{ scale: stage === "dent" ? 2.4 : 1.7, opacity: stage === "dent" ? 0.15 : 0.65 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.36, ease: "easeOut" }}
                  className="h-44 w-44 rounded-full"
                  style={{
                    background:
                      "radial-gradient(circle, rgba(15,23,42,0.52) 0%, rgba(15,23,42,0.2) 48%, rgba(255,255,255,0.28) 72%, transparent 84%)",
                  }}
                />
                <motion.div
                  initial={{ scale: 0.35, opacity: 0.92 }}
                  animate={{ scale: 5.2, opacity: 0 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.52, ease: "easeOut" }}
                  className="absolute inset-0 m-auto h-24 w-24 rounded-full border-2 border-white/85"
                />
              </div>
            )}
          </AnimatePresence>

          {/* Foreground Realistic Shattered-Glass Overlay (matches uploaded reference) — STRICTLY AFTER tongue contact! */}
          <AnimatePresence>
            {showFractures && (
              <motion.svg
                data-testid="glass-crack-svg"
                data-fracture-style="shattered-glass"
                viewBox={`0 0 ${vw} ${vh}`}
                initial={reducedMotion ? { opacity: 0.96 } : { opacity: 0 }}
                animate={{ opacity: 0.98 }}
                exit={{ opacity: 0 }}
                transition={{ duration: reducedMotion ? 0.1 : 0.16, ease: "easeOut" }}
                className="pointer-events-none absolute inset-0 z-20 h-full w-full"
              >
                <defs>
                  <radialGradient id="shatterCoreGlow" cx="50%" cy="50%" r="50%">
                    <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.92" />
                    <stop offset="32%" stopColor="#E2E8F0" stopOpacity="0.46" />
                    <stop offset="68%" stopColor="#CBD5E1" stopOpacity="0.12" />
                    <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
                  </radialGradient>
                </defs>

                {/* Translucent angular glass shard polygons with subtle silver/white reflections */}
                {fractures.shards.map((shard) => (
                  <motion.polygon
                    key={shard.id}
                    points={shard.points}
                    fill={shard.fill}
                    stroke="#FFFFFF"
                    strokeOpacity="0.35"
                    strokeWidth="0.6"
                    initial={reducedMotion ? { opacity: shard.opacity } : { opacity: 0 }}
                    animate={{ opacity: shard.opacity }}
                    transition={{ duration: 0.18, delay: shard.delay }}
                  />
                ))}

                {/* Reflective split-glass wedges along prominent outer fractures */}
                {fractures.wedges.map((wedge, idx) => (
                  <motion.polygon
                    key={wedge.id}
                    points={wedge.points}
                    fill="#FFFFFF"
                    stroke="#E2E8F0"
                    strokeOpacity="0.55"
                    strokeWidth="0.7"
                    initial={reducedMotion ? { opacity: wedge.opacity } : { opacity: 0 }}
                    animate={{ opacity: wedge.opacity }}
                    transition={{ duration: 0.22, delay: 0.05 + idx * 0.02 }}
                  />
                ))}

                {/* Subtle crushed impact-core glow directly beneath the fine splinters */}
                <motion.circle
                  cx={impactX}
                  cy={impactY}
                  r={fractures.coreRadius * 1.15}
                  fill="url(#shatterCoreGlow)"
                  initial={reducedMotion ? { opacity: 0.9 } : { scale: 0.3, opacity: 0 }}
                  animate={{ scale: 1, opacity: 0.9 }}
                  transition={{ duration: 0.16, ease: "easeOut" }}
                  style={{ transformOrigin: `${impactX}px ${impactY}px` }}
                />

                {/* Sharp polygonal major fracture lines radiating outward from impact point */}
                {fractures.majors.map((line) => (
                  <g key={line.id}>
                    {/* Dark hairline refraction shadow for realistic glass edge depth */}
                    <motion.path
                      d={line.d}
                      fill="none"
                      stroke="#0F172A"
                      strokeOpacity="0.48"
                      strokeWidth={line.width + 1.4}
                      strokeLinecap="square"
                      strokeLinejoin="miter"
                      initial={reducedMotion ? { pathLength: 1 } : { pathLength: 0 }}
                      animate={{ pathLength: 1 }}
                      transition={{ duration: 0.2, delay: line.delay, ease: "easeOut" }}
                    />
                    {/* Crisp white/silver primary glass crack */}
                    <motion.path
                      d={line.d}
                      fill="none"
                      stroke="#FFFFFF"
                      strokeOpacity={line.opacity}
                      strokeWidth={line.width}
                      strokeLinecap="square"
                      strokeLinejoin="miter"
                      initial={reducedMotion ? { pathLength: 1 } : { pathLength: 0 }}
                      animate={{ pathLength: 1 }}
                      transition={{ duration: 0.18, delay: line.delay, ease: "easeOut" }}
                    />
                  </g>
                ))}

                {/* Irregular angular cross-fractures connecting adjacent radials */}
                {fractures.crossCracks.map((cc) => (
                  <g key={cc.id}>
                    <motion.path
                      d={cc.d}
                      fill="none"
                      stroke="#0F172A"
                      strokeOpacity="0.32"
                      strokeWidth={cc.width + 0.9}
                      strokeLinejoin="miter"
                      initial={reducedMotion ? { pathLength: 1 } : { pathLength: 0 }}
                      animate={{ pathLength: 1 }}
                      transition={{ duration: 0.18, delay: cc.delay, ease: "easeOut" }}
                    />
                    <motion.path
                      d={cc.d}
                      fill="none"
                      stroke="#F8FAFC"
                      strokeOpacity={cc.opacity}
                      strokeWidth={cc.width}
                      strokeLinejoin="miter"
                      initial={reducedMotion ? { pathLength: 1 } : { pathLength: 0 }}
                      animate={{ pathLength: 1 }}
                      transition={{ duration: 0.16, delay: cc.delay, ease: "easeOut" }}
                    />
                  </g>
                ))}

                {/* Secondary sharp branching cracks */}
                {fractures.branches.map((br) => (
                  <motion.path
                    key={br.id}
                    d={br.d}
                    fill="none"
                    stroke="#FFFFFF"
                    strokeOpacity={br.opacity}
                    strokeWidth={br.width}
                    strokeLinejoin="miter"
                    initial={reducedMotion ? { pathLength: 1 } : { pathLength: 0 }}
                    animate={{ pathLength: 1 }}
                    transition={{ duration: 0.2, delay: br.delay, ease: "easeOut" }}
                  />
                ))}

                {/* Dense crushed core micro-fractures & sparkling angular chips */}
                <g>
                  {fractures.coreLines.map((cl) => (
                    <motion.path
                      key={cl.id}
                      d={cl.d}
                      fill="none"
                      stroke="#FFFFFF"
                      strokeOpacity={cl.opacity}
                      strokeWidth={cl.width}
                      initial={reducedMotion ? { opacity: cl.opacity } : { opacity: 0 }}
                      animate={{ opacity: cl.opacity }}
                      transition={{ duration: 0.14 }}
                    />
                  ))}
                  {fractures.coreChips.map((ch) => (
                    <motion.polygon
                      key={ch.id}
                      points={ch.points}
                      fill="#FFFFFF"
                      stroke="#CBD5E1"
                      strokeOpacity="0.4"
                      strokeWidth="0.4"
                      initial={reducedMotion ? { opacity: ch.opacity } : { opacity: 0, scale: 0.6 }}
                      animate={{ opacity: ch.opacity, scale: 1 }}
                      transition={{ duration: 0.15 }}
                      style={{ transformOrigin: `${impactX}px ${impactY}px` }}
                    />
                  ))}
                </g>
              </motion.svg>
            )}
          </AnimatePresence>

          {/* True 3D Z-Axis Forward-Rushing Frog Tongue (slender at mouth, perspective foreshortened forward) */}
          <AnimatePresence>
            {showTongue && (
              <svg
                data-testid="giant-tongue-svg"
                data-projection="3d-z-axis"
                viewBox={`0 0 ${vw} ${vh}`}
                className="pointer-events-none absolute inset-0 z-30 h-full w-full overflow-visible"
              >
                <defs>
                  <linearGradient id="turrr3DTongueGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                    <stop offset="0%" stopColor="#BE123C" />
                    <stop offset="26%" stopColor="#F43F5E" />
                    <stop offset="68%" stopColor="#FB7185" />
                    <stop offset="100%" stopColor="#FDA4AF" />
                  </linearGradient>
                  <radialGradient id="turrrPressedTipGrad" cx="40%" cy="35%" r="60%">
                    <stop offset="0%" stopColor="#FFE4E6" stopOpacity="0.98" />
                    <stop offset="45%" stopColor="#FB7185" stopOpacity="0.95" />
                    <stop offset="100%" stopColor="#E11D48" stopOpacity="0.9" />
                  </radialGradient>
                  <filter id="turrrMotionBlur" x="-20%" y="-20%" width="140%" height="140%">
                    <feGaussianBlur in="SourceGraphic" stdDeviation={stage === "impact" ? "2.4" : "0.6"} />
                  </filter>
                </defs>

                {/* Tapered 3D perspective tongue body anchored right inside the distant frog's mouth */}
                <g filter={stage === "impact" ? "url(#turrrMotionBlur)" : undefined}>
                  <path
                    d={tongue3D.polyD}
                    fill="url(#turrr3DTongueGrad)"
                    stroke="#881337"
                    strokeWidth="2.2"
                    strokeLinejoin="round"
                  />
                  {/* Soft central tongue groove line giving anatomical cartoon depth */}
                  <path
                    d={tongue3D.grooveD}
                    fill="none"
                    stroke="#BE123C"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    opacity="0.45"
                  />
                  {/* Soft wet highlight near advancing ridge */}
                  <path
                    d={tongue3D.grooveD}
                    fill="none"
                    stroke="#FFE4E6"
                    strokeWidth="2.6"
                    strokeLinecap="round"
                    opacity="0.55"
                    transform="translate(-3, -2)"
                  />
                </g>

                {/* Rounded tip rushing straight toward the camera and briefly flattening on glass contact */}
                {!showImpactTipPressed ? (
                  <ellipse
                    data-testid="tongue-tip"
                    cx={tongue3D.tipX}
                    cy={tongue3D.tipY}
                    rx={Math.max(5, tongue3D.tipHalfW * 1.06)}
                    ry={Math.max(4.5, tongue3D.tipHalfW * 0.92)}
                    fill="url(#turrrPressedTipGrad)"
                    stroke="#881337"
                    strokeWidth="1.8"
                  />
                ) : (
                  <motion.ellipse
                    data-testid="tongue-tip"
                    cx={impactX}
                    cy={impactY}
                    rx={isMobile ? 54 : 82}
                    ry={isMobile ? 42 : 64}
                    fill="url(#turrrPressedTipGrad)"
                    filter="url(#turrrMotionBlur)"
                    initial={{ scale: 0.72, opacity: 0.96 }}
                    animate={
                      stage === "impact"
                        ? { scaleX: 1.24, scaleY: 0.92, opacity: 0.94 }
                        : { scaleX: 0.9, scaleY: 0.85, opacity: 0 }
                    }
                    transition={{ duration: stage === "impact" ? 0.16 : 0.28, ease: "easeOut" }}
                    style={{ transformOrigin: `${impactX}px ${impactY}px` }}
                  />
                )}
              </svg>
            )}
          </AnimatePresence>

          {/* Crisp brief contact flash on the glass surface at the exact moment of impact */}
          <AnimatePresence>
            {stage === "impact" && (
              <div
                data-testid="tongue-impact-flash"
                style={{ left: impactX, top: impactY }}
                className="pointer-events-none absolute z-30 -translate-x-1/2 -translate-y-1/2"
              >
                <motion.div
                  initial={{ scale: 0.4, opacity: 0.92 }}
                  animate={{ scale: 2.8, opacity: 0 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.28, ease: "easeOut" }}
                  className="h-24 w-24 rounded-full border-2 border-white bg-white/35"
                />
              </div>
            )}
          </AnimatePresence>

          {/* Final Budget Warning / Debit Reaction Card */}
          <AnimatePresence>
            {showWarning && (
              <div className="absolute inset-0 z-30 flex items-center justify-center p-4">
                <motion.div
                  initial={reducedMotion ? { opacity: 1 } : { y: 22, opacity: 0, scale: 0.94 }}
                  animate={{ y: 0, opacity: 1, scale: 1 }}
                  exit={{ y: 18, opacity: 0 }}
                  transition={{ duration: 0.28 }}
                  className="pointer-events-auto relative w-full max-w-sm rounded-3xl border border-white/80 bg-white/95 p-6 text-center shadow-2xl backdrop-blur-md"
                >
                  <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full bg-red-600 text-white shadow-md shadow-red-600/30">
                    <AlertCircle className="h-7 w-7" />
                  </div>

                  {triggerMode === "debit" && debitTx ? (
                    <>
                      <h2 className="font-display text-lg font-extrabold leading-snug tracking-tight text-slate-900 sm:text-xl">
                        RIBBIT! NEW DEBIT RECORDED!
                      </h2>
                      <div className="mt-4 space-y-2 rounded-2xl bg-slate-50 p-4 text-sm">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-slate-600">Merchant:</span>
                          <span className="truncate font-extrabold text-slate-900">
                            {debitTx.merchant}
                          </span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-slate-600">Category:</span>
                          <span className="rounded-full bg-frog-100 px-2.5 py-0.5 text-xs font-bold text-frog-800">
                            {debitTx.category}
                          </span>
                        </div>
                        <div className="flex items-center justify-between border-t border-slate-200 pt-2">
                          <span className="font-bold text-red-600">Amount Spent:</span>
                          <span className="tabular-nums font-extrabold text-red-600">
                            {formatINR(debitTx.amount, true)}
                          </span>
                        </div>
                      </div>
                      <p className="mt-3 text-xs font-medium text-slate-500">
                        Returning to dashboard...
                      </p>
                      <div className="mt-4 flex items-center justify-center">
                        <button
                          type="button"
                          onClick={onDismiss}
                          className="rounded-xl bg-red-600 px-6 py-2 text-sm font-extrabold text-white shadow-md shadow-red-600/25 transition hover:bg-red-700"
                        >
                          Got it!
                        </button>
                      </div>
                    </>
                  ) : (
                    <>
                      <h2 className="font-display text-lg font-extrabold leading-snug tracking-tight text-slate-900 sm:text-xl">
                        OH NO! YOU HAVE EXCEEDED YOUR MONTHLY BUDGET!
                      </h2>

                      <div className="mt-4 space-y-2 rounded-2xl bg-slate-50 p-4 text-sm">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-slate-600">Monthly Budget:</span>
                          <span className="tabular-nums font-extrabold text-slate-900">
                            {formatINR(monthlyLimit)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="font-semibold text-slate-600">Monthly Spending:</span>
                          <span className="tabular-nums font-extrabold text-slate-900">
                            {formatINR(expenses)}
                          </span>
                        </div>
                        <div className="flex items-center justify-between border-t border-slate-200 pt-2">
                          <span className="font-bold text-red-600">Amount Exceeded:</span>
                          <span className="tabular-nums font-extrabold text-red-600">
                            {formatINR(exceededBy, true)}
                          </span>
                        </div>
                      </div>

                      <p className="mt-3 text-xs font-medium text-slate-500">
                        Try to reduce unnecessary spending!
                      </p>

                      <div className="mt-5 flex items-center justify-center gap-3">
                        <button
                          type="button"
                          onClick={onDismiss}
                          className="rounded-xl bg-red-600 px-6 py-2.5 text-sm font-extrabold text-white shadow-md shadow-red-600/25 transition hover:bg-red-700"
                        >
                          Got it!
                        </button>
                        <button
                          type="button"
                          onClick={handleInternalReplay}
                          title="Replay animation"
                          aria-label="Replay animation"
                          className="inline-flex items-center gap-1 rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
                        >
                          <RotateCcw className="h-3.5 w-3.5" />
                          Replay
                        </button>
                      </div>
                    </>
                  )}
                </motion.div>
              </div>
            )}
          </AnimatePresence>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
