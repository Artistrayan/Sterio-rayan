import type { MusicalKey, MusicArrangement, ScaleType } from '../types/studio';
import { NOTE_NAMES, SCALE_DEFINITIONS } from './musicTheory';

const TRACK_IDS = ['drums', 'bass', 'harmony', 'guitar', 'pad', 'lead'] as const;
type TrackId = typeof TRACK_IDS[number];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isBinaryPattern(value: unknown): value is number[] {
  return Array.isArray(value)
    && value.length === 16
    && value.every((step) => step === 0 || step === 1);
}

function isTrackMix(value: unknown): boolean {
  if (!isRecord(value)) return false;
  return TRACK_IDS.every((id) => {
    const mix = value[id];
    if (mix === undefined) return true;
    if (!isRecord(mix)) return false;
    return typeof mix.gain === 'number'
      && Number.isFinite(mix.gain)
      && mix.gain >= 0
      && mix.gain <= 1.5
      && typeof mix.pan === 'number'
      && Number.isFinite(mix.pan)
      && mix.pan >= -1
      && mix.pan <= 1
      && typeof mix.muted === 'boolean';
  });
}

function isNoteEdits(value: unknown): boolean {
  if (!isRecord(value)) return false;
  return TRACK_IDS.every((id) => {
    const notes = value[id];
    if (notes === undefined) return true;
    return Array.isArray(notes)
      && notes.length <= 4096
      && notes.every((note) => isRecord(note)
        && Number.isInteger(note.midi) && Number(note.midi) >= 0 && Number(note.midi) <= 127
        && typeof note.startBeat === 'number' && Number.isFinite(note.startBeat) && note.startBeat >= 0
        && typeof note.durationBeats === 'number' && Number.isFinite(note.durationBeats) && note.durationBeats >= 0.04 && note.durationBeats <= 256
        && typeof note.velocity === 'number' && Number.isFinite(note.velocity) && note.velocity >= 0.01 && note.velocity <= 1);
  });
}


function isGeneratedMelody(value: unknown): boolean {
  if (!isRecord(value) || value.version !== 1 || value.engine !== 'rayan-ai-melody') return false;
  if (typeof value.bpm !== 'number' || !Number.isFinite(value.bpm) || value.bpm < 50 || value.bpm > 220
    || (value.meter !== '4/4' && value.meter !== '6/8')
    || !NOTE_NAMES.includes(value.key as MusicalKey)
    || !Object.prototype.hasOwnProperty.call(SCALE_DEFINITIONS, value.scale as ScaleType)
    || !Number.isInteger(value.variationSeed) || !Array.isArray(value.notes)
    || value.notes.length < 1 || value.notes.length > 512) return false;
  return value.notes.every((note) => isRecord(note)
    && Number.isInteger(note.midi) && Number(note.midi) >= 0 && Number(note.midi) <= 127
    && typeof note.startBeat === 'number' && Number.isFinite(note.startBeat) && note.startBeat >= 0 && note.startBeat <= 512
    && typeof note.durationBeats === 'number' && Number.isFinite(note.durationBeats) && note.durationBeats >= 0.04 && note.durationBeats <= 16
    && typeof note.velocity === 'number' && Number.isFinite(note.velocity) && note.velocity >= 0.01 && note.velocity <= 1);
}

function isVocalRhythmPlan(value: unknown): boolean {
  if (!isRecord(value)) return false;
  if (value.version !== 1 || value.engine !== 'rayan-vocal-rhythm'
    || typeof value.sourceEngine !== 'string' || typeof value.sourceEngineVersion !== 'string'
    || typeof value.bpm !== 'number' || !Number.isFinite(value.bpm) || value.bpm < 50 || value.bpm > 220
    || (value.meter !== '4/4' && value.meter !== '6/8')
    || !['conversational', 'legato', 'rhythmic'].includes(String(value.style))
    || typeof value.totalBeats !== 'number' || !Number.isFinite(value.totalBeats) || value.totalBeats < 0
    || !Array.isArray(value.events) || value.events.length > 960
    || !Array.isArray(value.warnings) || value.warnings.length > 12
    || !value.warnings.every((warning) => typeof warning === 'string' && warning.length <= 500)) return false;
  return value.events.every((event) => isRecord(event)
    && Number.isInteger(event.tokenIndex) && Number(event.tokenIndex) >= 0
    && typeof event.text === 'string' && event.text.length <= 128
    && typeof event.ipa === 'string' && event.ipa.length <= 256
    && typeof event.onsetBeat === 'number' && Number.isFinite(event.onsetBeat) && event.onsetBeat >= 0
    && typeof event.durationBeats === 'number' && Number.isFinite(event.durationBeats) && event.durationBeats > 0 && event.durationBeats <= 16
    && typeof event.pauseAfterBeats === 'number' && Number.isFinite(event.pauseAfterBeats) && event.pauseAfterBeats >= 0 && event.pauseAfterBeats <= 4
    && Number.isInteger(event.phraseIndex) && Number(event.phraseIndex) >= 0
    && event.confidence === 'heuristic');
}

function isArrangement(value: unknown): value is MusicArrangement {
  if (!isRecord(value) || !isRecord(value.drums)) return false;
  const key = value.key as MusicalKey;
  const scale = value.scale as ScaleType;
  const chordDegrees = value.chordDegrees;
  return typeof value.id === 'string'
    && typeof value.name === 'string'
    && typeof value.genre === 'string'
    && typeof value.mood === 'string'
    && typeof value.bpm === 'number'
    && Number.isFinite(value.bpm)
    && value.bpm >= 50
    && value.bpm <= 220
    && NOTE_NAMES.includes(key)
    && Object.prototype.hasOwnProperty.call(SCALE_DEFINITIONS, scale)
    && (value.meter === '4/4' || value.meter === '6/8')
    && Array.isArray(chordDegrees)
    && chordDegrees.length === 4
    && chordDegrees.every((degree) => Number.isInteger(degree) && degree >= 0 && degree <= 6)
    && isBinaryPattern(value.drums.kick)
    && isBinaryPattern(value.drums.snare)
    && isBinaryPattern(value.drums.hihat)
    && isBinaryPattern(value.drums.perc)
    && typeof value.chordsMuted === 'boolean'
    && typeof value.bassMuted === 'boolean'
    && typeof value.arpMuted === 'boolean'
    && typeof value.drumsMuted === 'boolean'
    && (value.sourceMode === 'synth' || value.sourceMode === 'upload')
    && (value.uploadedFileName === null || typeof value.uploadedFileName === 'string')
    && typeof value.uploadStartOffset === 'number'
    && Number.isFinite(value.uploadStartOffset)
    && value.uploadStartOffset >= 0
    && (value.notes === undefined || typeof value.notes === 'string')
    && (value.trackMix === undefined || isTrackMix(value.trackMix))
    && (value.noteEdits === undefined || isNoteEdits(value.noteEdits))
    && (value.vocalRhythmPlan === undefined || isVocalRhythmPlan(value.vocalRhythmPlan))
    && (value.generatedMelody === undefined || isGeneratedMelody(value.generatedMelody));
}

/** Parse and validate an exported Rayan Studio project before applying it to live state. */
export function parseRayanCompositionProject(source: string): MusicArrangement {
  let parsed: unknown;
  try {
    parsed = JSON.parse(source);
  } catch {
    throw new Error('فایل پروژه JSON معتبر نیست.');
  }

  if (!isRecord(parsed)
    || parsed.format !== 'rayan-studio-composition'
    || parsed.version !== 1
    || !isArrangement(parsed.arrangement)) {
    throw new Error('ساختار پروژه رایان معتبر نیست یا نسخه آن پشتیبانی نمی‌شود.');
  }
  return parsed.arrangement;
}
