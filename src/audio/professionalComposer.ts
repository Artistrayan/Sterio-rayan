import type { MusicalKey, MusicArrangement, ScaleType, VocalRhythmPlan } from '../types/studio';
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
  muted?: boolean;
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

/**
 * Converts reviewed word-level timing into a deterministic instrumental guide
 * melody. This is a pitch/timing guide, not synthesized human singing.
 */
function applyVocalRhythmGuide(
  lead: ComposerTrack,
  plan: VocalRhythmPlan,
  progression: number[],
  key: MusicalKey,
  scale: ScaleType,
  totalBeats: number,
): number {
  const phraseGroups = new Map<number, typeof plan.events>();
  for (const event of plan.events) {
    const group = phraseGroups.get(event.phraseIndex) ?? [];
    group.push(event);
    phraseGroups.set(event.phraseIndex, group);
  }

  let created = 0;
  for (const [phraseIndex, phrase] of [...phraseGroups.entries()].sort((a, b) => a[0] - b[0])) {
    phrase.sort((a, b) => a.onsetBeat - b.onsetBeat || a.tokenIndex - b.tokenIndex);
    const rootDegree = progression[phraseIndex % progression.length] ?? 0;
    const phraseIdentity = phrase.map((event) => event.ipa).join('|');
    const phraseRandom = createRandom(hashSeed(String(phraseIndex) + '|' + phraseIdentity + '|' + rootDegree + '|' + scale));
    const vowelPattern = phrase.map((event) => (event.ipa.match(/[ɑɐæəɛɪɔɵʊuɨɜɒaeiou]/giu) ?? []).length);
    let previousOffset = phraseRandom() > 0.5 ? 2 : 4;

    phrase.forEach((event, index) => {
      if (event.onsetBeat >= totalBeats) return;
      const start = Math.max(0, event.onsetBeat);
      const duration = Number(Math.min(event.durationBeats * 0.92, totalBeats - start).toFixed(4));
      if (duration < 0.04) return;

      const isFirst = index === 0;
      const isLast = index === phrase.length - 1;
      const vowelLoad = vowelPattern[index] ?? 1;
      let offset: number;
      if (isFirst) {
        offset = phraseRandom() > 0.5 ? 0 : 2;
      } else if (isLast) {
        offset = phraseRandom() > 0.58 ? 0 : 4;
      } else {
        const direction = phraseRandom();
        const step = direction < 0.2 ? -2 : direction < 0.43 ? -1 : direction < 0.68 ? 1 : direction < 0.88 ? 2 : 3;
        const prosodicLift = vowelLoad >= 2 && phraseRandom() > 0.55 ? 1 : 0;
        offset = clamp(previousOffset + step + prosodicLift, 0, 7);
        if (phraseRandom() > 0.82) offset = [0, 2, 4, 5, 7][Math.floor(phraseRandom() * 5)];
      }
      previousOffset = offset;

      const degree = rootDegree + offset;
      const octave = 4 + (offset >= 5 && phraseRandom() > 0.45 ? 1 : 0);
      const midi = degreePitch(degree, octave, key, scale);
      const phraseAccent = isFirst ? 0.76 : isLast ? 0.7 : 0.48 + phraseRandom() * 0.2;
      addNote(lead, midi, start, duration, phraseAccent);
      created += 1;
    });
  }
  return created;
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
  for (const track of tracks) {
    const mix = arrangement.trackMix?.[track.id as keyof NonNullable<MusicArrangement['trackMix']>];
    if (mix) {
      track.gain = clamp(mix.gain, 0, 1.5);
      track.pan = clamp(mix.pan, -1, 1);
      track.muted = Boolean(mix.muted);
    }
  }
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

  for (const track of tracks) {
    const editedNotes = arrangement.noteEdits?.[track.id as keyof NonNullable<MusicArrangement['noteEdits']>];
    if (editedNotes) {
      track.notes = editedNotes.map((note) => ({
        midi: clamp(Math.round(note.midi), 0, 127),
        startBeat: clamp(note.startBeat, 0, Math.max(0, barCursor * beatsPerBar - 0.001)),
        durationBeats: clamp(note.durationBeats, 0.04, Math.max(0.04, barCursor * beatsPerBar)),
        velocity: clamp(note.velocity, 0.01, 1),
      })).filter((note) => note.startBeat < barCursor * beatsPerBar);
    }
  }

  const compositionWarnings = arrangement.scale === 'shur' || arrangement.scale === 'phrygian_dominant'
    ? ['گام‌های ایرانی در این خروجی با کوک ۱۲ نیم‌پرده‌ای MIDI تقریب زده شده‌اند؛ ربع‌پرده‌ها هنوز در این نسخه اعمال نمی‌شوند.']
    : [];
  const generatedMelody = arrangement.generatedMelody;
  const rhythmPlan = arrangement.vocalRhythmPlan;
  if (arrangement.noteEdits?.lead !== undefined) {
    if (generatedMelody || rhythmPlan) compositionWarnings.push('نت‌های دستی ترک ملودی فعال هستند و بر ملودی تولیدشده اولویت دارند.');
  } else if (generatedMelody) {
    const compatible = generatedMelody.bpm === bpm && generatedMelody.meter === meter
      && generatedMelody.key === arrangement.key && generatedMelody.scale === arrangement.scale;
    if (!compatible) {
      compositionWarnings.push('ملودی تولیدشده با سرعت، میزان یا گام فعلی هماهنگ نیست؛ دوباره ملودی بساز.');
    } else {
      lead.notes = generatedMelody.notes
        .filter((note) => Number.isFinite(note.startBeat) && note.startBeat >= 0 && note.startBeat < barCursor * beatsPerBar)
        .map((note) => ({
          midi: clamp(Math.round(note.midi), 0, 127),
          startBeat: note.startBeat,
          durationBeats: clamp(note.durationBeats, 0.04, Math.min(16, barCursor * beatsPerBar - note.startBeat)),
          velocity: clamp(note.velocity, 0.01, 1),
        }));
      compositionWarnings.push('ملودی مستقل تولیدشده با هوش مصنوعی در ترک Lead اجرا می‌شود؛ نت‌ها در Piano Roll قابل ویرایش‌اند.');
    }
  } else if (rhythmPlan) {
    if (rhythmPlan.bpm !== bpm || rhythmPlan.meter !== meter) {
      compositionWarnings.push('طرح ریتم خواندن با سرعت یا میزان فعلی تنظیم هماهنگ نیست؛ برای ساخت ملودی راهنما، پیشنهاد ریتم را دوباره تولید کن.');
    } else if (arrangement.noteEdits?.lead !== undefined) {
      compositionWarnings.push('نت‌های دستی ترک ملودی فعال هستند و بر ملودی راهنمای خودکار ریتم خواندن اولویت دارند.');
    } else {
      // The vocal rhythm is the lead's source of truth when no manual lead edit exists.
      // Remove the generic generated motif so the guide contains exactly the word-timed notes.
      lead.notes = [];
      const guideCount = applyVocalRhythmGuide(lead, rhythmPlan, progression, arrangement.key, arrangement.scale, barCursor * beatsPerBar);
      if (guideCount > 0) {
        compositionWarnings.push('ملودی راهنمای ساز بر اساس زمان‌بندی واژه‌ها ساخته شد؛ این خروجی صدای خواننده نیست و برای اجرای نهایی باید ملودی بازبینی شود.');
      } else {
        compositionWarnings.push('زمان‌بندی طرح ریتم خارج از محدوده طول آهنگ بود؛ ملودی راهنما ساخته نشد.');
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
    warnings: compositionWarnings,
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

function encodeVariableLength(value: number): number[] {
  let buffer = value & 0x7f;
  const bytes: number[] = [];
  while ((value >>= 7) > 0) {
    buffer <<= 8;
    buffer |= (value & 0x7f) | 0x80;
  }
  while (true) {
    bytes.push(buffer & 0xff);
    if (buffer & 0x80) buffer >>= 8;
    else break;
  }
  return bytes;
}

function encodeAscii(value: string): number[] {
  return Array.from(new TextEncoder().encode(value));
}

function encodeTrackChunk(events: Array<{ tick: number; priority: number; bytes: number[] }>): number[] {
  events.sort((a, b) => a.tick - b.tick || a.priority - b.priority);
  const payload: number[] = [];
  let previousTick = 0;
  for (const event of events) {
    const tick = Math.max(previousTick, Math.round(event.tick));
    payload.push(...encodeVariableLength(tick - previousTick), ...event.bytes);
    previousTick = tick;
  }
  payload.push(0x00, 0xff, 0x2f, 0x00);
  return [
    0x4d, 0x54, 0x72, 0x6b,
    (payload.length >>> 24) & 0xff,
    (payload.length >>> 16) & 0xff,
    (payload.length >>> 8) & 0xff,
    payload.length & 0xff,
    ...payload,
  ];
}

/**
 * Writes a Standard MIDI File type 1 with one independent track per instrument.
 * Uses 480 PPQ, explicit tempo/time-signature metadata, GM program changes,
 * track volume/pan controllers, and correctly ordered note events.
 */
export function exportCompositionMidi(composition: ProfessionalComposition): Uint8Array {
  const ppq = 480;
  const microsPerQuarter = Math.round(60_000_000 / clamp(composition.bpm, 20, 300));
  const tempoBytes = [
    0xff, 0x51, 0x03,
    (microsPerQuarter >>> 16) & 0xff,
    (microsPerQuarter >>> 8) & 0xff,
    microsPerQuarter & 0xff,
  ];
  const denominatorPower = composition.meter === '6/8' ? 3 : 2;
  const timeSignatureBytes = [0xff, 0x58, 0x04, composition.meter === '6/8' ? 6 : 4, denominatorPower, 24, 8];
  const globalTrack = encodeTrackChunk([
    { tick: 0, priority: 0, bytes: [0xff, 0x03, ...encodeVariableLength(encodeAscii(composition.title).length), ...encodeAscii(composition.title)] },
    { tick: 0, priority: 1, bytes: tempoBytes },
    { tick: 0, priority: 2, bytes: timeSignatureBytes },
  ]);

  const instrumentTracks = composition.tracks.map((source) => {
    const channel = clamp(Math.round(source.channel), 0, 15);
    const program = clamp(Math.round(source.gmProgram), 0, 127);
    const volume = source.muted ? 0 : clamp(Math.round(source.gain * 127), 0, 127);
    const pan = clamp(Math.round((source.pan + 1) * 63.5), 0, 127);
    const events: Array<{ tick: number; priority: number; bytes: number[] }> = [
      { tick: 0, priority: 0, bytes: [0xff, 0x03, ...encodeVariableLength(encodeAscii(source.name).length), ...encodeAscii(source.name)] },
      { tick: 0, priority: 1, bytes: [0xc0 | channel, program] },
      { tick: 0, priority: 2, bytes: [0xb0 | channel, 7, volume] },
      { tick: 0, priority: 3, bytes: [0xb0 | channel, 10, pan] },
    ];

    for (const note of source.notes) {
      const startTick = Math.max(0, Math.round(note.startBeat * ppq));
      const endTick = Math.max(startTick + 1, Math.round((note.startBeat + note.durationBeats) * ppq));
      const pitch = clamp(Math.round(note.midi), 0, 127);
      const velocity = clamp(Math.round(note.velocity * 127), 1, 127);
      events.push(
        { tick: startTick, priority: 5, bytes: [0x90 | channel, pitch, velocity] },
        { tick: endTick, priority: 4, bytes: [0x80 | channel, pitch, 0] },
      );
    }
    return encodeTrackChunk(events);
  });

  const trackCount = 1 + instrumentTracks.length;
  const header = [
    0x4d, 0x54, 0x68, 0x64, 0x00, 0x00, 0x00, 0x06,
    0x00, 0x01,
    (trackCount >>> 8) & 0xff, trackCount & 0xff,
    (ppq >>> 8) & 0xff, ppq & 0xff,
  ];
  return new Uint8Array([...header, ...globalTrack, ...instrumentTracks.flat()]);
}
