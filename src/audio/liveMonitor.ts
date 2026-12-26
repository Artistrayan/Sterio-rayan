import type { VocalSettings } from '../types/studio';
import { createVocalChain, type LiveVocalChainNodes } from './dspEngine';

/**
 * Inline AudioWorklet processor providing smooth, low-latency real-time
 * dual-window Hann granular pitch shifting for live vocal monitoring
 * (voice gender shift + live male/female harmony voices during recording).
 */
const PITCH_SHIFTER_WORKLET_CODE = `
class GranularPitchProcessor extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [{ name: 'ratio', defaultValue: 1, minValue: 0.45, maxValue: 2.2, automationRate: 'k-rate' }];
  }
  constructor() {
    super();
    this.bufSize = 16384;
    this.buf = new Float32Array(this.bufSize);
    this.writeIdx = 0;
    this.grainSize = 2048;
    this.phase1 = 0;
    this.phase2 = this.grainSize / 2;
    this.delay1 = 1024;
    this.delay2 = 1024;
  }
  readBuf(delay) {
    let idx = this.writeIdx - delay;
    while (idx < 0) idx += this.bufSize;
    while (idx >= this.bufSize) idx -= this.bufSize;
    const i0 = Math.floor(idx);
    const i1 = (i0 + 1) % this.bufSize;
    const frac = idx - i0;
    return this.buf[i0] * (1 - frac) + this.buf[i1] * frac;
  }
  process(inputs, outputs, parameters) {
    const input = inputs[0]?.[0];
    const output = outputs[0]?.[0];
    if (!output) return true;
    const ratio = parameters.ratio[0];
    if (!input) {
      output.fill(0);
      return true;
    }
    const delta = 1 - ratio;
    const N = this.grainSize;
    for (let i = 0; i < input.length; i++) {
      this.buf[this.writeIdx] = input[i];
      if (Math.abs(ratio - 1) < 0.005) {
        output[i] = input[i];
      } else {
        const w1 = 0.5 * (1 - Math.cos((2 * Math.PI * this.phase1) / N));
        const w2 = 0.5 * (1 - Math.cos((2 * Math.PI * this.phase2) / N));
        output[i] = this.readBuf(this.delay1) * w1 + this.readBuf(this.delay2) * w2;
        this.phase1 += 1;
        this.delay1 += delta;
        if (this.delay1 < 64 || this.delay1 > this.bufSize - 256) this.delay1 = 1024;
        if (this.phase1 >= N) { this.phase1 -= N; this.delay1 = 1024; }
        this.phase2 += 1;
        this.delay2 += delta;
        if (this.delay2 < 64 || this.delay2 > this.bufSize - 256) this.delay2 = 1024;
        if (this.phase2 >= N) { this.phase2 -= N; this.delay2 = 1024; }
      }
      this.writeIdx = (this.writeIdx + 1) % this.bufSize;
    }
    return true;
  }
}
registerProcessor('granular-pitch-processor', GranularPitchProcessor);
`;

export interface LiveMonitorEngine {
  update: (settings: VocalSettings, enabled: boolean, volume: number, bypass: boolean, bpm: number) => void;
  setBpm: (bpm: number) => void;
  getAnalyser: () => AnalyserNode;
  dispose: () => void;
}

const workletReadyContexts = new WeakSet<AudioContext>();

async function ensurePitchWorklet(ctx: AudioContext): Promise<boolean> {
  if (typeof AudioWorkletNode === 'undefined' || !ctx.audioWorklet) return false;
  if (workletReadyContexts.has(ctx)) return true;
  try {
    const blob = new Blob([PITCH_SHIFTER_WORKLET_CODE], { type: 'application/javascript' });
    const url = URL.createObjectURL(blob);
    await ctx.audioWorklet.addModule(url);
    URL.revokeObjectURL(url);
    workletReadyContexts.add(ctx);
    return true;
  } catch {
    return false;
  }
}

/**
 * Creates a live real-time studio effects monitor graph attached to a mic MediaStream.
 * Includes:
 * - Real-time lead pitch shift (male/female tone transformer)
 * - Real-time Female Backing Harmony voice (bright airy EQ + stereo pan + slight ADT delay)
 * - Real-time Male Backing Harmony voice (warm chest EQ + stereo pan + slight ADT delay)
 * - Real-time Studio Vocal Chain (EQ, De-Esser, Warmth, Compressor, Plate/Hall Reverb, BPM Delay)
 * - Real-time Double-Track (ADT) thickening
 */
export async function createLiveMonitorEngine(
  ctx: AudioContext,
  micStream: MediaStream,
  initialSettings: VocalSettings,
  bpm: number
): Promise<LiveMonitorEngine> {
  const source = ctx.createMediaStreamSource(micStream);
  const inputGain = ctx.createGain();
  inputGain.gain.value = 1.0;

  const masterMonitorGain = ctx.createGain();
  masterMonitorGain.gain.value = 0;

  const analyser = ctx.createAnalyser();
  analyser.fftSize = 1024;
  analyser.smoothingTimeConstant = 0.75;

  const chain: LiveVocalChainNodes = createVocalChain(ctx, initialSettings, bpm);

  const hasWorklet = await ensurePitchWorklet(ctx);

  let leadPitchNode: AudioWorkletNode | null = null;
  let femalePitchNode: AudioWorkletNode | null = null;
  let malePitchNode: AudioWorkletNode | null = null;

  const femaleGain = ctx.createGain();
  const femaleFilter = ctx.createBiquadFilter();
  femaleFilter.type = 'highshelf';
  femaleFilter.frequency.value = 3200;
  femaleFilter.gain.value = 4.2;
  const femaleDelay = ctx.createDelay(0.1);
  femaleDelay.delayTime.value = 0.018;
  const femalePan = ctx.createStereoPanner();

  const maleGain = ctx.createGain();
  const maleFilter = ctx.createBiquadFilter();
  maleFilter.type = 'lowshelf';
  maleFilter.frequency.value = 260;
  maleFilter.gain.value = 4.0;
  const maleDelay = ctx.createDelay(0.1);
  maleDelay.delayTime.value = 0.024;
  const malePan = ctx.createStereoPanner();

  // ADT subtle doubling delay
  const adtDelay = ctx.createDelay(0.1);
  adtDelay.delayTime.value = 0.021;
  const adtGain = ctx.createGain();
  adtGain.gain.value = 0;

  const harmonyBus = ctx.createGain();

  source.connect(inputGain);

  if (hasWorklet) {
    leadPitchNode = new AudioWorkletNode(ctx, 'granular-pitch-processor');
    inputGain.connect(leadPitchNode);
    leadPitchNode.connect(chain.input);

    // Live Female Harmony Voice
    femalePitchNode = new AudioWorkletNode(ctx, 'granular-pitch-processor');
    leadPitchNode.connect(femalePitchNode);
    femalePitchNode.connect(femaleDelay);
    femaleDelay.connect(femaleFilter);
    femaleFilter.connect(femaleGain);
    femaleGain.connect(femalePan);
    femalePan.connect(harmonyBus);

    // Live Male Harmony Voice
    malePitchNode = new AudioWorkletNode(ctx, 'granular-pitch-processor');
    leadPitchNode.connect(malePitchNode);
    malePitchNode.connect(maleDelay);
    maleDelay.connect(maleFilter);
    maleFilter.connect(maleGain);
    maleGain.connect(malePan);
    malePan.connect(harmonyBus);
  } else {
    inputGain.connect(chain.input);
  }

  // Subtle double-tracking path
  chain.output.connect(adtDelay);
  adtDelay.connect(adtGain);
  adtGain.connect(masterMonitorGain);

  // Main lead & harmony buses into monitor output (avoiding feedback into chain.input)
  chain.output.connect(masterMonitorGain);
  const hReverb = ctx.createGain();
  hReverb.gain.value = 0.25;
  harmonyBus.connect(masterMonitorGain);
  harmonyBus.connect(hReverb);
  hReverb.connect(chain.output);

  masterMonitorGain.connect(analyser);
  analyser.connect(ctx.destination);

  let currentBpm = bpm;

  const update = (
    s: VocalSettings,
    enabled: boolean,
    volume: number,
    bypass: boolean,
    nextBpm?: number
  ) => {
    if (nextBpm) currentBpm = nextBpm;
    const now = ctx.currentTime;
    chain.update(s, bypass, currentBpm);
    masterMonitorGain.gain.setTargetAtTime(enabled ? Math.max(0, Math.min(1.4, volume)) : 0, now, 0.03);

    const hv = s.harmonyVoices;
    const mode = s.harmonyMode;

    const wantFemale =
      !bypass &&
      enabled &&
      (hv.femaleBacking || mode === 'female_backing' || mode === 'duet_mf' || mode === 'choir' || mode === 'third');
    const wantMale =
      !bypass &&
      enabled &&
      (hv.maleBacking || mode === 'male_backing' || mode === 'duet_mf' || mode === 'choir' || mode === 'octave');
    const wantFifth = !bypass && enabled && mode === 'fifth';

    if (leadPitchNode) {
      const leadParam = leadPitchNode.parameters.get('ratio');
      leadParam?.setTargetAtTime(bypass ? 1 : Math.pow(2, s.pitchShift / 12), now, 0.02);
    }

    if (femalePitchNode) {
      const fSemi = mode === 'third' ? 4 : wantFifth ? 7 : 4; // warm major 3rd / fifth backing
      femalePitchNode.parameters.get('ratio')?.setTargetAtTime(Math.pow(2, fSemi / 12), now, 0.03);
      const lvl = wantFemale || wantFifth ? (s.harmonyMix / 100) * (hv.femaleLevel / 100) * 0.85 : 0;
      femaleGain.gain.setTargetAtTime(lvl, now, 0.04);
      const spread = hv.stereoSpread / 100;
      femalePan.pan.setTargetAtTime(hv.femalePan * spread, now, 0.04);
    }

    if (malePitchNode) {
      const mSemi = mode === 'octave' ? -12 : mode === 'male_backing' ? -5 : -3;
      malePitchNode.parameters.get('ratio')?.setTargetAtTime(Math.pow(2, mSemi / 12), now, 0.03);
      const lvl = wantMale ? (s.harmonyMix / 100) * (hv.maleLevel / 100) * 0.85 : 0;
      maleGain.gain.setTargetAtTime(lvl, now, 0.04);
      const spread = hv.stereoSpread / 100;
      malePan.pan.setTargetAtTime(hv.malePan * spread, now, 0.04);
    }

    adtGain.gain.setTargetAtTime(!bypass && enabled && hv.doubleTrack ? 0.28 : 0, now, 0.04);
  };

  update(initialSettings, false, 0.8, false, bpm);

  return {
    update,
    setBpm: (b: number) => {
      currentBpm = b;
    },
    getAnalyser: () => analyser,
    dispose: () => {
      try {
        source.disconnect();
        inputGain.disconnect();
        leadPitchNode?.disconnect();
        femalePitchNode?.disconnect();
        malePitchNode?.disconnect();
        harmonyBus.disconnect();
        chain.dispose();
        masterMonitorGain.disconnect();
        analyser.disconnect();
      } catch {
        // Already disposed
      }
    },
  };
}
