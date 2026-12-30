import { Midi } from '@tonejs/midi';
import type { MusicalKey, MusicArrangement, ScaleType } from '../types/studio';
import { SCALE_DEFINITIONS, keyToSemitone } from './musicTheory';

export type SongSectionKind = 'intro' | 'verse' | 'pre_chorus' | 'chorus' | 'bridge' | 'outro';

export interface SongSection {
  id: string;
  kind: SongSectionKind;
  label: string;
  startBar: number;
  bars: number;
  energy: number;
}

export interface ComposerNote {
  midi: number;
  startBeat: number;
  durationBeats: number;
  velocity: number;
}

export interface ComposerTrack {
  id: string;
  name: string;
  instrument: string;
  gmProgram: number;
  channel: number;
  gain: number;
  pan: number;
  notes: ComposerNote[];
}

export interface ProfessionalComposition {
  version: 1;
  title: string;
  bpm: number;
  key: MusicalKey;
  scale: ScaleType;
  meter: '4/4' | '6/8';
  beatsPerBar: 4 | 3;
  totalBars: number;
  totalBeats: number;
  seed: number;
  sections: SongSection[];
  tracks: ComposerTrack[];
  warnings: string[];
}

export interface ComposerOptions {
  seed?: number;
  title?: string;
  sectionBars?: Partial<Record<SongSectionKind, number>>;
}

const FORM: Array<{ kind: SongSectionKind; label: string; energy: number }> = [
  { kind: 'intro', label: 'مقدمه', energy: 0.35 },
  { kind: 'verse', label: 'ورس اول', energy: 0.52 },
  { kind: 'pre_chorus', label: 'پیش‌کورس', energy: 0.72 },
  { kind: 'chorus', label: 'کورس', energy: 0.94 },
  { kind: 'verse', label: 'ورس دوم', energy: 0.58 },
  { kind: 'chorus', label: 'کورس دوم', energy: 0.96 },
  { kind: 'bridge', label: 'بریج', energy: 0.48 },
  { kind: 'chorus', label: 'کورس نهایی', energy: 1 },
  { kind: 'outro', label: 'پایان', energy: 0.3 },
];

const DEFAULT_BARS: Record<SongSectionKind, number> = {
  intro: 4, verse: 8, pre_chorus: 4, chorus: 8, bridge: 4, outro: 4,
};

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function createRandom(seed: number): () => number {
  let state = seed >>> 0 || 0x6d2b79f5;
  return () => {
    state += 0x6d2b79f5;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function degreePitch(
  degree: number,
  octave: number,
  key: MusicalKey,
  scale: ScaleType,
): number {
  const intervals = SCALE_DEFINITIONS[scale].intervals;
  const safeDegree = ((degree % intervals.length) + intervals.length) % intervals.length;
  const octaveOffset = Math.floor(degree / intervals.length);
  return (octave + 1 + octaveOffset) * 12 + keyToSemitone(key) + intervals[safeDegree];
}

function chordForDegree(degree: number, key: MusicalKey, scale: ScaleType, octave = 4): number[] {
  return [0, 2, 4].map((offset) => degreePitch(degree + offset, octave, key, scale));
}

function addNote(
  track: ComposerTrack,
  midi: number,
  startBeat: number,
  durationBeats: number,
  velocity: number,
): void {
  if (!Number.isFinite(midi) || !Number.isFinite(startBeat) || durationBeats <= 0) return;
  track.notes.push({
    midi: clamp(Math.round(midi), 0, 127),
    startBeat: Math.max(0, startBeat),
    durationBeats: Math.max(0.04, durationBeats),
    velocity: clamp(velocity, 0.05, 1),
  });
}

function makeTrack(
  id: string,
  name: string,
  instrument: string,
  gmProgram: number,
  channel: number,
  gain: number,
  pan: number,
): ComposerTrack {
  return { id, name, instrument, gmProgram, channel, gain, pan, notes: [] };
}

/**
 * Creates a deterministic, section-aware, multi-track composition from the active
 * studio harmony settings. The result is editable musical data, not rendered audio.
 */
export function composeProfessionalArrangement(
  arrangement: MusicArrangement,
  options: ComposerOptions = {},
): ProfessionalComposition {
  const bpm = clamp(Math.round(arrangement.bpm || 100), 50, 220);
  const meter = arrangement.meter === '6/8' ? '6/8' : '4/4';
  const beatsPerBar: 4 | 3 = meter === '6/8' ? 3 : 4;
  const seed = (options.seed ?? hashSeed([
    arrangement.name, arrangement.genre, arrangement.mood, arrangement.key,
    arrangement.scale, String(bpm), meter, arrangement.chordDegrees.join(','),
  ].join('|'))) >>> 0;
  const random = createRandom(seed);
  const sections: SongSection[] = [];
  let barCursor = 0;

  FORM.forEach((part, index) => {
    const bars = clamp(
      Math.round(options.sectionBars?.[part.kind] ?? DEFAULT_BARS[part.kind]),
      2,
      16,
    );
    sections.push({
      id: `${part.kind}-${index + 1}`,
      kind: part.kind,
      label: part.label,
      startBar: barCursor,
      bars,
      energy: part.energy,
    });
    barCursor += bars;
  });

  const tracks: ComposerTrack[] = [
    makeTrack('drums', 'Drum Kit', 'Standard Drum Kit', 0, 9, 0.9, 0),
    makeTrack('bass', 'Bass', 'Fingered Electric Bass', 33, 1, 0.82, -0.04),
    makeTrack('harmony', 'Harmony', 'Acoustic Grand Piano', 0, 2, 0.62, -0.12),
    makeTrack('guitar', 'Guitar', 'Steel String Guitar', 25, 3, 0.5, 0.18),
    makeTrack('pad', 'Atmosphere', 'Warm Synth Pad', 89, 4, 0.34, 0.24),
    makeTrack('lead', 'Lead Melody', 'Lead 2 (Sawtooth)', 81, 5, 0.66, 0.08),
  ];
  const [drums, bass, harmony, guitar, pad, lead] = tracks;
  const progression = arrangement.chordDegrees.length
    ? arrangement.chordDegrees.map((degree) => clamp(Math.round(degree), 0, 6))
    : [0, 5, 3, 4];
  const barDuration = beatsPerBar;

  for (const section of sections) {
    for (let localBar = 0; localBar < section.bars; localBar++) {
      const absoluteBar = section.startBar + localBar;
      const beat = absoluteBar * barDuration;
      const energy = section.energy;
      const progressionIndex = section.kind === 'bridge'
        ? (localBar + 2) % progression.length
        : section.kind === 'chorus'
          ? (localBar + 1) % progression.length
          : localBar % progression.length;
      const degree = progression[progressionIndex];
      const chord = chordForDegree(degree, arrangement.key, arrangement.scale, 4);
      const chordDuration = beatsPerBar * (section.kind === 'pre_chorus' ? 0.75 : 0.92);

      // Harmony: chord voicing changes by section to create lift without changing the key.
      const inversion = section.kind === 'chorus' ? 1 : section.kind === 'bridge' ? 2 : 0;
      const voicedChord = chord.map((_, i) => chord[(i + inversion) % chord.length] + (i < inversion ? 12 : 0));
      if (section.kind !== 'intro' || localBar >= 2) {
        voicedChord.forEach((note, index) => {
          addNote(harmony, note, beat + (index === 0 ? 0 : 0.015), chordDuration, 0.42 + energy * 0.2);
        });
      }

      // Bass: root-led with fifth/octave approach notes and restrained syncopation.
      const root = degreePitch(degree, 2, arrangement.key, arrangement.scale);
      addNote(bass, root, beat, beatsPerBar * 0.72, 0.58 + energy * 0.2);
      if (section.kind !== 'intro' && section.kind !== 'outro') {
        const secondHit = meter === '6/8' ? 1.5 : 2;
        addNote(bass, degreePitch(degree + 4, 2, arrangement.key, arrangement.scale),
          beat + secondHit, beatsPerBar - secondHit - 0.12, 0.42 + energy * 0.22);
      }

      // Guitar/pluck: broken-chord pattern with section-specific density.
      const arpSteps = section.kind === 'chorus' ? 8 : section.kind === 'bridge' ? 3 : 4;
      for (let step = 0; step < arpSteps; step++) {
        const stepBeat = (beatsPerBar / arpSteps) * step;
        const chordTone = chord[(step + (localBar % 2)) % chord.length] + 12;
        const gate = section.kind === 'chorus' ? 0.34 : 0.48;
        addNote(guitar, chordTone, beat + stepBeat, Math.max(0.12, beatsPerBar / arpSteps * gate),
          0.28 + energy * 0.26);
      }

      // Pad sustains harmonic bed; sparse in intro/outro and denser in chorus.
      if (section.kind !== 'intro' && section.kind !== 'outro') {
        chord.forEach((note) => addNote(pad, note + 12, beat, beatsPerBar * 0.96, 0.2 + energy * 0.16));
      }

      // Lead motif: call/response phrases; chorus uses a wider register and stronger attacks.
      const melodyDensity = section.kind === 'chorus' ? 4 : section.kind === 'verse' ? 2 : 3;
      const phraseNotes = section.kind === 'bridge'
        ? [2, 1, 0, 2]
        : section.kind === 'chorus'
          ? [4, 3, 2, 4, 5, 4, 2, 1]
          : [0, 2, 1, 3];
      for (let n = 0; n < melodyDensity; n++) {
        const slot = Math.floor((n * phraseNotes.length) / melodyDensity);
        const degreeOffset = phraseNotes[slot] + (section.kind === 'chorus' ? 2 : 0);
        const note = degreePitch(degree + degreeOffset, section.kind === 'chorus' ? 5 : 4,
          arrangement.key, arrangement.scale);
        const subdivision = beatsPerBar / melodyDensity;
        const start = beat + n * subdivision + (n > 0 && random() > 0.72 ? subdivision * 0.12 : 0);
        addNote(lead, note, start, subdivision * (0.56 + random() * 0.12),
          0.42 + energy * 0.34);
      }

      // GM percussion channel 10 (zero-based channel 9).
      const kickSteps = meter === '6/8' ? [0, 3] : [0, 2];
      const snareSteps = meter === '6/8' ? [3] : [1, 3];
      const stepCount = meter === '6/8' ? 6 : 8;
      const stepBeats = 0.5;
      const drumOn = (note: number, at: number, velocity: number, duration = 0.12) =>
        addNote(drums, note, beat + at, duration, velocity);
      if (section.kind !== 'intro' || localBar >= section.bars - 2) {
        kickSteps.forEach((step) => drumOn(36, step * stepBeats, 0.62 + energy * 0.28));
        if (section.kind !== 'bridge' && section.kind !== 'outro') {
          snareSteps.forEach((step) => drumOn(38, step * stepBeats, 0.48 + energy * 0.24));
        }
        for (let step = 0; step < stepCount; step++) {
          const isAccent = meter === '6/8' ? step === 0 || step === 3 : step % 2 === 0;
          if (section.kind === 'chorus' || random() > 0.22) {
            drumOn(42, step * stepBeats, (isAccent ? 0.34 : 0.2) + energy * 0.16, 0.07);
          }
        }
        if (meter === '6/8') {
          drumOn(54, 1.0, 0.26 + energy * 0.12);
          drumOn(54, 2.5, 0.24 + energy * 0.12);
        }
      }
    }
  }

  return {
    version: 1,
    title: options.title?.trim() || arrangement.name || 'Rayan Composition',
    bpm,
    key: arrangement.key,
    scale: arrangement.scale,
    meter,
    beatsPerBar,
    totalBars: barCursor,
    totalBeats: barCursor * beatsPerBar,
    seed,
    sections,
    tracks,
    warnings: arrangement.scale === 'shur' || arrangement.scale === 'phrygian_dominant'
      ? ['گام‌های ایرانی در این خروجی با کوک ۱۲ نیم‌پرده‌ای MIDI تقریب زده شده‌اند؛ ربع‌پرده‌ها هنوز در این نسخه اعمال نمی‌شوند.']
      : [],
  };
}

function hashSeed(value: string): number {
  let hash = 2166136261;
  for (let i = 0; i < value.length; i++) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/** Exports every generated instrument as a named, independently editable MIDI track. */
export function exportCompositionMidi(composition: ProfessionalComposition): Uint8Array {
  const midi = new Midi();
  midi.header.setTempo(composition.bpm);
  midi.header.timeSignatures.push({
    ticks: 0,
    timeSignature: composition.meter === '6/8' ? [6, 8] : [4, 4],
  });

  for (const source of composition.tracks) {
    const track = midi.addTrack();
    track.name = source.name;
    track.channel = source.channel;
    track.instrument.number = source.gmProgram;
    for (const note of source.notes) {
      track.addNote({
        midi: note.midi,
        time: (note.startBeat * 60) / composition.bpm,
        duration: (note.durationBeats * 60) / composition.bpm,
        velocity: note.velocity,
      });
    }
  }
  return midi.toArray();
}
