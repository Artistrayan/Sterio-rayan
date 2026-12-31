import type { GeneratedMelody, MusicalKey, ScaleType } from '../types/studio';
import { keyToSemitone, SCALE_DEFINITIONS } from './musicTheory';

export interface GeneratedMelodyOptions {
  bpm: number;
  meter: '4/4' | '6/8';
  key: MusicalKey;
  scale: ScaleType;
  variationSeed: number;
}

interface RawMelodyNote {
  midi: number;
  startBeat: number;
  durationBeats: number;
  velocity: number;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function snapToScale(midi: number, key: MusicalKey, scale: ScaleType): number {
  const intervals = SCALE_DEFINITIONS[scale].intervals;
  const tonic = keyToSemitone(key);
  const pitchClass = ((midi - tonic) % 12 + 12) % 12;
  let bestInterval = intervals[0];
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const interval of intervals) {
    const direct = Math.abs(pitchClass - interval);
    const distance = Math.min(direct, 12 - direct);
    if (distance < bestDistance) {
      bestDistance = distance;
      bestInterval = interval;
    }
  }
  const snapped = midi + (bestInterval - pitchClass);
  return Math.max(48, Math.min(84, snapped));
}

/**
 * Validates untrusted model output, snaps pitches to the selected scale,
 * sorts the phrase and removes overlaps before it reaches the audio engine.
 */
export function createGeneratedMelody(
  value: unknown,
  options: GeneratedMelodyOptions,
): GeneratedMelody {
  if (!Array.isArray(value) || value.length < 24 || value.length > 512) {
    throw new Error('هوش مصنوعی ملودی کامل تولید نکرد؛ حداقل ۲۴ نت معتبر لازم است.');
  }
  if (!Number.isFinite(options.bpm) || options.bpm < 50 || options.bpm > 220
    || !Number.isInteger(options.variationSeed)) {
    throw new Error('مشخصات ملودی تولیدشده معتبر نیست.');
  }

  const totalBeats = options.meter === '6/8' ? 168 : 224;
  const rawNotes: RawMelodyNote[] = value
    .filter((note): note is Record<string, unknown> => isRecord(note))
    .filter((note) => Number.isInteger(note.midi) && Number(note.midi) >= 48 && Number(note.midi) <= 84
      && typeof note.startBeat === 'number' && Number.isFinite(note.startBeat)
      && note.startBeat >= 0 && note.startBeat < totalBeats
      && typeof note.durationBeats === 'number' && Number.isFinite(note.durationBeats)
      && note.durationBeats >= 0.2 && note.durationBeats <= 3.5
      && typeof note.velocity === 'number' && Number.isFinite(note.velocity))
    .map((note) => ({
      midi: Number(note.midi),
      startBeat: Number(note.startBeat),
      durationBeats: Number(note.durationBeats),
      velocity: Math.max(0.01, Math.min(1, Number(note.velocity))),
    }))
    .sort((left, right) => left.startBeat - right.startBeat);

  const notes: RawMelodyNote[] = [];
  for (let index = 0; index < rawNotes.length; index += 1) {
    const note = rawNotes[index];
    const nextStart = rawNotes[index + 1]?.startBeat ?? totalBeats;
    const available = Math.min(totalBeats - note.startBeat, nextStart - note.startBeat);
    if (available < 0.2) continue;
    const durationBeats = Math.min(note.durationBeats, available - 0.015);
    if (durationBeats < 0.18) continue;
    notes.push({
      midi: snapToScale(note.midi, options.key, options.scale),
      startBeat: note.startBeat,
      durationBeats,
      velocity: note.velocity,
    });
  }

  if (notes.length < 24) {
    throw new Error('ملودی دریافتی نت‌های معتبر کافی ندارد؛ تنظیم قبلی حفظ شد.');
  }

  return {
    version: 1,
    engine: 'rayan-ai-melody',
    bpm: options.bpm,
    meter: options.meter,
    key: options.key,
    scale: options.scale,
    variationSeed: options.variationSeed,
    notes,
  };
}
