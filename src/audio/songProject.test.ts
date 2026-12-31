import test from 'node:test';
import assert from 'node:assert/strict';
import { parseRayanCompositionProject } from './songProject';
import type { MusicArrangement } from '../types/studio';

const arrangement: MusicArrangement = {
  id: 'song-1', name: 'آهنگ آزمایشی', genre: 'pop', mood: 'emotional',
  bpm: 104, key: 'D', scale: 'minor', meter: '4/4', chordDegrees: [0, 5, 3, 4],
  drums: {
    kick: Array(16).fill(0), snare: Array(16).fill(0),
    hihat: Array(16).fill(0), perc: Array(16).fill(0),
  },
  chordsMuted: false, bassMuted: false, arpMuted: false, drumsMuted: false,
  sourceMode: 'synth', uploadedFileName: null, uploadStartOffset: 0,
  trackMix: { lead: { gain: 0.8, pan: -0.2, muted: false } },
};

const envelope = (value: unknown) => JSON.stringify({
  format: 'rayan-studio-composition',
  version: 1,
  arrangement: value,
});

test('imports a valid portable project and preserves its per-track mixer', () => {
  const parsed = parseRayanCompositionProject(envelope(arrangement));
  assert.deepEqual(parsed, arrangement);
  assert.equal(parsed.trackMix?.lead?.gain, 0.8);
});

test('rejects unknown project formats and malformed musical data', () => {
  assert.throws(() => parseRayanCompositionProject(JSON.stringify({ format: 'other', version: 1 })));
  assert.throws(() => parseRayanCompositionProject(envelope({ ...arrangement, bpm: 999 })));
  assert.throws(() => parseRayanCompositionProject(envelope({
    ...arrangement,
    drums: { ...arrangement.drums, kick: [1, 0] },
  })));
});

test('round-trips generated AI melody and rejects malformed generated notes', () => {
  const withMelody = {
    ...arrangement,
    generatedMelody: {
      version: 1,
      engine: 'rayan-ai-melody',
      bpm: 104,
      meter: '4/4',
      key: 'D',
      scale: 'minor',
      variationSeed: 123,
      notes: [
        { midi: 67, startBeat: 0, durationBeats: 0.75, velocity: 0.8 },
        { midi: 69, startBeat: 1, durationBeats: 1.25, velocity: 0.7 },
      ],
    },
  };
  assert.deepEqual(parseRayanCompositionProject(envelope(withMelody)), withMelody);
  assert.throws(() => parseRayanCompositionProject(envelope({
    ...arrangement,
    generatedMelody: { ...withMelody.generatedMelody, notes: [{ midi: 200, startBeat: 0, durationBeats: 1, velocity: 0.8 }] },
  })));
});

test('rejects invalid track mixer values before they reach audio rendering', () => {
  assert.throws(() => parseRayanCompositionProject(envelope({
    ...arrangement,
    trackMix: { bass: { gain: 3, pan: 0, muted: false } },
  })));
});

test('round-trips editable piano-roll notes and rejects unsafe note data', () => {
  const withNotes = {
    ...arrangement,
    noteEdits: { lead: [{ midi: 67, startBeat: 2.5, durationBeats: 0.75, velocity: 0.72 }] },
  };
  assert.deepEqual(parseRayanCompositionProject(envelope(withNotes)), withNotes);
  assert.throws(() => parseRayanCompositionProject(envelope({
    ...arrangement,
    noteEdits: { lead: [{ midi: 140, startBeat: 0, durationBeats: 1, velocity: 0.8 }] },
  })));
});
