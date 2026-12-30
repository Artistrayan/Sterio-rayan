import test from 'node:test';
import assert from 'node:assert/strict';
import { composeProfessionalArrangement, exportCompositionMidi } from './professionalComposer';
import type { MusicArrangement } from '../types/studio';

const arrangement: MusicArrangement = {
  id: 'test', name: 'Persian Pop', genre: 'پاپ', mood: 'احساسی', bpm: 104,
  key: 'D', scale: 'minor', meter: '4/4', chordDegrees: [0, 5, 3, 4],
  drums: { kick: Array(16).fill(0), snare: Array(16).fill(0), hihat: Array(16).fill(0), perc: Array(16).fill(0) },
  chordsMuted: false, bassMuted: false, arpMuted: false, drumsMuted: false,
  sourceMode: 'synth', uploadedFileName: null, uploadStartOffset: 0,
};

test('composition is deterministic and contains a complete song form', () => {
  const first = composeProfessionalArrangement(arrangement, { seed: 9127 });
  const second = composeProfessionalArrangement(arrangement, { seed: 9127 });
  assert.deepEqual(first, second);
  assert.equal(first.sections.length, 9);
  assert.equal(first.sections[0].kind, 'intro');
  assert.equal(first.sections.at(-1)?.kind, 'outro');
  assert.equal(first.totalBars, first.sections.reduce((sum, part) => sum + part.bars, 0));
});

test('composition produces independent, bounded multi-instrument note tracks', () => {
  const result = composeProfessionalArrangement(arrangement, { seed: 42 });
  assert.equal(result.tracks.length, 6);
  for (const track of result.tracks) {
    assert.ok(track.notes.length > 0, `${track.name} should contain notes`);
    for (const note of track.notes) {
      assert.ok(note.midi >= 0 && note.midi <= 127);
      assert.ok(note.startBeat >= 0 && note.startBeat < result.totalBeats);
      assert.ok(note.durationBeats > 0);
      assert.ok(note.velocity > 0 && note.velocity <= 1);
    }
  }
});

test('MIDI export is a valid multi-track Standard MIDI file', () => {
  const result = composeProfessionalArrangement(arrangement, { seed: 7 });
  const bytes = exportCompositionMidi(result);
  assert.equal(String.fromCharCode(...bytes.slice(0, 4)), 'MThd');
  assert.ok(bytes.length > 1024);
  assert.equal(String.fromCharCode(...bytes.slice(14, 18)), 'MTrk');
});

test('6/8 composition retains its meter and reports Persian quarter-tone limitation', () => {
  const result = composeProfessionalArrangement(
    { ...arrangement, meter: '6/8', scale: 'shur' },
    { seed: 8 },
  );
  assert.equal(result.beatsPerBar, 3);
  assert.equal(result.meter, '6/8');
  assert.ok(result.warnings.some((warning) => warning.includes('ربع‌پرده')));
});
