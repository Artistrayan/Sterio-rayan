import type { MusicalKey, ScaleType } from '../types/studio';

export const NOTE_NAMES: MusicalKey[] = [
  'C',
  'C#',
  'D',
  'D#',
  'E',
  'F',
  'F#',
  'G',
  'G#',
  'A',
  'A#',
  'B',
];

export const PERSIAN_NOTE_NAMES: Record<MusicalKey, string> = {
  C: 'دو',
  'C#': 'دو دیز',
  D: 'ر',
  'D#': 'می بمل',
  E: 'می',
  F: 'فا',
  'F#': 'فا دیز',
  G: 'سل',
  'G#': 'لا بمل',
  A: 'لا',
  'A#': 'سی بمل',
  B: 'سی',
};

export const SCALE_DEFINITIONS: Record<
  ScaleType,
  { label: string; description: string; intervals: number[] }
> = {
  major: {
    label: 'ماژور (شاد)',
    description: 'روشن، امیدوار و مناسب پاپ شاد',
    intervals: [0, 2, 4, 5, 7, 9, 11],
  },
  minor: {
    label: 'مینور (احساسی)',
    description: 'گرم، عمیق و پرطرفدار در پاپ و رپ',
    intervals: [0, 2, 3, 5, 7, 8, 10],
  },
  phrygian_dominant: {
    label: 'همایون / شرقی',
    description: 'حس شرقی و سنتی پرکشش',
    intervals: [0, 1, 4, 5, 7, 8, 10],
  },
  shur: {
    label: 'حس شور / فریژین',
    description: 'غمگین و اصیل ایرانی (تقریبی)',
    intervals: [0, 1, 3, 5, 7, 8, 10],
  },
  pentatonic: {
    label: 'پنتاتونیک (آسان)',
    description: 'ملودی‌های روان با کمترین احتمال خارج‌خوانی',
    intervals: [0, 2, 4, 7, 9],
  },
};

export function keyToSemitone(key: MusicalKey): number {
  return NOTE_NAMES.indexOf(key);
}

export function midiToFrequency(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export function frequencyToMidi(freq: number): number {
  if (freq <= 0 || !Number.isFinite(freq)) return 69;
  return 69 + 12 * Math.log2(freq / 440);
}

export function midiToNoteInfo(midiRounded: number): {
  noteName: string;
  persianNote: string;
  octave: number;
  key: MusicalKey;
} {
  const safe = Math.round(midiRounded);
  const idx = ((safe % 12) + 12) % 12;
  const octave = Math.floor(safe / 12) - 1;
  const key = NOTE_NAMES[idx];
  return {
    key,
    octave,
    noteName: `${key}${octave}`,
    persianNote: `${PERSIAN_NOTE_NAMES[key]} ${octave}`,
  };
}

/**
 * Returns the nearest in-scale MIDI note and the cents error from it.
 */
export function quantizeMidiToScale(
  midiFloat: number,
  key: MusicalKey,
  scale: ScaleType
): { targetMidi: number; centsError: number } {
  const root = keyToSemitone(key);
  const intervals = SCALE_DEFINITIONS[scale].intervals;

  let bestMidi = Math.round(midiFloat);
  let bestDiff = Infinity;

  const baseOctave = Math.floor(midiFloat / 12);
  for (let oct = baseOctave - 1; oct <= baseOctave + 1; oct++) {
    for (const iv of intervals) {
      const candidate = oct * 12 + root + iv;
      const diff = midiFloat - candidate;
      if (Math.abs(diff) < Math.abs(bestDiff)) {
        bestDiff = diff;
        bestMidi = candidate;
      }
    }
  }

  return {
    targetMidi: bestMidi,
    centsError: bestDiff * 100,
  };
}

/**
 * Builds a triad (3 MIDI notes) for a scale degree (0..6) in the given key/scale.
 */
export function buildChordMidi(
  degree: number,
  key: MusicalKey,
  scale: ScaleType,
  octave = 4
): number[] {
  const rootSemi = keyToSemitone(key);
  const intervals = SCALE_DEFINITIONS[scale].intervals;
  const len = intervals.length;

  const getNote = (step: number) => {
    const octOffset = Math.floor(step / len);
    const idx = ((step % len) + len) % len;
    return (octave + 1 + octOffset) * 12 + rootSemi + intervals[idx];
  };

  const d = ((degree % len) + len) % len;
  return [getNote(d), getNote(d + 2), getNote(d + 4)];
}

/**
 * Computes a diatonic harmony interval in semitones above the given MIDI note.
 */
export function getScaleHarmonySemitones(
  midiFloat: number,
  key: MusicalKey,
  scale: ScaleType,
  stepOffset: number
): number {
  const rootSemi = keyToSemitone(key);
  const intervals = SCALE_DEFINITIONS[scale].intervals;
  const len = intervals.length;
  const quantized = quantizeMidiToScale(midiFloat, key, scale).targetMidi;
  const pitchClass = ((quantized - rootSemi) % 12 + 12) % 12;

  let degreeIdx = 0;
  let best = 99;
  for (let i = 0; i < len; i++) {
    const dist = Math.abs(intervals[i] - pitchClass);
    if (dist < best) {
      best = dist;
      degreeIdx = i;
    }
  }

  const targetStep = degreeIdx + stepOffset;
  const octShift = Math.floor(targetStep / len);
  const targetIdx = ((targetStep % len) + len) % len;
  const semitoneDiff = octShift * 12 + intervals[targetIdx] - intervals[degreeIdx];
  return semitoneDiff;
}

export function formatTime(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds || 0));
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}
