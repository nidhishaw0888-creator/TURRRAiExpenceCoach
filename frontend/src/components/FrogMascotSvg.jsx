import { motion } from "framer-motion";

const SMOKE_PUFFS = [
  { id: "s-top-l", left: "14%", top: "-2%", size: 30, color: "rgba(55,65,81,0.82)", drift: "-20px", dur: "1.8s", delay: "0s" },
  { id: "s-top-c", left: "42%", top: "-8%", size: 34, color: "rgba(75,85,99,0.78)", drift: "6px", dur: "1.6s", delay: "0.28s" },
  { id: "s-top-r", left: "68%", top: "-2%", size: 28, color: "rgba(31,41,55,0.82)", drift: "22px", dur: "1.9s", delay: "0.52s" },
  { id: "s-side-l1", left: "-10%", top: "36%", size: 28, color: "rgba(55,65,81,0.78)", drift: "-24px", dur: "2.0s", delay: "0.14s" },
  { id: "s-side-r1", left: "88%", top: "36%", size: 28, color: "rgba(55,65,81,0.78)", drift: "24px", dur: "1.95s", delay: "0.38s" },
  { id: "s-side-l2", left: "-6%", top: "62%", size: 22, color: "rgba(185,28,28,0.52)", drift: "-20px", dur: "2.2s", delay: "0.75s" },
  { id: "s-side-r2", left: "86%", top: "62%", size: 22, color: "rgba(185,28,28,0.52)", drift: "20px", dur: "2.1s", delay: "0.65s" },
  { id: "s-extra-top", left: "30%", top: "-8%", size: 24, color: "rgba(239,68,68,0.48)", drift: "-12px", dur: "1.55s", delay: "0.88s", desktopOnly: true },
  { id: "s-extra-r", left: "60%", top: "-8%", size: 26, color: "rgba(31,41,55,0.74)", drift: "16px", dur: "1.75s", delay: "1.05s", desktopOnly: true },
];

const EMBERS = [
  { id: "e1", left: "12%", top: "22%", drift: "-16px", dur: "1.35s", delay: "0.08s" },
  { id: "e2", left: "86%", top: "24%", drift: "18px", dur: "1.45s", delay: "0.32s" },
  { id: "e3", left: "26%", top: "8%", drift: "-10px", dur: "1.55s", delay: "0.55s" },
  { id: "e4", left: "74%", top: "8%", drift: "14px", dur: "1.3s", delay: "0.78s" },
  { id: "e5", left: "6%", top: "54%", drift: "-22px", dur: "1.65s", delay: "0.42s", desktopOnly: true },
  { id: "e6", left: "94%", top: "54%", drift: "22px", dur: "1.65s", delay: "0.2s", desktopOnly: true },
];

/**
 * Cute, expressive, fully cartoon-style TURRR frog mascot inspired by the user's
 * uploaded reference: large round eyes on domes, rounded frog face, bent hind legs,
 * front arms with cute splayed toes, subtle cartoon skin spots, and a wide-opening
 * crimson mouth with a visible pink tongue anchor inside ([data-turrr-frog-mouth]).
 *
 * When budget is exceeded (angryRed / stage === "exceeded"), the exact same cute
 * mascot turns bright red, gets aggressive eyebrows and furious eyes, emits smoke,
 * steam bursts & glowing embers, and opens its mouth wide so the giant coral-pink
 * tongue launches straight from the CENTER of its open mouth.
 */
export function FrogMascotSvg({
  stage = "happy",
  angryRed = false,
  mouthOpen = false,
  tongueVisibleInside = false,
  tongueOut = false,
  showSmoke = false,
  intenseSmoke = false,
  reducedMotion = false,
  size = 156,
}) {
  const isRed = angryRed || stage === "exceeded";
  const isAngry = isRed || stage === "angry";
  const isWorried = stage === "worried";
  const isConcerned = stage === "concerned";
  const isHappy = stage === "happy" && !isRed;
  const renderSmoke = (showSmoke || isRed) && !reducedMotion;

  // Color palette — smooth colorful cartoon green normally, bright cartoon red when exceeded
  const bodyMain = isRed ? "#FF2B2B" : stage === "angry" ? "#65A30D" : "#8CC63F";
  const bodyDark = isRed ? "#DC1F3E" : stage === "angry" ? "#4D7C0F" : "#74A82C";
  const bodyLight = isRed ? "#FF6B6B" : "#A6D959";
  const spotColor = isRed ? "#B91C1C" : "#619320";
  const bellyFill = isRed ? "#FFE4C4" : "#E6F4B8";
  const scleraFill = isRed ? "#FFF5F5" : "#FEFCE8";
  const eyeRingFill = bodyMain;
  const pupilFill = isRed ? "#450A0A" : "#0F3D1E";
  const outlineStroke = isRed ? "#0F172A" : "none";
  const outlineWidth = isRed ? 3.2 : 0;

  const wobbleProps =
    !reducedMotion && isAngry
      ? {
          animate: {
            x: isRed ? [0, -5, 5, -4, 4, -2, 2, 0] : [0, -3, 3, -2, 2, 0],
            rotate: isRed ? [0, -2, 2, -1.6, 1.6, 0] : [0, -1.2, 1.2, -0.8, 0.8, 0],
          },
          transition: {
            duration: isRed ? 0.28 : 0.7,
            repeat: Infinity,
            repeatDelay: isRed ? 0.06 : 0.8,
          },
        }
      : !reducedMotion && isHappy
      ? {
          animate: { y: [0, -4, 0] },
          transition: { duration: 2.8, repeat: Infinity, ease: "easeInOut" },
        }
      : !reducedMotion && isConcerned
      ? {
          animate: { rotate: [0, -1.8, 1.8, 0] },
          transition: { duration: 3.6, repeat: Infinity, ease: "easeInOut" },
        }
      : {};

  return (
    <div
      className="relative inline-flex items-center justify-center"
      style={{ width: size, height: size }}
    >
      {/* Smoke & glowing embers around the frog (never hides eyes or mouth) */}
      {renderSmoke && (
        <div
          data-testid="frog-smoke-layer"
          aria-hidden="true"
          className="pointer-events-none absolute -inset-7 z-0 overflow-visible"
        >
          <div
            className="absolute inset-4 rounded-full blur-xl"
            style={{
              background: intenseSmoke
                ? "radial-gradient(circle, rgba(239,68,68,0.52) 0%, rgba(249,115,22,0.32) 45%, transparent 74%)"
                : "radial-gradient(circle, rgba(239,68,68,0.34) 0%, rgba(249,115,22,0.18) 45%, transparent 74%)",
            }}
          />
          {SMOKE_PUFFS.map((puff) => (
            <span
              key={puff.id}
              className={`animate-smoke-rise absolute rounded-full blur-[4px] ${
                puff.desktopOnly ? "hidden sm:block" : "block"
              }`}
              style={{
                left: puff.left,
                top: puff.top,
                width: intenseSmoke ? puff.size * 1.28 : puff.size,
                height: intenseSmoke ? puff.size * 1.28 : puff.size,
                backgroundColor: puff.color,
                "--smoke-drift": puff.drift,
                "--smoke-duration": intenseSmoke
                  ? `${parseFloat(puff.dur) * 0.76}s`
                  : puff.dur,
                animationDelay: puff.delay,
              }}
            />
          ))}
          {EMBERS.map((ember) => (
            <span
              key={ember.id}
              className={`animate-ember-float absolute h-1.5 w-1.5 rounded-full bg-orange-400 shadow-[0_0_8px_#f97316] ${
                ember.desktopOnly ? "hidden sm:block" : "block"
              }`}
              style={{
                left: ember.left,
                top: ember.top,
                "--ember-drift": ember.drift,
                "--ember-duration": ember.dur,
                animationDelay: ember.delay,
              }}
            />
          ))}
        </div>
      )}

      <motion.svg
        width={size}
        height={size}
        viewBox="0 0 220 195"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        role="img"
        aria-label={`Budget Frog mascot feeling ${isRed ? "angry red exceeded" : stage}`}
        data-frog-color={isRed ? "red" : "green"}
        className="relative z-10 select-none overflow-visible drop-shadow-md"
        {...wobbleProps}
      >
        {/* Subtle ground shadow */}
        <ellipse cx="110" cy="180" rx="74" ry="9" fill="#0F172A" fillOpacity="0.12" />

        {/* Left & Right bent cartoon hind legs */}
        <path
          d="M66 150 C34 140 24 114 42 106 C58 99 68 122 72 150 Z"
          fill={bodyDark}
          stroke={outlineStroke}
          strokeWidth={outlineWidth}
          strokeLinejoin="round"
        />
        <path
          d="M154 150 C186 140 196 114 178 106 C162 99 152 122 148 150 Z"
          fill={bodyDark}
          stroke={outlineStroke}
          strokeWidth={outlineWidth}
          strokeLinejoin="round"
        />

        {/* Splayed webbed back feet */}
        <path
          d="M52 152 L16 148 C10 150 10 158 18 160 L14 168 C14 173 24 174 30 168 L34 176 C38 180 46 176 48 168 L58 160 Z"
          fill={bodyMain}
          stroke={outlineStroke}
          strokeWidth={isRed ? 2.8 : 0}
          strokeLinejoin="round"
        />
        <path
          d="M168 152 L204 148 C210 150 210 158 202 160 L206 168 C206 173 196 174 190 168 L186 176 C182 180 174 176 172 168 L162 160 Z"
          fill={bodyMain}
          stroke={outlineStroke}
          strokeWidth={isRed ? 2.8 : 0}
          strokeLinejoin="round"
        />

        {/* Cute rounded frog torso */}
        <path
          d="M72 98 C56 106 54 134 64 156 C76 172 144 172 156 156 C166 134 164 106 148 98 Z"
          fill={bodyMain}
          stroke={outlineStroke}
          strokeWidth={outlineWidth}
          strokeLinejoin="round"
        />
        {/* Soft round belly */}
        <ellipse cx="110" cy="144" rx="34" ry="22" fill={bellyFill} />

        {/* Subtle cartoon spots on body & hind legs */}
        <g fill={spotColor} opacity={isRed ? 0.52 : 0.45}>
          <circle cx="42" cy="122" r="4" />
          <circle cx="48" cy="134" r="2.8" />
          <circle cx="178" cy="122" r="4" />
          <circle cx="172" cy="134" r="2.8" />
          <circle cx="84" cy="134" r="3" />
          <circle cx="136" cy="134" r="3" />
          <circle cx="96" cy="154" r="2.4" />
          <circle cx="124" cy="152" r="2.6" />
        </g>

        {/* Front cartoon arms planted cleanly in front */}
        <path
          d="M78 112 C68 130 68 152 72 166 L64 172 C61 175 66 180 71 176 L76 180 C79 183 84 180 84 174 L90 176 C94 178 96 173 92 168 L84 160 C84 146 86 128 92 114 Z"
          fill={bodyLight}
          stroke={outlineStroke}
          strokeWidth={isRed ? 2.8 : 0}
          strokeLinejoin="round"
        />
        <path
          d="M142 112 C152 130 152 152 148 166 L156 172 C159 175 154 180 149 176 L144 180 C141 183 136 180 136 174 L130 176 C126 178 124 173 128 168 L136 160 C136 146 134 128 128 114 Z"
          fill={bodyLight}
          stroke={outlineStroke}
          strokeWidth={isRed ? 2.8 : 0}
          strokeLinejoin="round"
        />

        {/* Large round cartoon eye domes */}
        <circle
          cx="76"
          cy="48"
          r="28"
          fill={eyeRingFill}
          stroke={outlineStroke}
          strokeWidth={outlineWidth}
        />
        <circle
          cx="144"
          cy="48"
          r="28"
          fill={eyeRingFill}
          stroke={outlineStroke}
          strokeWidth={outlineWidth}
        />

        {/* Rounded wide cartoon frog face */}
        <path
          d="M46 78 C46 56 72 48 110 48 C148 48 174 56 174 78 C174 102 146 124 110 124 C74 124 46 102 46 78 Z"
          fill={bodyMain}
          stroke={outlineStroke}
          strokeWidth={outlineWidth}
          strokeLinejoin="round"
        />

        {/* Cute cheek spots on rounded face */}
        <g fill={spotColor} opacity={isRed ? 0.38 : 0.32}>
          <circle cx="62" cy="78" r="3" />
          <circle cx="68" cy="86" r="2.2" />
          <circle cx="158" cy="78" r="3" />
          <circle cx="152" cy="86" r="2.2" />
        </g>

        {/* Big round expressive sclera */}
        <circle cx="76" cy="48" r="21" fill={scleraFill} stroke={isRed ? "#0F172A" : "none"} strokeWidth={isRed ? 2.6 : 0} />
        <circle cx="144" cy="48" r="21" fill={scleraFill} stroke={isRed ? "#0F172A" : "none"} strokeWidth={isRed ? 2.6 : 0} />

        {/* Glossy pupils & highlights */}
        <g className={!reducedMotion && isHappy ? "animate-frog-blink" : ""}>
          {isAngry ? (
            <>
              <circle cx="80" cy="51" r={isRed ? 9.5 : 10} fill={pupilFill} />
              <circle cx="140" cy="51" r={isRed ? 9.5 : 10} fill={pupilFill} />
              <circle cx="76" cy="47" r="3.4" fill={isRed ? "#FEF08A" : "#FFFFFF"} />
              <circle cx="136" cy="47" r="3.4" fill={isRed ? "#FEF08A" : "#FFFFFF"} />
            </>
          ) : (
            <>
              <circle cx={isConcerned ? "79" : "77"} cy={isWorried ? "51" : "48"} r="11" fill={pupilFill} />
              <circle cx={isConcerned ? "147" : "145"} cy={isWorried ? "51" : "48"} r="11" fill={pupilFill} />
              <circle cx="72" cy="43" r="4.2" fill="#FFFFFF" />
              <circle cx="140" cy="43" r="4.2" fill="#FFFFFF" />
              <circle cx="82" cy="53" r="2" fill="#FFFFFF" />
              <circle cx="150" cy="53" r="2" fill="#FFFFFF" />
            </>
          )}
        </g>

        {/* Aggressive thick cartoon eyebrows when angry/red */}
        {isAngry && (
          <g stroke={isRed ? "#0F172A" : "#14532D"} strokeWidth={isRed ? 7.5 : 6} strokeLinecap="round">
            <line x1="52" y1="26" x2="96" y2="44" />
            <line x1="168" y1="26" x2="124" y2="44" />
          </g>
        )}
        {isWorried && (
          <g stroke="#365314" strokeWidth="4.5" strokeLinecap="round">
            <line x1="56" y1="30" x2="84" y2="23" />
            <line x1="164" y1="30" x2="136" y2="23" />
          </g>
        )}
        {isConcerned && (
          <g stroke="#365314" strokeWidth="4" strokeLinecap="round">
            <line x1="58" y1="25" x2="88" y2="28" />
            <line x1="132" y1="23" x2="162" y2="28" />
          </g>
        )}

        {/* Cartoon steam bursts & comic anger vein mark (Panel 2 & 3 storyboard style) */}
        {isRed && (
          <g>
            <motion.circle
              cx="26"
              cy="34"
              r="9"
              fill="#F8FAFC"
              stroke="#475569"
              strokeWidth="2.4"
              animate={reducedMotion ? {} : { y: [-2, -26], x: [0, -10], opacity: [0.95, 0], scale: [0.7, 1.65] }}
              transition={{ duration: 0.85, repeat: Infinity }}
            />
            <motion.circle
              cx="194"
              cy="34"
              r="9"
              fill="#F8FAFC"
              stroke="#475569"
              strokeWidth="2.4"
              animate={reducedMotion ? {} : { y: [-2, -26], x: [0, 10], opacity: [0.95, 0], scale: [0.7, 1.65] }}
              transition={{ duration: 0.85, repeat: Infinity, delay: 0.3 }}
            />
            {/* Classic comic anger vein popping above right brow */}
            <path
              d="M164 10 Q171 17 179 10 M164 24 Q171 17 179 24 M159 17 L166 17 M177 17 L184 17"
              stroke="#7F1D1D"
              strokeWidth="3.8"
              strokeLinecap="round"
            />
          </g>
        )}

        {/* Sweat drop when worried */}
        {isWorried && (
          <g className={!reducedMotion ? "animate-sweat-drop" : ""}>
            <path
              d="M178 44C178 44 187 57 187 63C187 68 183 72 178 72C173 72 169 68 169 63C169 57 178 44 178 44Z"
              fill="#38BDF8"
              stroke="#0284C7"
              strokeWidth="1.5"
            />
          </g>
        )}

        {/* Cute nostrils */}
        <circle cx="101" cy="64" r="2.6" fill={isRed ? "#450A0A" : "#14532D"} />
        <circle cx="119" cy="64" r="2.6" fill={isRed ? "#450A0A" : "#14532D"} />

        {/* Mouth expressions */}
        {isHappy && (
          <path
            d="M72 80 C88 106 132 106 148 80"
            stroke="#0F3D1E"
            strokeWidth="4.6"
            strokeLinecap="round"
          />
        )}
        {isConcerned && (
          <path
            d="M82 88 C98 84 122 84 138 90"
            stroke="#14532D"
            strokeWidth="4.2"
            strokeLinecap="round"
          />
        )}
        {isWorried && (
          <path
            d="M82 94 C92 86 102 96 110 89 C118 83 128 95 138 89"
            stroke="#14532D"
            strokeWidth="4.2"
            strokeLinecap="round"
          />
        )}
        {isAngry && !mouthOpen && !tongueOut && (
          <path
            d="M72 98 C90 76 130 76 148 98"
            stroke={isRed ? "#0F172A" : "#14532D"}
            strokeWidth="5.2"
            strokeLinecap="round"
            fill={isRed ? "#7F1D1D" : "none"}
          />
        )}

        {/* Wide-open exaggerated cartoon mouth (matches uploaded frog+tongue reference!)
            Exact anchor [data-turrr-frog-mouth="true"] marks the CENTER of the mouth
            so the giant elastic pink tongue ALWAYS emerges directly from INSIDE the mouth. */}
        {(mouthOpen || tongueOut) && (
          <g>
            {/* Outer crimson wide-open smile/yell mouth */}
            <path
              d="M66 76 C84 70 136 70 154 76 C148 112 130 122 110 122 C90 122 72 112 66 76 Z"
              fill="#881337"
              stroke="#0F172A"
              strokeWidth={isRed ? 4.2 : 2.5}
              strokeLinejoin="round"
            />
            {/* Deep throat inner silhouette */}
            <path
              d="M88 80 C98 76 122 76 132 80 C128 100 118 108 110 108 C102 108 92 100 88 80 Z"
              fill="#4C0519"
            />
            {/* Cute cartoon uvula/back-of-mouth curve */}
            <ellipse cx="110" cy="84" rx="7" ry="6" fill="#6D0827" />

            {/* Invisible exact anchor circle centered inside the open mouth */}
            <circle
              data-turrr-frog-mouth="true"
              cx="110"
              cy="106"
              r="6"
              fill="transparent"
            />

            {/* Visible pink tongue base sitting right inside the open mouth */}
            {(tongueVisibleInside || mouthOpen || tongueOut) && (
              <ellipse
                cx="110"
                cy="108"
                rx="18"
                ry="11"
                fill="#F4728A"
                stroke="#BE123C"
                strokeWidth="2.4"
              />
            )}
          </g>
        )}
      </motion.svg>
    </div>
  );
}
