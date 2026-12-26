import type { MusicArrangement } from '../types/studio';
import { buildChordMidi, midiToFrequency } from './musicTheory';

function triggerKick(ctx: BaseAudioContext, dest: AudioNode, time: number, vol = 0.85) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(145, time);
  osc.frequency.exponentialRampToValueAtTime(42, time + 0.14);
  gain.gain.setValueAtTime(vol, time);
  gain.gain.exponentialRampToValueAtTime(0.001, time + 0.28);
  osc.connect(gain);
  gain.connect(dest);
  osc.start(time);
  osc.stop(time + 0.3);
}

function triggerSnare(ctx: BaseAudioContext, dest: AudioNode, time: number, vol = 0.45) {
  // Noise burst
  const len = Math.floor(ctx.sampleRate * 0.14);
  const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  const noise = ctx.createBufferSource();
  noise.buffer = buffer;

  const filter = ctx.createBiquadFilter();
  filter.type = 'bandpass';
  filter.frequency.value = 1850;
  filter.Q.value = 0.85;

  const gain = ctx.createGain();
  gain.gain.setValueAtTime(vol, time);
  gain.gain.exponentialRampToValueAtTime(0.001, time + 0.14);
  noise.connect(filter);
  filter.connect(gain);
  gain.connect(dest);
  noise.start(time);
  noise.stop(time + 0.16);

  // Body tone
  const osc = ctx.createOscillator();
  const oGain = ctx.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(210, time);
  osc.frequency.exponentialRampToValueAtTime(110, time + 0.08);
  oGain.gain.setValueAtTime(vol * 0.55, time);
  oGain.gain.exponentialRampToValueAtTime(0.001, time + 0.09);
  osc.connect(oGain);
  oGain.connect(dest);
  osc.start(time);
  osc.stop(time + 0.1);
}

function triggerHiHat(ctx: BaseAudioContext, dest: AudioNode, time: number, vol = 0.18) {
  const len = Math.floor(ctx.sampleRate * 0.045);
  const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  const noise = ctx.createBufferSource();
  noise.buffer = buffer;

  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = 7200;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(vol, time);
  gain.gain.exponentialRampToValueAtTime(0.001, time + 0.045);
  noise.connect(hp);
  hp.connect(gain);
  gain.connect(dest);
  noise.start(time);
  noise.stop(time + 0.05);
}

function triggerPerc(ctx: BaseAudioContext, dest: AudioNode, time: number, isPersian68: boolean) {
  // Warm tombak/conga style tap
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'triangle';
  const startF = isPersian68 ? 390 : 320;
  osc.frequency.setValueAtTime(startF, time);
  osc.frequency.exponentialRampToValueAtTime(175, time + 0.075);
  gain.gain.setValueAtTime(0.28, time);
  gain.gain.exponentialRampToValueAtTime(0.001, time + 0.11);
  osc.connect(gain);
  gain.connect(dest);
  osc.start(time);
  osc.stop(time + 0.12);
}

function triggerChordPad(
  ctx: BaseAudioContext,
  dest: AudioNode,
  time: number,
  duration: number,
  midis: number[],
  vol = 0.13
) {
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(1450, time);
  lp.frequency.exponentialRampToValueAtTime(900, time + duration);
  lp.Q.value = 0.6;

  const env = ctx.createGain();
  env.gain.setValueAtTime(0.001, time);
  env.gain.linearRampToValueAtTime(vol, time + 0.08);
  env.gain.setValueAtTime(vol * 0.85, Math.max(time + 0.09, time + duration - 0.18));
  env.gain.exponentialRampToValueAtTime(0.001, time + duration);

  lp.connect(env);
  env.connect(dest);

  for (const m of midis) {
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(midiToFrequency(m), time);
    osc.detune.value = (Math.random() - 0.5) * 9;
    const g = ctx.createGain();
    g.gain.value = 1 / Math.max(1, midis.length);
    osc.connect(g);
    g.connect(lp);
    osc.start(time);
    osc.stop(time + duration + 0.04);
  }
}

function triggerArp(
  ctx: BaseAudioContext,
  dest: AudioNode,
  time: number,
  midi: number,
  vol = 0.1
) {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(midiToFrequency(midi + 12), time);
  gain.gain.setValueAtTime(vol, time);
  gain.gain.exponentialRampToValueAtTime(0.001, time + 0.24);
  osc.connect(gain);
  gain.connect(dest);
  osc.start(time);
  osc.stop(time + 0.26);
}

function triggerBass(
  ctx: BaseAudioContext,
  dest: AudioNode,
  time: number,
  midi: number,
  duration: number,
  vol = 0.34
) {
  const osc = ctx.createOscillator();
  const lp = ctx.createBiquadFilter();
  const gain = ctx.createGain();
  osc.type = 'sawtooth';
  osc.frequency.setValueAtTime(midiToFrequency(midi - 24), time);
  lp.type = 'lowpass';
  lp.frequency.value = 280;
  gain.gain.setValueAtTime(0.001, time);
  gain.gain.linearRampToValueAtTime(vol, time + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.001, time + duration);
  osc.connect(lp);
  lp.connect(gain);
  gain.connect(dest);
  osc.start(time);
  osc.stop(time + duration + 0.03);
}

/**
 * Triggers a single step (0..15) of the arrangement in any AudioContext.
 */
export function triggerArrangementStep(
  ctx: BaseAudioContext,
  dest: AudioNode,
  arr: MusicArrangement,
  globalStep: number,
  time: number,
  stepSec: number
): void {
  const step = ((globalStep % 16) + 16) % 16;
  const barIdx = Math.floor(globalStep / 16) % Math.max(1, arr.chordDegrees.length);
  const degree = arr.chordDegrees[barIdx] ?? 0;
  const chord = buildChordMidi(degree, arr.key, arr.scale, 4);

  if (!arr.drumsMuted) {
    if (arr.drums.kick[step]) triggerKick(ctx, dest, time, step === 0 ? 0.88 : 0.72);
    if (arr.drums.snare[step]) triggerSnare(ctx, dest, time, 0.42);
    if (arr.drums.hihat[step]) triggerHiHat(ctx, dest, time, step % 2 === 0 ? 0.16 : 0.09);
    if (arr.drums.perc[step]) triggerPerc(ctx, dest, time, arr.meter === '6/8');
  }

  if (!arr.chordsMuted && (step === 0 || (arr.meter === '6/8' && step === 8))) {
    const dur = arr.meter === '6/8' ? stepSec * 8 : stepSec * 16;
    triggerChordPad(ctx, dest, time, dur, chord, 0.14);
  }

  if (!arr.bassMuted && (step === 0 || step === 6 || step === 10)) {
    const dur = step === 0 ? stepSec * 5.5 : stepSec * 3.5;
    triggerBass(ctx, dest, time, chord[0], dur, step === 0 ? 0.36 : 0.25);
  }

  if (!arr.arpMuted && step % 2 === 0) {
    const note = chord[(step / 2) % chord.length];
    triggerArp(ctx, dest, time, note, step % 4 === 0 ? 0.11 : 0.075);
  }
}

/**
 * Schedules the full looped backing track into an OfflineAudioContext for WAV rendering.
 */
export function scheduleBackingIntoOfflineContext(
  ctx: OfflineAudioContext,
  dest: AudioNode,
  arr: MusicArrangement,
  totalDuration: number
): void {
  const stepSec = 60 / Math.max(50, arr.bpm) / 4;
  const totalSteps = Math.ceil(totalDuration / stepSec);
  for (let s = 0; s < totalSteps; s++) {
    triggerArrangementStep(ctx, dest, arr, s, s * stepSec, stepSec);
  }
}

/**
 * Plays a short crisp metronome click (higher pitch on beat 1).
 */
export function playMetronomeClick(
  ctx: AudioContext,
  accent: boolean,
  dest?: AudioNode
): void {
  const now = ctx.currentTime;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(accent ? 1320 : 880, now);
  gain.gain.setValueAtTime(accent ? 0.32 : 0.18, now);
  gain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
  osc.connect(gain);
  gain.connect(dest || ctx.destination);
  osc.start(now);
  osc.stop(now + 0.05);
}

/**
 * Plays a reference vocal warm-up / key-check piano-like tone.
 */
export function playReferenceNote(midi: number, duration = 0.7): void {
  const ctx = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
  const now = ctx.currentTime;
  const osc1 = ctx.createOscillator();
  const osc2 = ctx.createOscillator();
  const lp = ctx.createBiquadFilter();
  const gain = ctx.createGain();
  const freq = midiToFrequency(midi);
  osc1.type = 'triangle';
  osc2.type = 'sine';
  osc1.frequency.value = freq;
  osc2.frequency.value = freq * 2;
  lp.type = 'lowpass';
  lp.frequency.value = 1800;

  gain.gain.setValueAtTime(0.001, now);
  gain.gain.linearRampToValueAtTime(0.24, now + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.001, now + duration);

  osc1.connect(lp);
  osc2.connect(lp);
  lp.connect(gain);
  gain.connect(ctx.destination);
  osc1.start(now);
  osc2.start(now);
  osc1.stop(now + duration + 0.05);
  osc2.stop(now + duration + 0.05);
  window.setTimeout(() => ctx.close().catch(() => {}), (duration + 0.25) * 1000);
}
