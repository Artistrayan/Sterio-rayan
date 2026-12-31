import test from 'node:test';
import assert from 'node:assert/strict';
import { createGeneratedMelody } from './generatedMelody';
import { keyToSemitone, SCALE_DEFINITIONS } from './musicTheory';

const options = {
  bpm: 104,
  meter: '4/4' as const,
  key: 'D' as const,
  scale: 'minor' as const,
  variationSeed: 91,
};

test('normalizes generated notes to the selected scale and removes monophonic overlaps', () => {
  const raw = Array.from({ length: 68 }, (_, index) => ({
    midi: 63,
    startBeat: index * 1.2,
    durationBeats: 2,
    velocity: 0.75,
  }));
  const result = createGeneratedMelody(raw, options);
  assert.equal(result.notes.length, 68);
  const tonic = keyToSemitone(options.key);
  const intervals = SCALE_DEFINITIONS[options.scale].intervals;
  for (const [index, note] of result.notes.entries()) {
    const pitchClass = ((note.midi - tonic) % 12 + 12) % 12;
    assert.ok(intervals.includes(pitchClass));
    if (index < result.notes.length - 1) assert.ok(note.durationBeats <= 1.185 + 1e-9);
  }
  for (let index = 1; index < result.notes.length; index += 1) {
    const previous = result.notes[index - 1];
    assert.ok(previous.startBeat + previous.durationBeats < result.notes[index].startBeat);
  }
});

test('rejects short, malformed or out-of-range model melodies', () => {
  assert.throws(() => createGeneratedMelody([], options));
  assert.throws(() => createGeneratedMelody(
    Array.from({ length: 64 }, () => ({ midi: 120, startBeat: 0, durationBeats: 1, velocity: 0.8 })),
    options,
  ));
});

test('clips notes to the supported full-song duration and preserves generation metadata', () => {
  const raw = Array.from({ length: 64 }, (_, index) => ({
    midi: 62 + (index % 7),
    startBeat: index * 3.4,
    durationBeats: 1,
    velocity: 0.6,
  }));
  const result = createGeneratedMelody(raw, options);
  assert.equal(result.engine, 'rayan-ai-melody');
  assert.equal(result.variationSeed, 91);
  assert.equal(result.bpm, 104);
  assert.ok(result.notes.every(note => note.startBeat + note.durationBeats <= 224));
});
