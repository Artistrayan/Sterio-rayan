import type {
  AcousticStats,
  HarmonyMode,
  MasteringSettings,
  MixerSettings,
  MusicalKey,
  MusicArrangement,
  ReverbType,
  ScaleType,
  VocalSettings,
} from '../types/studio';
import {
  frequencyToMidi,
  getScaleHarmonySemitones,
  midiToNoteInfo,
  quantizeMidiToScale,
} from './musicTheory';
import { detectPitch } from './pitchDetector';
import { scheduleBackingIntoOfflineContext } from './backingSynth';

export function dbToGain(db: number): number {
  return Math.pow(10, db / 20);
}

export function gainToDb(gain: number): number {
  if (gain <= 1e-6) return -96;
  return 20 * Math.log10(gain);
}

/**
 * Generates a realistic algorithmic stereo impulse response for convolution reverb.
 */
export function createReverbImpulse(
  ctx: BaseAudioContext,
  type: ReverbType,
  decaySec: number
): AudioBuffer {
  const sampleRate = ctx.sampleRate;
  const presets: Record<ReverbType, { dur: number; preDelay: number; damp: number; early: number }> = {
    room: { dur: Math.max(0.5, decaySec * 0.55), preDelay: 0.008, damp: 0.55, early: 0.38 },
    plate: { dur: Math.max(0.9, decaySec * 0.9), preDelay: 0.015, damp: 0.25, early: 0.28 },
    hall: { dur: Math.max(1.4, decaySec * 1.15), preDelay: 0.028, damp: 0.38, early: 0.32 },
    cathedral: { dur: Math.max(2.4, decaySec * 1.55), preDelay: 0.042, damp: 0.45, early: 0.22 },
  };
  const p = presets[type];
  const length = Math.min(Math.floor(sampleRate * p.dur), sampleRate * 5);
  const preDelaySamples = Math.floor(sampleRate * p.preDelay);
  const buffer = ctx.createBuffer(2, length, sampleRate);

  for (let ch = 0; ch < 2; ch++) {
    const data = buffer.getChannelData(ch);
    let lp = 0;
    let seed = ch === 0 ? 1337 : 7331;
    const rand = () => {
      seed = (seed * 16807) % 2147483647;
      return (seed - 1) / 1073741823.5 - 1;
    };

    for (let i = 0; i < length; i++) {
      if (i < preDelaySamples) {
        data[i] = 0;
        continue;
      }
      const t = (i - preDelaySamples) / Math.max(1, length - preDelaySamples);
      const env = Math.pow(1 - t, 2.3);
      const white = rand();
      // Simple one-pole low-pass for progressive high-frequency damping
      const coeff = Math.min(0.92, p.damp + t * 0.45);
      lp = lp * coeff + white * (1 - coeff);
      data[i] = lp * env;
    }

    // Add sparse early reflections for spatial realism
    const reflectionTimes = ch === 0 ? [0.011, 0.019, 0.031, 0.047] : [0.014, 0.023, 0.036, 0.052];
    reflectionTimes.forEach((rt, idx) => {
      const pos = preDelaySamples + Math.floor(rt * sampleRate);
      if (pos < length) {
        data[pos] += p.early * Math.pow(0.7, idx) * (ch === 0 ? 1 : -1);
      }
    });
  }
  return buffer;
}

/**
 * Generates a musical soft-clipping tube warmth curve for WaveShaperNode.
 */
export function createWarmthCurve(amount: number): Float32Array<ArrayBuffer> {
  const n = 2048;
  const arrayBuffer = new ArrayBuffer(n * Float32Array.BYTES_PER_ELEMENT);
  const curve = new Float32Array(arrayBuffer);
  const drive = 1 + (Math.max(0, Math.min(100, amount)) / 100) * 3.8;
  const norm = Math.tanh(drive);
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / (n - 1) - 1;
    // Slight even-harmonic asymmetry for tube character
    curve[i] = (Math.tanh(x * drive + 0.04 * (amount / 100) * x * x) / norm) * 0.96;
  }
  return curve;
}

/**
 * Gentle soft limiter curve to avoid harsh digital clipping on master output.
 */
export function createLimiterCurve(drive: number): Float32Array<ArrayBuffer> {
  const n = 2048;
  const arrayBuffer = new ArrayBuffer(n * Float32Array.BYTES_PER_ELEMENT);
  const curve = new Float32Array(arrayBuffer);
  const k = 1 + (drive / 100) * 2.2;
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / (n - 1) - 1;
    curve[i] = Math.tanh(x * k) / Math.tanh(k);
  }
  return curve;
}

/**
 * Computes real acoustic metrics from a recorded vocal buffer for AI coaching & UI display.
 */
export function analyzeVocalBuffer(
  buffer: AudioBuffer,
  key: MusicalKey,
  scale: ScaleType
): AcousticStats {
  const data = buffer.getChannelData(0);
  const sr = buffer.sampleRate;
  const len = data.length;

  let peak = 0;
  let sumSq = 0;
  let clipCount = 0;
  // Energy estimation for mud (~<350Hz) and brightness (~>2.5kHz) via simple filters
  let lpState = 0;
  let lpEnergy = 0;
  let hpState = 0;
  let prevSample = 0;
  let hpEnergy = 0;

  const lpAlpha = Math.exp((-2 * Math.PI * 350) / sr);
  const hpAlpha = Math.exp((-2 * Math.PI * 2400) / sr);

  for (let i = 0; i < len; i++) {
    const x = data[i];
    const ax = Math.abs(x);
    if (ax > peak) peak = ax;
    if (ax >= 0.985) clipCount++;
    sumSq += x * x;

    lpState = lpAlpha * lpState + (1 - lpAlpha) * x;
    lpEnergy += lpState * lpState;

    hpState = hpAlpha * (hpState + x - prevSample);
    prevSample = x;
    hpEnergy += hpState * hpState;
  }

  const rms = Math.sqrt(sumSq / Math.max(1, len));
  const peakDb = gainToDb(peak);
  const rmsDb = gainToDb(rms);
  const crestDb = Math.max(0, peakDb - rmsDb);
  const mudRatio = sumSq > 1e-9 ? Math.min(1, lpEnergy / sumSq) : 0;
  const brightnessRatio = sumSq > 1e-9 ? Math.min(1, hpEnergy / sumSq) : 0;

  // Frame-wise pitch sampling
  const frameSize = 2048;
  const hop = Math.floor(sr * 0.08);
  const freqs: number[] = [];
  const errors: number[] = [];
  const frame = new Float32Array(frameSize);

  for (let start = 0; start + frameSize < len; start += hop) {
    frame.set(data.subarray(start, start + frameSize));
    const p = detectPitch(frame, sr);
    if (p && p.clarity > 0.65) {
      freqs.push(p.frequency);
      const midi = frequencyToMidi(p.frequency);
      const q = quantizeMidiToScale(midi, key, scale);
      errors.push(Math.abs(q.centsError));
    }
  }

  let medianPitchHz: number | null = null;
  let detectedNote: string | null = null;
  let avgPitchErrorCents: number | null = null;

  if (freqs.length > 0) {
    const sorted = [...freqs].sort((a, b) => a - b);
    medianPitchHz = sorted[Math.floor(sorted.length / 2)];
    const info = midiToNoteInfo(Math.round(frequencyToMidi(medianPitchHz)));
    detectedNote = `${info.persianNote} (${info.noteName})`;
    avgPitchErrorCents = errors.reduce((a, b) => a + b, 0) / errors.length;
  }

  return {
    peakDb,
    rmsDb,
    crestDb,
    medianPitchHz,
    detectedNote,
    mudRatio,
    brightnessRatio,
    avgPitchErrorCents,
    clipCount,
    duration: buffer.duration,
  };
}

/**
 * Simple smooth noise-gate / breath reducer applied in-place on a mono Float32Array.
 */
export function applyNoiseGate(
  samples: Float32Array,
  sampleRate: number,
  amount0to100: number
): void {
  if (amount0to100 <= 2) return;
  const threshold = 0.0025 + (amount0to100 / 100) * 0.028;
  const floorGain = 1 - (amount0to100 / 100) * 0.85;
  const attack = Math.exp(-1 / (sampleRate * 0.006));
  const release = Math.exp(-1 / (sampleRate * 0.095));
  let env = 0;
  let gain = 1;

  for (let i = 0; i < samples.length; i++) {
    const abs = Math.abs(samples[i]);
    env = abs > env ? attack * env + (1 - attack) * abs : release * env + (1 - release) * abs;
    const target = env >= threshold ? 1 : floorGain;
    gain = target > gain ? 0.96 * gain + 0.04 * target : 0.996 * gain + 0.004 * target;
    samples[i] *= gain;
  }
}

/**
 * Smooth dual-delay-tap granular pitch shifter using Hann windows.
 * Supports time-varying pitchRatioFn(sampleIndex) for Auto-Tune pitch correction & gender shift!
 */
export function granularPitchShift(
  input: Float32Array,
  sampleRate: number,
  ratioAtSample: (idx: number) => number,
  grainMs = 56
): Float32Array {
  const len = input.length;
  const output = new Float32Array(len);
  const grainSize = Math.max(512, Math.floor((sampleRate * grainMs) / 1000));
  const half = grainSize / 2;

  let phase1 = 0;
  let phase2 = half;
  let offset1 = 0;
  let offset2 = 0;

  const readLinear = (pos: number): number => {
    if (pos < 0 || pos >= len - 1) return 0;
    const i0 = Math.floor(pos);
    const frac = pos - i0;
    return input[i0] * (1 - frac) + input[i0 + 1] * frac;
  };

  for (let i = 0; i < len; i++) {
    const ratio = Math.max(0.45, Math.min(2.2, ratioAtSample(i)));
    const delta = 1 - ratio;

    // Grain 1 window (0..grainSize -> Hann 0..1..0)
    const w1 = 0.5 * (1 - Math.cos((2 * Math.PI * phase1) / grainSize));
    const w2 = 0.5 * (1 - Math.cos((2 * Math.PI * phase2) / grainSize));

    const r1 = i - offset1;
    const r2 = i - offset2;
    output[i] = readLinear(r1) * w1 + readLinear(r2) * w2;

    phase1 += 1;
    offset1 += delta;
    if (phase1 >= grainSize) {
      phase1 -= grainSize;
      offset1 = 0;
    }

    phase2 += 1;
    offset2 += delta;
    if (phase2 >= grainSize) {
      phase2 -= grainSize;
      offset2 = 0;
    }
  }
  return output;
}

/**
 * Generates an Auto-Tuned mono vocal buffer AND optional stereo harmony buffer.
 * Works directly on recorded AudioBuffers with real musical scale quantization.
 */
export function renderVocalPitchAndHarmony(
  ctx: BaseAudioContext,
  sourceBuffer: AudioBuffer,
  settings: VocalSettings,
  key: MusicalKey,
  scale: ScaleType
): { leadBuffer: AudioBuffer; harmonyBuffer: AudioBuffer | null } {
  const sr = sourceBuffer.sampleRate;
  const len = sourceBuffer.length;
  const rawMono = new Float32Array(len);
  const src0 = sourceBuffer.getChannelData(0);
  if (sourceBuffer.numberOfChannels > 1) {
    const src1 = sourceBuffer.getChannelData(1);
    for (let i = 0; i < len; i++) rawMono[i] = (src0[i] + src1[i]) * 0.5;
  } else {
    rawMono.set(src0);
  }

  // Apply gentle noise gate first so background hiss doesn't get boosted by compression
  applyNoiseGate(rawMono, sr, settings.noiseGate);

  const needsPitchAnalysis =
    (settings.autoTuneEnabled && settings.autoTuneStrength > 3) ||
    settings.harmonyMode !== 'off';

  const hop = Math.floor(sr * 0.025); // 25ms control hop
  const frameSize = 2048;
  const numFrames = Math.ceil(len / hop);
  const frameRatios = new Float32Array(numFrames);
  const frameMidi = new Float32Array(numFrames);
  frameRatios.fill(1);
  frameMidi.fill(0);

  if (needsPitchAnalysis) {
    const frameBuf = new Float32Array(frameSize);
    const strength = settings.autoTuneEnabled ? settings.autoTuneStrength / 100 : 0;
    const speedFactor = 0.14 + (settings.autoTuneSpeed / 100) * 0.72;
    let smoothedSemiShift = 0;

    for (let f = 0; f < numFrames; f++) {
      const start = Math.min(len - frameSize, Math.max(0, f * hop - frameSize / 2));
      if (len >= frameSize) {
        frameBuf.set(rawMono.subarray(start, start + frameSize));
        const detected = detectPitch(frameBuf, sr);
        if (detected && detected.clarity > 0.58) {
          const midi = frequencyToMidi(detected.frequency);
          frameMidi[f] = midi;
          const q = quantizeMidiToScale(midi, key, scale);
          const targetSemiShift = (q.targetMidi - midi) * strength;
          // Limit sudden octave glitches
          const clampedShift = Math.max(-2.5, Math.min(2.5, targetSemiShift));
          smoothedSemiShift += (clampedShift - smoothedSemiShift) * speedFactor;
        } else {
          // Relax smoothly back to 0 during unvoiced consonants/silence
          smoothedSemiShift *= 0.85;
        }
      }
      frameRatios[f] = Math.pow(2, smoothedSemiShift / 12);
    }
  }

  const genderShiftRatio = Math.pow(2, settings.pitchShift / 12);
  const shouldProcessLead =
    (settings.autoTuneEnabled && settings.autoTuneStrength > 3) ||
    Math.abs(settings.pitchShift) > 0.01;

  const leadMono = shouldProcessLead
    ? granularPitchShift(
        rawMono,
        sr,
        (idx) => {
          const fPos = idx / hop;
          const f0 = Math.min(numFrames - 1, Math.floor(fPos));
          const f1 = Math.min(numFrames - 1, f0 + 1);
          const frac = fPos - f0;
          const tuneRatio = frameRatios[f0] * (1 - frac) + frameRatios[f1] * frac;
          return tuneRatio * genderShiftRatio;
        },
        Math.abs(settings.pitchShift) > 2 ? 64 : 50
      )
    : rawMono;

  const leadBuffer = ctx.createBuffer(2, len, sr);
  leadBuffer.getChannelData(0).set(leadMono);
  leadBuffer.getChannelData(1).set(leadMono);

  // Build stereo harmony buffer (supports third, fifth, octave, male_backing, female_backing, duet_mf, choir + independent male/female toggles & ADT double track)
  const hv = settings.harmonyVoices;
  const hasAnyHarmony =
    (settings.harmonyMode !== 'off' || hv.femaleBacking || hv.maleBacking || hv.doubleTrack) &&
    (settings.harmonyMix > 1 || hv.doubleTrack);

  let harmonyBuffer: AudioBuffer | null = null;
  if (hasAnyHarmony) {
    harmonyBuffer = ctx.createBuffer(2, len, sr);
    const outL = harmonyBuffer.getChannelData(0);
    const outR = harmonyBuffer.getChannelData(1);

    const buildVoice = (
      mode: 'third' | 'fifth' | 'octave' | 'low_third' | 'fourth_down',
      fallbackSemi: number
    ) => {
      const semiArr = new Float32Array(numFrames);
      semiArr.fill(fallbackSemi);
      for (let f = 0; f < numFrames; f++) {
        const m = frameMidi[f];
        if (m > 20) {
          if (mode === 'third') {
            semiArr[f] = getScaleHarmonySemitones(m, key, scale, 2);
          } else if (mode === 'low_third') {
            semiArr[f] = getScaleHarmonySemitones(m, key, scale, -2);
          } else if (mode === 'fourth_down') {
            semiArr[f] = getScaleHarmonySemitones(m, key, scale, -3);
          } else if (mode === 'fifth') {
            semiArr[f] = getScaleHarmonySemitones(m, key, scale, 4);
          } else {
            semiArr[f] = -12;
          }
        }
      }
      return granularPitchShift(
        leadMono,
        sr,
        (idx) => {
          const fIdx = Math.min(numFrames - 1, Math.floor(idx / hop));
          return Math.pow(2, semiArr[fIdx] / 12);
        },
        62
      );
    };

    // Quick one-pole timbre shaping helpers (female: brighter/airy, male: warmer/deeper)
    const brighten = (buf: Float32Array): Float32Array => {
      const out = new Float32Array(buf.length);
      let prev = 0;
      for (let i = 0; i < buf.length; i++) {
        const hp = buf[i] - prev;
        prev = buf[i] * 0.68 + prev * 0.32;
        out[i] = buf[i] * 0.72 + hp * 0.45;
      }
      return out;
    };
    const warmUp = (buf: Float32Array): Float32Array => {
      const out = new Float32Array(buf.length);
      let lp = 0;
      for (let i = 0; i < buf.length; i++) {
        lp = lp * 0.78 + buf[i] * 0.22;
        out[i] = lp * 0.92 + buf[i] * 0.35;
      }
      return out;
    };

    const panMix = (
      voice: Float32Array,
      gain: number,
      pan: number,
      delaySamples: number
    ) => {
      const gL = gain * Math.cos(((pan + 1) * Math.PI) / 4);
      const gR = gain * Math.sin(((pan + 1) * Math.PI) / 4);
      for (let i = 0; i < len; i++) {
        const src = i >= delaySamples ? voice[i - delaySamples] : 0;
        outL[i] += src * gL;
        outR[i] += src * gR;
      }
    };

    const spread = hv.stereoSpread / 100;
    const mode: HarmonyMode = settings.harmonyMode;
    const fLevel = (hv.femaleLevel / 100) * 0.82;
    const mLevel = (hv.maleLevel / 100) * 0.86;
    const fPan = Math.max(-1, Math.min(1, hv.femalePan * spread));
    const mPan = Math.max(-1, Math.min(1, hv.malePan * spread));

    if (mode === 'third') {
      panMix(brighten(buildVoice('third', 4)), fLevel, fPan || -0.35 * spread, Math.floor(sr * 0.015));
    } else if (mode === 'fifth') {
      panMix(buildVoice('fifth', 7), 0.78, 0.42 * spread, Math.floor(sr * 0.018));
    } else if (mode === 'octave') {
      panMix(warmUp(buildVoice('octave', -12)), mLevel, 0, Math.floor(sr * 0.012));
    } else if (mode === 'female_backing') {
      panMix(brighten(buildVoice('third', 4)), fLevel, -0.55 * spread, Math.floor(sr * 0.017));
      panMix(brighten(buildVoice('fifth', 7)), fLevel * 0.6, 0.48 * spread, Math.floor(sr * 0.024));
    } else if (mode === 'male_backing') {
      panMix(warmUp(buildVoice('low_third', -3)), mLevel, 0.45 * spread, Math.floor(sr * 0.019));
      panMix(warmUp(buildVoice('octave', -12)), mLevel * 0.65, -0.35 * spread, Math.floor(sr * 0.026));
    } else if (mode === 'duet_mf') {
      panMix(brighten(buildVoice('third', 4)), fLevel * 0.95, -0.6 * spread, Math.floor(sr * 0.017));
      panMix(warmUp(buildVoice('fourth_down', -5)), mLevel * 0.95, 0.6 * spread, Math.floor(sr * 0.023));
    } else if (mode === 'choir') {
      panMix(brighten(buildVoice('third', 4)), fLevel * 0.75, -0.7 * spread, Math.floor(sr * 0.016));
      panMix(warmUp(buildVoice('low_third', -3)), mLevel * 0.72, 0.68 * spread, Math.floor(sr * 0.022));
      panMix(brighten(buildVoice('fifth', 7)), fLevel * 0.48, 0.32 * spread, Math.floor(sr * 0.029));
      panMix(warmUp(buildVoice('octave', -12)), mLevel * 0.42, -0.28 * spread, Math.floor(sr * 0.013));
    }

    // Independent female/male backing switches layered on top when toggled explicitly
    if (hv.femaleBacking && mode !== 'female_backing' && mode !== 'duet_mf' && mode !== 'choir') {
      panMix(brighten(buildVoice('third', 4)), fLevel * 0.78, fPan, Math.floor(sr * 0.018));
    }
    if (hv.maleBacking && mode !== 'male_backing' && mode !== 'duet_mf' && mode !== 'choir') {
      panMix(warmUp(buildVoice('low_third', -3)), mLevel * 0.78, mPan, Math.floor(sr * 0.025));
    }

    // Subtle ADT stereo double-tracking for instant thick commercial lead sound
    if (hv.doubleTrack) {
      const adtL = Math.floor(sr * 0.019);
      const adtR = Math.floor(sr * 0.027);
      for (let i = 0; i < len; i++) {
        outL[i] += (i >= adtL ? leadMono[i - adtL] : 0) * 0.34;
        outR[i] += (i >= adtR ? leadMono[i - adtR] : 0) * 0.34;
      }
    }
  }

  return { leadBuffer, harmonyBuffer };
}

export interface LiveVocalChainNodes {
  input: GainNode;
  output: GainNode;
  update: (s: VocalSettings, bypass: boolean, bpm: number) => void;
  setReverbImpulse: (type: ReverbType, decay: number) => void;
  dispose: () => void;
}

/**
 * Connects a real-time Web Audio vocal processing chain into the target AudioContext.
 */
export function createVocalChain(
  ctx: BaseAudioContext,
  initial: VocalSettings,
  bpm: number
): LiveVocalChainNodes {
  const input = ctx.createGain();
  const output = ctx.createGain();
  const dryBypass = ctx.createGain();
  const wetChain = ctx.createGain();

  const hpf = ctx.createBiquadFilter();
  hpf.type = 'highpass';
  hpf.Q.value = 0.7;

  // Formant / Gender tonal sculpting filters
  const formantLow = ctx.createBiquadFilter();
  formantLow.type = 'peaking';
  formantLow.frequency.value = 210;
  formantLow.Q.value = 1.0;

  const formantHigh = ctx.createBiquadFilter();
  formantHigh.type = 'peaking';
  formantHigh.frequency.value = 2200;
  formantHigh.Q.value = 1.1;

  // 5-Band Vocal EQ
  const eqLow = ctx.createBiquadFilter();
  eqLow.type = 'lowshelf';
  eqLow.frequency.value = 110;

  const eqMud = ctx.createBiquadFilter();
  eqMud.type = 'peaking';
  eqMud.frequency.value = 280;
  eqMud.Q.value = 1.4;

  const eqMid = ctx.createBiquadFilter();
  eqMid.type = 'peaking';
  eqMid.frequency.value = 1050;
  eqMid.Q.value = 1.1;

  const eqPresence = ctx.createBiquadFilter();
  eqPresence.type = 'peaking';
  eqPresence.frequency.value = 3500;
  eqPresence.Q.value = 1.0;

  const eqAir = ctx.createBiquadFilter();
  eqAir.type = 'highshelf';
  eqAir.frequency.value = 9500;

  // De-Esser attenuation shelf
  const deEsser = ctx.createBiquadFilter();
  deEsser.type = 'peaking';
  deEsser.frequency.value = 6600;
  deEsser.Q.value = 2.6;

  // Tube Warmth saturator
  const warmth = ctx.createWaveShaper();
  warmth.oversample = '2x';

  // Compressor
  const comp = ctx.createDynamicsCompressor();
  comp.attack.value = 0.008;
  comp.release.value = 0.14;
  comp.knee.value = 14;

  const makeup = ctx.createGain();

  // Reverb send
  const reverbSend = ctx.createGain();
  const convolver = ctx.createConvolver();
  convolver.buffer = createReverbImpulse(ctx, initial.reverbType, initial.reverbDecay);
  const reverbReturn = ctx.createGain();

  // Delay send
  const delaySend = ctx.createGain();
  const delayNode = ctx.createDelay(2.0);
  const delayFeedback = ctx.createGain();
  const delayFilter = ctx.createBiquadFilter();
  delayFilter.type = 'lowpass';
  delayFilter.frequency.value = 3200;
  const delayReturn = ctx.createGain();

  // Dry bypass path
  input.connect(dryBypass);
  dryBypass.connect(output);

  // Serial wet path
  input.connect(hpf);
  hpf.connect(formantLow);
  formantLow.connect(formantHigh);
  formantHigh.connect(eqLow);
  eqLow.connect(eqMud);
  eqMud.connect(eqMid);
  eqMid.connect(eqPresence);
  eqPresence.connect(eqAir);
  eqAir.connect(deEsser);
  deEsser.connect(warmth);
  warmth.connect(comp);
  comp.connect(makeup);
  makeup.connect(wetChain);
  wetChain.connect(output);

  // Parallel Reverb
  makeup.connect(reverbSend);
  reverbSend.connect(convolver);
  convolver.connect(reverbReturn);
  reverbReturn.connect(output);

  // Parallel Delay
  makeup.connect(delaySend);
  delaySend.connect(delayNode);
  delayNode.connect(delayFilter);
  delayFilter.connect(delayFeedback);
  delayFeedback.connect(delayNode);
  delayFilter.connect(delayReturn);
  delayReturn.connect(output);

  let currentReverbKey = `${initial.reverbType}_${initial.reverbDecay.toFixed(1)}`;

  const setReverbImpulse = (type: ReverbType, decay: number) => {
    const key = `${type}_${decay.toFixed(1)}`;
    if (key === currentReverbKey) return;
    currentReverbKey = key;
    convolver.buffer = createReverbImpulse(ctx, type, decay);
  };

  const update = (s: VocalSettings, bypass: boolean, currentBpm: number) => {
    const now = ctx.currentTime;
    dryBypass.gain.setTargetAtTime(bypass ? 1 : 0, now, 0.02);
    wetChain.gain.setTargetAtTime(bypass ? 0 : 1, now, 0.02);

    hpf.frequency.setTargetAtTime(Math.max(50, Math.min(200, s.highPassHz)), now, 0.02);

    // Formant tilt (negative = warmer/male, positive = brighter/female)
    const f = s.formantShift / 100;
    formantLow.gain.setTargetAtTime(-f * 4.5, now, 0.03);
    formantHigh.gain.setTargetAtTime(f * 5.0, now, 0.03);

    eqLow.gain.setTargetAtTime(s.eqLow, now, 0.02);
    eqMud.gain.setTargetAtTime(s.eqMud, now, 0.02);
    eqMid.gain.setTargetAtTime(s.eqMid, now, 0.02);
    eqPresence.gain.setTargetAtTime(s.eqPresence, now, 0.02);
    eqAir.gain.setTargetAtTime(s.eqAir, now, 0.02);

    deEsser.gain.setTargetAtTime(-(s.deEsser / 100) * 7.5, now, 0.02);
    warmth.curve = createWarmthCurve(s.warmth);

    const compAmt = s.compressor / 100;
    comp.threshold.setTargetAtTime(-8 - compAmt * 28, now, 0.02);
    comp.ratio.setTargetAtTime(1.5 + compAmt * 6.5, now, 0.02);
    makeup.gain.setTargetAtTime(dbToGain(compAmt * 6.5), now, 0.02);

    setReverbImpulse(s.reverbType, s.reverbDecay);
    reverbSend.gain.setTargetAtTime(bypass ? 0 : (s.reverbMix / 100) * 0.65, now, 0.03);
    reverbReturn.gain.setTargetAtTime(bypass ? 0 : 1, now, 0.03);

    const beatSec = 60 / Math.max(50, currentBpm);
    const delayTime =
      s.delayDivision === '1/4'
        ? beatSec
        : s.delayDivision === '1/8d'
          ? beatSec * 0.75
          : beatSec * 0.5;
    delayNode.delayTime.setTargetAtTime(Math.min(1.6, delayTime), now, 0.04);
    delayFeedback.gain.setTargetAtTime(Math.min(0.72, s.delayFeedback / 100), now, 0.03);
    delaySend.gain.setTargetAtTime(bypass ? 0 : (s.delayMix / 100) * 0.55, now, 0.03);
    delayReturn.gain.setTargetAtTime(bypass ? 0 : 1, now, 0.03);
  };

  update(initial, false, bpm);

  return {
    input,
    output,
    update,
    setReverbImpulse,
    dispose: () => {
      try {
        input.disconnect();
        output.disconnect();
      } catch {
        // Already disconnected
      }
    },
  };
}

/**
 * Converts an AudioBuffer to a downloadable 16-bit PCM Stereo WAV Blob.
 */
export function audioBufferToWavBlob(buffer: AudioBuffer): Blob {
  const numChannels = Math.min(2, buffer.numberOfChannels);
  const sampleRate = buffer.sampleRate;
  const numFrames = buffer.length;
  const bytesPerSample = 2;
  const blockAlign = numChannels * bytesPerSample;
  const dataSize = numFrames * blockAlign;
  const arrayBuffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(arrayBuffer);

  const writeStr = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  const channels: Float32Array[] = [];
  for (let c = 0; c < numChannels; c++) {
    channels.push(buffer.getChannelData(c));
  }

  let offset = 44;
  for (let i = 0; i < numFrames; i++) {
    for (let c = 0; c < numChannels; c++) {
      const sample = Math.max(-1, Math.min(1, channels[c][i]));
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      offset += 2;
    }
  }

  return new Blob([arrayBuffer], { type: 'audio/wav' });
}

/**
 * Renders the full mastered song (or vocal-only stem) offline to a crisp WAV Blob.
 */
export async function renderMasterWav(params: {
  vocalBuffer: AudioBuffer | null;
  backingBuffer: AudioBuffer | null;
  arrangement: MusicArrangement;
  vocalSettings: VocalSettings;
  mixer: MixerSettings;
  mastering: MasteringSettings;
  vocalOnly?: boolean;
  includeRaw?: boolean;
}): Promise<Blob> {
  const {
    vocalBuffer,
    backingBuffer,
    arrangement,
    vocalSettings,
    mixer,
    mastering,
    vocalOnly = false,
    includeRaw = false,
  } = params;

  const sr = 44100;
  const beatsPerBar = arrangement.meter === '6/8' ? 3 : 4;
  const barSec = (60 / Math.max(50, arrangement.bpm)) * beatsPerBar;
  const minDur = Math.max(barSec * 4, 10);
  const vocalDur = vocalBuffer ? vocalBuffer.duration + 2.2 : 0;
  const backingDur =
    !vocalOnly && arrangement.sourceMode === 'upload' && backingBuffer
      ? Math.max(0, backingBuffer.duration - arrangement.uploadStartOffset)
      : 0;
  const duration = Math.min(360, Math.max(minDur, vocalDur, backingDur));

  const offline = new OfflineAudioContext(2, Math.ceil(duration * sr), sr);

  // Master bus
  const masterGain = offline.createGain();
  const targetDb =
    mastering.target === 'loud' ? 2.5 : mastering.target === 'streaming' ? 1.0 : -0.5;
  masterGain.gain.value = mastering.enabled ? dbToGain(targetDb) : 1.0;

  const tiltLow = offline.createBiquadFilter();
  tiltLow.type = 'lowshelf';
  tiltLow.frequency.value = 180;
  tiltLow.gain.value = mastering.enabled
    ? mastering.tilt === 'warm'
      ? 2.0
      : mastering.tilt === 'bright'
        ? -1.2
        : 0
    : 0;

  const tiltHigh = offline.createBiquadFilter();
  tiltHigh.type = 'highshelf';
  tiltHigh.frequency.value = 6500;
  tiltHigh.gain.value = mastering.enabled
    ? mastering.tilt === 'bright'
      ? 2.4
      : mastering.tilt === 'warm'
        ? -0.8
        : 0.5
    : 0;

  const limiter = offline.createDynamicsCompressor();
  limiter.threshold.value = mastering.enabled ? -3.0 - (mastering.limiterDrive / 100) * 5 : -1;
  limiter.ratio.value = mastering.enabled ? 12 : 4;
  limiter.attack.value = 0.002;
  limiter.release.value = 0.08;

  const softClip = offline.createWaveShaper();
  softClip.curve = createLimiterCurve(mastering.enabled ? mastering.limiterDrive * 0.45 : 0);

  masterGain.connect(tiltLow);
  tiltLow.connect(tiltHigh);
  tiltHigh.connect(limiter);
  limiter.connect(softClip);
  softClip.connect(offline.destination);

  const anySolo = mixer.vocalSolo || mixer.harmonySolo || mixer.musicSolo;

  // Vocal + Harmony
  if (vocalBuffer) {
    const showVocal = !mixer.vocalMute && (!anySolo || mixer.vocalSolo);
    const showHarmony = !mixer.harmonyMute && (!anySolo || mixer.harmonySolo);

    const processed = includeRaw
      ? { leadBuffer: vocalBuffer, harmonyBuffer: null }
      : renderVocalPitchAndHarmony(
          offline,
          vocalBuffer,
          vocalSettings,
          arrangement.key,
          arrangement.scale
        );

    if (showVocal) {
      const leadSrc = offline.createBufferSource();
      leadSrc.buffer = processed.leadBuffer;
      const chain = createVocalChain(offline, vocalSettings, arrangement.bpm);
      chain.update(vocalSettings, includeRaw, arrangement.bpm);

      const vGain = offline.createGain();
      vGain.gain.value = mixer.vocalGain;
      const vPan = offline.createStereoPanner();
      vPan.pan.value = mixer.vocalPan;

      leadSrc.connect(chain.input);
      chain.output.connect(vGain);
      vGain.connect(vPan);
      vPan.connect(masterGain);
      leadSrc.start(0);
    }

    if (showHarmony && processed.harmonyBuffer && !includeRaw) {
      const hSrc = offline.createBufferSource();
      hSrc.buffer = processed.harmonyBuffer;
      const hFilter = offline.createBiquadFilter();
      hFilter.type = 'lowpass';
      hFilter.frequency.value = 7200;
      const hGain = offline.createGain();
      hGain.gain.value = (vocalSettings.harmonyMix / 100) * mixer.harmonyGain * 0.85;
      const hPan = offline.createStereoPanner();
      hPan.pan.value = mixer.harmonyPan;

      hSrc.connect(hFilter);
      hFilter.connect(hGain);
      hGain.connect(hPan);
      hPan.connect(masterGain);
      hSrc.start(0);
    }
  }

  // Backing Track (Synth or Uploaded Audio)
  const showMusic = !vocalOnly && !mixer.musicMute && (!anySolo || mixer.musicSolo);
  if (showMusic) {
    const musicBus = offline.createGain();
    musicBus.gain.value = mixer.musicGain * 0.85;

    const pocketFilter = offline.createBiquadFilter();
    pocketFilter.type = 'peaking';
    pocketFilter.frequency.value = 2100;
    pocketFilter.Q.value = 0.85;
    pocketFilter.gain.value = mixer.vocalPocketCarve ? -3.8 : 0;

    const mPan = offline.createStereoPanner();
    mPan.pan.value = mixer.musicPan;

    musicBus.connect(pocketFilter);
    pocketFilter.connect(mPan);
    mPan.connect(masterGain);

    if (arrangement.sourceMode === 'upload' && backingBuffer) {
      const bSrc = offline.createBufferSource();
      bSrc.buffer = backingBuffer;
      bSrc.connect(musicBus);
      bSrc.start(0, Math.max(0, arrangement.uploadStartOffset));
    } else {
      scheduleBackingIntoOfflineContext(offline, musicBus, arrangement, duration);
    }
  }

  const rendered = await offline.startRendering();
  // Normalize gently if peak is near zero or above 0.98
  let maxPeak = 0;
  for (let c = 0; c < rendered.numberOfChannels; c++) {
    const d = rendered.getChannelData(c);
    for (let i = 0; i < d.length; i++) {
      const a = Math.abs(d[i]);
      if (a > maxPeak) maxPeak = a;
    }
  }
  if (maxPeak > 0.99) {
    const scaleNorm = 0.97 / maxPeak;
    for (let c = 0; c < rendered.numberOfChannels; c++) {
      const d = rendered.getChannelData(c);
      for (let i = 0; i < d.length; i++) d[i] *= scaleNorm;
    }
  }

  return audioBufferToWavBlob(rendered);
}
