export type CueType = "move" | "confirm" | "back" | "tab" | "favorite" | "launch";
export type SoundPack = "ps5" | "switch" | "obsidian";

const LS_SOUND_PACK = "vespera.soundPack.v1";

export function getSavedSoundPack(): SoundPack {
  if (typeof window === "undefined") return "ps5";
  const v = localStorage.getItem(LS_SOUND_PACK);
  if (v === "ps5" || v === "switch" || v === "obsidian") return v;
  return "ps5";
}

export function saveSoundPack(pack: SoundPack): void {
  if (typeof window !== "undefined") {
    localStorage.setItem(LS_SOUND_PACK, pack);
  }
}

interface AudioEngine {
  ctx: AudioContext;
  dryBus: GainNode;
  wetBus: GainNode;
  noiseBuffer: AudioBuffer;
}

let engine: AudioEngine | null = null;
let lastMoveAt = 0;

function createImpulseBuffer(ctx: AudioContext, durationSec: number): AudioBuffer {
  const length = Math.floor(ctx.sampleRate * durationSec);
  const impulse = ctx.createBuffer(2, length, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const data = impulse.getChannelData(ch);
    let lp = 0;
    for (let i = 0; i < length; i++) {
      const env = Math.pow(1 - i / length, 2.8);
      const white = Math.random() * 2 - 1;
      lp = lp * 0.65 + white * 0.35;
      data[i] = lp * env;
    }
  }
  return impulse;
}

function createNoiseBuffer(ctx: AudioContext): AudioBuffer {
  const length = Math.floor(ctx.sampleRate * 0.25);
  const buf = ctx.createBuffer(1, length, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < length; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  return buf;
}

function getEngine(): AudioEngine | null {
  if (typeof window === "undefined") return null;
  if (!engine) {
    const Ctor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return null;

    const ctx = new Ctor();

    // Master chain: High-pass (cut mud) -> Smooth presence notch -> Limiter
    const hpf = ctx.createBiquadFilter();
    hpf.type = "highpass";
    hpf.frequency.value = 140;

    const smoothCut = ctx.createBiquadFilter();
    smoothCut.type = "peaking";
    smoothCut.frequency.value = 4300;
    smoothCut.Q.value = 1.4;
    smoothCut.gain.value = -4.2;

    const compressor = ctx.createDynamicsCompressor();
    compressor.threshold.value = -16;
    compressor.knee.value = 12;
    compressor.ratio.value = 6;
    compressor.attack.value = 0.003;
    compressor.release.value = 0.12;

    const masterOut = ctx.createGain();
    masterOut.gain.value = 0.9;

    const dryBus = ctx.createGain();
    dryBus.gain.value = 1.0;

    const convolver = ctx.createConvolver();
    convolver.buffer = createImpulseBuffer(ctx, 0.22);

    const wetBus = ctx.createGain();
    wetBus.gain.value = 0.16;

    dryBus.connect(hpf);
    wetBus.connect(convolver);
    convolver.connect(hpf);

    hpf.connect(smoothCut);
    smoothCut.connect(compressor);
    compressor.connect(masterOut);
    masterOut.connect(ctx.destination);

    engine = {
      ctx,
      dryBus,
      wetBus,
      noiseBuffer: createNoiseBuffer(ctx),
    };
  }

  if (engine.ctx.state === "suspended") {
    void engine.ctx.resume();
  }
  return engine;
}

function routeWithPan(eng: AudioEngine, pan: number): AudioNode {
  if (typeof eng.ctx.createStereoPanner === "function") {
    const panner = eng.ctx.createStereoPanner();
    panner.pan.value = Math.max(-0.5, Math.min(0.5, pan));
    panner.connect(eng.dryBus);
    panner.connect(eng.wetBus);
    return panner;
  }
  const merger = eng.ctx.createGain();
  merger.connect(eng.dryBus);
  merger.connect(eng.wetBus);
  return merger;
}

function playNoiseTransient(
  eng: AudioEngine,
  dest: AudioNode,
  startAt: number,
  durationSec: number,
  centerHz: number,
  q: number,
  peakGain: number
) {
  const src = eng.ctx.createBufferSource();
  src.buffer = eng.noiseBuffer;

  const filter = eng.ctx.createBiquadFilter();
  filter.type = "bandpass";
  filter.frequency.setValueAtTime(centerHz, startAt);
  filter.Q.value = q;

  const env = eng.ctx.createGain();
  env.gain.setValueAtTime(0.0001, startAt);
  env.gain.linearRampToValueAtTime(peakGain, startAt + 0.0025);
  env.gain.exponentialRampToValueAtTime(0.0001, startAt + durationSec);

  src.connect(filter);
  filter.connect(env);
  env.connect(dest);

  src.start(startAt);
  src.stop(startAt + durationSec + 0.01);
}

function playSoftHarmonic(
  eng: AudioEngine,
  dest: AudioNode,
  startAt: number,
  freqStart: number,
  freqEnd: number,
  durationSec: number,
  peakGain: number,
  type: OscillatorType = "sine",
  overtoneRatio = 0,
  overtoneGain = 0
) {
  const osc = eng.ctx.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(freqStart, startAt);
  if (freqEnd !== freqStart) {
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, freqEnd), startAt + durationSec * 0.75);
  }

  const lpf = eng.ctx.createBiquadFilter();
  lpf.type = "lowpass";
  lpf.frequency.setValueAtTime(Math.min(4200, freqStart * 3.2), startAt);
  lpf.frequency.exponentialRampToValueAtTime(Math.max(400, freqEnd * 1.4), startAt + durationSec);

  const env = eng.ctx.createGain();
  env.gain.setValueAtTime(0.0001, startAt);
  env.gain.linearRampToValueAtTime(peakGain, startAt + 0.004);
  env.gain.exponentialRampToValueAtTime(0.0001, startAt + durationSec);

  osc.connect(lpf);
  lpf.connect(env);
  env.connect(dest);
  osc.start(startAt);
  osc.stop(startAt + durationSec + 0.02);

  if (overtoneRatio > 0 && overtoneGain > 0) {
    const over = eng.ctx.createOscillator();
    over.type = "sine";
    over.frequency.setValueAtTime(freqStart * overtoneRatio, startAt);
    const overEnv = eng.ctx.createGain();
    overEnv.gain.setValueAtTime(0.0001, startAt);
    overEnv.gain.linearRampToValueAtTime(overtoneGain, startAt + 0.003);
    overEnv.gain.exponentialRampToValueAtTime(0.0001, startAt + durationSec * 0.45);
    over.connect(overEnv);
    overEnv.connect(dest);
    over.start(startAt);
    over.stop(startAt + durationSec * 0.5);
  }
}

export function playUiCue(
  type: CueType,
  enabled: boolean,
  pack: SoundPack = "ps5",
  pan = 0
): void {
  if (!enabled) return;
  const eng = getEngine();
  if (!eng) return;

  const now = eng.ctx.currentTime + 0.002;
  const dest = routeWithPan(eng, pan);
  const jitter = 1 + (Math.random() - 0.5) * 0.04;

  switch (type) {
    case "move": {
      if (performance.now() - lastMoveAt < 34) return;
      lastMoveAt = performance.now();

      if (pack === "switch") {
        // Tactile wooden-plastic Switch "tock"
        playNoiseTransient(eng, dest, now, 0.014, 1950 * jitter, 3.6, 0.14);
        playSoftHarmonic(eng, dest, now, 320 * jitter, 145, 0.032, 0.09, "triangle");
      } else if (pack === "obsidian") {
        // Ultra-crisp brushed glass micro-tick
        playNoiseTransient(eng, dest, now, 0.011, 2700 * jitter, 4.5, 0.11);
        playSoftHarmonic(eng, dest, now, 880 * jitter, 520, 0.024, 0.045, "sine");
      } else {
        // PS5 warm matte damped tap
        playNoiseTransient(eng, dest, now, 0.016, 1450 * jitter, 2.8, 0.12);
        playSoftHarmonic(eng, dest, now, 240 * jitter, 120, 0.036, 0.08, "sine", 2.0, 0.018);
      }
      break;
    }

    case "tab": {
      // Soft shoulder-button air swipe + harmonic glass overtone
      playNoiseTransient(eng, dest, now, 0.055, pack === "switch" ? 1500 : 1200, 1.8, 0.08);
      playSoftHarmonic(
        eng,
        dest,
        now,
        pack === "switch" ? 587 : 494,
        pack === "switch" ? 659 : 554,
        0.075,
        0.06,
        "sine",
        2.0,
        0.015
      );
      break;
    }

    case "confirm": {
      // Physical click transient + warm marimba/glass bloom
      playNoiseTransient(eng, dest, now, 0.014, 2100, 3.0, 0.1);
      const base = pack === "switch" ? 659.25 : pack === "obsidian" ? 783.99 : 523.25;
      playSoftHarmonic(eng, dest, now, base, base, 0.14, 0.08, "sine", 2.756, 0.022);
      playSoftHarmonic(eng, dest, now + 0.022, base * 1.498, base * 1.498, 0.16, 0.045, "sine");
      break;
    }

    case "back": {
      // Warm descending settle thock
      playNoiseTransient(eng, dest, now, 0.018, 950, 2.2, 0.09);
      const base = pack === "switch" ? 440 : 370;
      playSoftHarmonic(eng, dest, now, base, base * 0.68, 0.095, 0.075, "triangle");
      break;
    }

    case "favorite": {
      // Delicate rewarding fifth chime
      playSoftHarmonic(eng, dest, now, 783.99, 783.99, 0.18, 0.055, "sine", 2.0, 0.015);
      playSoftHarmonic(eng, dest, now + 0.048, 1174.66, 1174.66, 0.24, 0.045, "sine");
      break;
    }

    case "launch": {
      // Signature console launch chord: soft sub impact + staggered wide triad shimmer
      playNoiseTransient(eng, dest, now, 0.022, 1300, 2.0, 0.11);
      playSoftHarmonic(eng, dest, now, 130.81, 130.81, 0.48, 0.11, "triangle");
      playSoftHarmonic(eng, dest, now, 261.63, 261.63, 0.44, 0.07, "sine");
      playSoftHarmonic(eng, dest, now + 0.03, 392.0, 392.0, 0.48, 0.055, "sine");
      playSoftHarmonic(eng, dest, now + 0.07, 587.33, 587.33, 0.56, 0.045, "sine", 2.0, 0.012);
      break;
    }
  }
}