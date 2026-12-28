/**
 * Original lightweight Web Audio API cartoon frog vocalization synthesizer for TURRR.
 * Generates cute, playful, organic frog cues (ribbit, croak, giggle, cheer, surprise,
 * angry croak, thinking hmm) with zero external copyrighted audio files.
 * Sounds are short, soft, and sparingly placed so they never interrupt financial details.
 */
function getAudioCtx() {
  if (typeof window === "undefined") return null;
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  try {
    return new Ctx();
  } catch {
    return null;
  }
}

function playCroakTone(ctx, { startFreq, endFreq, dur, gainPeak = 0.09, vibratoHz = 28, startOffset = 0 }) {
  const now = ctx.currentTime + startOffset;
  const osc = ctx.createOscillator();
  const lfo = ctx.createOscillator();
  const lfoGain = ctx.createGain();
  const filter = ctx.createBiquadFilter();
  const amp = ctx.createGain();

  osc.type = "sawtooth";
  osc.frequency.setValueAtTime(startFreq, now);
  osc.frequency.exponentialRampToValueAtTime(Math.max(55, endFreq), now + dur);

  // Bubbly frog throat modulation
  lfo.type = "sine";
  lfo.frequency.setValueAtTime(vibratoHz, now);
  lfoGain.gain.setValueAtTime(Math.max(12, startFreq * 0.16), now);
  lfo.connect(lfoGain);
  lfoGain.connect(osc.frequency);

  filter.type = "bandpass";
  filter.frequency.setValueAtTime(Math.min(1800, startFreq * 2.1), now);
  filter.Q.setValueAtTime(3.2, now);

  amp.gain.setValueAtTime(0.0001, now);
  amp.gain.linearRampToValueAtTime(gainPeak, now + 0.02);
  amp.gain.exponentialRampToValueAtTime(0.0001, now + dur);

  osc.connect(filter);
  filter.connect(amp);
  amp.connect(ctx.destination);

  osc.start(now);
  lfo.start(now);
  osc.stop(now + dur + 0.03);
  lfo.stop(now + dur + 0.03);
}

export function playFrogVocalCue(mood = "happy") {
  const ctx = getAudioCtx();
  if (!ctx) return;

  try {
    switch (mood) {
      case "celebrating":
        // Double joyful ribbit-cheer!
        playCroakTone(ctx, { startFreq: 210, endFreq: 390, dur: 0.12, gainPeak: 0.085, vibratoHz: 32, startOffset: 0 });
        playCroakTone(ctx, { startFreq: 260, endFreq: 480, dur: 0.16, gainPeak: 0.09, vibratoHz: 36, startOffset: 0.14 });
        break;
      case "exceeded":
        // Deep dramatic angry frog croak
        playCroakTone(ctx, { startFreq: 165, endFreq: 88, dur: 0.24, gainPeak: 0.11, vibratoHz: 38, startOffset: 0 });
        break;
      case "warning":
        // Concerned falling ribbit
        playCroakTone(ctx, { startFreq: 240, endFreq: 135, dur: 0.18, gainPeak: 0.075, vibratoHz: 24, startOffset: 0 });
        break;
      case "bank_charges":
        // Surprised upward frog chirp
        playCroakTone(ctx, { startFreq: 195, endFreq: 360, dur: 0.13, gainPeak: 0.075, vibratoHz: 26, startOffset: 0 });
        break;
      case "unusual":
        // Curious soft thinking croak
        playCroakTone(ctx, { startFreq: 170, endFreq: 215, dur: 0.16, gainPeak: 0.055, vibratoHz: 18, startOffset: 0 });
        break;
      case "advice":
        // Gentle calm soft ribbit
        playCroakTone(ctx, { startFreq: 185, endFreq: 225, dur: 0.11, gainPeak: 0.05, vibratoHz: 20, startOffset: 0 });
        break;
      case "normal":
        // Subtle friendly croak
        playCroakTone(ctx, { startFreq: 180, endFreq: 240, dur: 0.1, gainPeak: 0.045, vibratoHz: 22, startOffset: 0 });
        break;
      case "happy":
      default:
        // Cute bubbly happy ribbit
        playCroakTone(ctx, { startFreq: 200, endFreq: 340, dur: 0.12, gainPeak: 0.07, vibratoHz: 28, startOffset: 0 });
        break;
    }

    setTimeout(() => {
      try {
        ctx.close();
      } catch {
        // ignore
      }
    }, 650);
  } catch {
    try {
      ctx.close();
    } catch {
      // ignore
    }
  }
}
