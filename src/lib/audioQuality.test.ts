import test from 'node:test';
import assert from 'node:assert/strict';
import { assessAudioQuality } from './audioQuality';

const clean = {
  sampleRateHz: 48000,
  channels: 1,
  durationMs: 8000,
  peak: 0.72,
  rms: 0.12,
  clippedSampleRatio: 0,
  silenceRatio: 0.08,
};

test('accepts a clean mono vocal recording inside the configured limits', () => {
  assert.deepEqual(assessAudioQuality(clean), { passed: true, issues: [] });
});

test('rejects clipping and excessive silence independently', () => {
  const report = assessAudioQuality({ ...clean, clippedSampleRatio: 0.02, silenceRatio: 0.9 });
  assert.equal(report.passed, false);
  assert.deepEqual(report.issues, ['clipping_detected', 'excessive_silence']);
});

test('rejects short, quiet, stereo, and low-rate audio', () => {
  const report = assessAudioQuality({ ...clean, durationMs: 400, sampleRateHz: 8000, channels: 2, rms: 0.001 });
  assert.deepEqual(report.issues, ['duration_out_of_range', 'unsupported_sample_rate', 'not_mono', 'signal_too_quiet']);
});

test('rejects empty signal and invalid measurements', () => {
  const report = assessAudioQuality({ ...clean, peak: 0, rms: 0, clippedSampleRatio: Number.NaN });
  assert.deepEqual(report.issues, ['signal_missing', 'signal_too_quiet', 'clipping_detected']);
});


test('accepts recordings longer than 30 seconds up to the four-minute capture limit', () => {
  assert.deepEqual(assessAudioQuality({ ...clean, durationMs: 31_000 }), { passed: true, issues: [] });
  assert.deepEqual(assessAudioQuality({ ...clean, durationMs: 240_000 }), { passed: true, issues: [] });
});

test('rejects recordings longer than the four-minute capture limit', () => {
  assert.deepEqual(assessAudioQuality({ ...clean, durationMs: 240_001 }).issues, ['duration_out_of_range']);
});
