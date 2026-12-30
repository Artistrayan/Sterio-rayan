import assert from 'node:assert/strict';
import test from 'node:test';
import type { VocalRhythmPlan } from '../types/studio';
import { parseBeatInput, updateVocalWordTimingPlan } from './vocalRhythmTiming';

const plan: VocalRhythmPlan = {
  version: 1,
  engine: 'rayan-vocal-rhythm',
  sourceEngine: 'eSpeak NG WebAssembly',
  sourceEngineVersion: 'test',
  bpm: 100,
  meter: '4/4',
  style: 'conversational',
  events: [
    { tokenIndex: 0, text: 'سلام', ipa: 'sælɒːm', onsetBeat: 1, durationBeats: 1.5, pauseAfterBeats: 0.75, phraseIndex: 0, confidence: 'heuristic' },
    { tokenIndex: 1, text: 'دنیا', ipa: 'donjɒː', onsetBeat: 3.5, durationBeats: 2, pauseAfterBeats: 0, phraseIndex: 0, confidence: 'heuristic' },
  ],
  totalBeats: 5.5,
  warnings: [],
};

test('parses Latin, Persian and Arabic decimal input without accepting malformed values', () => {
  assert.equal(parseBeatInput('12.75'), 12.75);
  assert.equal(parseBeatInput('۱۲٫۷۵'), 12.75);
  assert.equal(parseBeatInput('١٢,٧٥'), 12.75);
  assert.equal(parseBeatInput(''), null);
  assert.equal(parseBeatInput('1.2.3'), null);
  assert.equal(parseBeatInput('Infinity'), null);
});

test('updates only the selected word and recalculates total beats including its pause', () => {
  const next = updateVocalWordTimingPlan(plan, 0, { onsetBeat: 2.25, durationBeats: 2 });
  assert.equal(next.events[0].onsetBeat, 2.25);
  assert.equal(next.events[0].durationBeats, 2);
  assert.deepEqual(next.events[1], plan.events[1]);
  assert.equal(next.totalBeats, 5.5);
  assert.equal(plan.events[0].onsetBeat, 1);
});

test('clamps edited values to supported timing bounds and rejects invalid indexes', () => {
  const next = updateVocalWordTimingPlan(plan, 0, { onsetBeat: 9000, durationBeats: 0 });
  assert.equal(next.events[0].onsetBeat, 4096);
  assert.equal(next.events[0].durationBeats, 0.05);
  const nonFinite = updateVocalWordTimingPlan(plan, 0, { onsetBeat: Number.NaN, durationBeats: Number.POSITIVE_INFINITY });
  assert.equal(nonFinite.events[0].onsetBeat, plan.events[0].onsetBeat);
  assert.equal(nonFinite.events[0].durationBeats, plan.events[0].durationBeats);
  assert.equal(updateVocalWordTimingPlan(plan, -1, { onsetBeat: 4 }), plan);
  assert.equal(updateVocalWordTimingPlan(plan, 99, { onsetBeat: 4 }), plan);
});
