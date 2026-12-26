import type { MusicalKey, PitchReading, ScaleType } from '../types/studio';
import { frequencyToMidi, midiToNoteInfo, quantizeMidiToScale } from './musicTheory';

/**
 * Lightweight normalized autocorrelation (McLeod/YIN-inspired) pitch detector
 * optimized for real-time vocal tracking (70Hz - 1050Hz).
 */
export function detectPitch(
  buffer: Float32Array,
  sampleRate: number,
  minFreq = 70,
  maxFreq = 1000
): { frequency: number; clarity: number } | null {
  const size = buffer.length;
  let rms = 0;
  for (let i = 0; i < size; i++) {
    const v = buffer[i];
    rms += v * v;
  }
  rms = Math.sqrt(rms / size);
  if (rms < 0.012) return null; // Silence / room noise floor

  const maxLag = Math.min(Math.floor(sampleRate / minFreq), Math.floor(size / 2));
  const minLag = Math.max(2, Math.floor(sampleRate / maxFreq));

  let bestLag = -1;
  let bestCorr = 0;
  const correlations = new Float32Array(maxLag + 1);

  for (let lag = minLag; lag <= maxLag; lag++) {
    let sum = 0;
    let norm1 = 0;
    let norm2 = 0;
    const end = size - lag;
    for (let i = 0; i < end; i++) {
      const a = buffer[i];
      const b = buffer[i + lag];
      sum += a * b;
      norm1 += a * a;
      norm2 += b * b;
    }
    const denom = Math.sqrt(norm1 * norm2);
    const corr = denom > 1e-6 ? sum / denom : 0;
    correlations[lag] = corr;
    if (corr > bestCorr) {
      bestCorr = corr;
      bestLag = lag;
    }
  }

  if (bestLag < minLag || bestCorr < 0.55) return null;

  // Parabolic interpolation for sub-sample accuracy
  let refinedLag = bestLag;
  if (bestLag > minLag && bestLag < maxLag) {
    const prev = correlations[bestLag - 1];
    const curr = correlations[bestLag];
    const next = correlations[bestLag + 1];
    const denom = 2 * (prev - 2 * curr + next);
    if (Math.abs(denom) > 1e-6) {
      refinedLag = bestLag + (prev - next) / denom;
    }
  }

  const frequency = sampleRate / refinedLag;
  if (frequency < minFreq || frequency > maxFreq || !Number.isFinite(frequency)) {
    return null;
  }

  return { frequency, clarity: Math.min(1, bestCorr) };
}

export function buildPitchReading(
  buffer: Float32Array,
  sampleRate: number,
  key: MusicalKey,
  scale: ScaleType
): PitchReading | null {
  const detected = detectPitch(buffer, sampleRate);
  if (!detected) return null;

  const midiFloat = frequencyToMidi(detected.frequency);
  const rounded = Math.round(midiFloat);
  const note = midiToNoteInfo(rounded);
  const quantized = quantizeMidiToScale(midiFloat, key, scale);
  const target = midiToNoteInfo(quantized.targetMidi);

  return {
    frequency: detected.frequency,
    midi: midiFloat,
    noteName: note.noteName,
    persianNote: note.persianNote,
    targetMidi: quantized.targetMidi,
    targetNoteName: target.noteName,
    targetPersianNote: target.persianNote,
    centsError: quantized.centsError,
    clarity: detected.clarity,
    inTune: Math.abs(quantized.centsError) <= 22,
  };
}
