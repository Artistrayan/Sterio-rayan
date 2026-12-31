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


test('Persian vocal rhythm timing drives a scale-aware lead guide melody', () => {
  const rhythmPlan = {
    version: 1 as const,
    engine: 'rayan-vocal-rhythm' as const,
    sourceEngine: 'eSpeak NG WebAssembly',
    sourceEngineVersion: 'test',
    bpm: 104,
    meter: '4/4' as const,
    style: 'conversational' as const,
    events: [
      { tokenIndex: 0, text: 'سلام', ipa: 'sælɒːm', onsetBeat: 0, durationBeats: 1.25, pauseAfterBeats: 0, phraseIndex: 0, confidence: 'heuristic' as const },
      { tokenIndex: 2, text: 'دنیا', ipa: 'donjɒː', onsetBeat: 1.5, durationBeats: 1.75, pauseAfterBeats: 0, phraseIndex: 0, confidence: 'heuristic' as const },
      { tokenIndex: 4, text: 'خوبی', ipa: 'xubi', onsetBeat: 8, durationBeats: 1, pauseAfterBeats: 1.5, phraseIndex: 1, confidence: 'heuristic' as const },
    ],
    totalBeats: 10.5,
    warnings: ['word-level draft'],
  };
  const result = composeProfessionalArrangement({ ...arrangement, vocalRhythmPlan: rhythmPlan }, { seed: 42 });
  const lead = result.tracks.find(track => track.id === 'lead')!;
  assert.equal(lead.notes.length, rhythmPlan.events.length);
  assert.deepEqual(lead.notes.map(note => note.startBeat), [0, 1.5, 8]);
  assert.deepEqual(lead.notes.map(note => note.durationBeats), [1.15, 1.61, 0.92]);
  assert.ok(result.warnings.some(warning => warning.includes('ملودی راهنمای ساز')));

  const manuallyEdited = composeProfessionalArrangement({
    ...arrangement,
    vocalRhythmPlan: rhythmPlan,
    noteEdits: {
      lead: [{ midi: 72, startBeat: 2, durationBeats: 0.5, velocity: 0.7 }],
    },
  }, { seed: 42 });
  const manuallyEditedLead = manuallyEdited.tracks.find(track => track.id === 'lead')!;
  assert.deepEqual(manuallyEditedLead.notes, [
    { midi: 72, startBeat: 2, durationBeats: 0.5, velocity: 0.7 },
  ]);
  assert.ok(manuallyEdited.warnings.some(warning => warning.includes('نت‌های دستی')));
});

test('stale vocal rhythm tempo or meter is not applied to the lead melody', () => {
  const rhythmPlan = {
    version: 1 as const,
    engine: 'rayan-vocal-rhythm' as const,
    sourceEngine: 'eSpeak NG WebAssembly',
    sourceEngineVersion: 'test',
    bpm: 90,
    meter: '6/8' as const,
    style: 'legato' as const,
    events: [
      { tokenIndex: 0, text: 'سلام', ipa: 'sælɒːm', onsetBeat: 0, durationBeats: 2, pauseAfterBeats: 0, phraseIndex: 0, confidence: 'heuristic' as const },
    ],
    totalBeats: 2,
    warnings: [],
  };
  const result = composeProfessionalArrangement({ ...arrangement, vocalRhythmPlan: rhythmPlan }, { seed: 42 });
  const lead = result.tracks.find(track => track.id === 'lead')!;
  assert.ok(lead.notes.length > 1);
  assert.ok(result.warnings.some(warning => warning.includes('هماهنگ نیست')));
});

test('phonetic word content changes the locally proposed lead contour', () => {
  const basePlan = {
    version: 1 as const,
    engine: 'rayan-vocal-rhythm' as const,
    sourceEngine: 'eSpeak NG WebAssembly',
    sourceEngineVersion: 'test',
    bpm: 104,
    meter: '4/4' as const,
    style: 'conversational' as const,
    events: [
      { tokenIndex: 0, text: 'سلام', ipa: 'sælɒːm', onsetBeat: 0, durationBeats: 1, pauseAfterBeats: 0, phraseIndex: 0, confidence: 'heuristic' as const },
      { tokenIndex: 1, text: 'دنیا', ipa: 'donjɒː', onsetBeat: 1.25, durationBeats: 1, pauseAfterBeats: 0, phraseIndex: 0, confidence: 'heuristic' as const },
      { tokenIndex: 2, text: 'آرام', ipa: 'ɒːrɒːm', onsetBeat: 2.5, durationBeats: 1, pauseAfterBeats: 0, phraseIndex: 0, confidence: 'heuristic' as const },
    ],
    totalBeats: 4,
    warnings: [],
  };
  const first = composeProfessionalArrangement({ ...arrangement, vocalRhythmPlan: basePlan }, { seed: 1 });
  const changedPlan = {
    ...basePlan,
    events: basePlan.events.map((event, index) => ({
      ...event,
      text: ['شب', 'باران', 'تنهایی'][index],
      ipa: ['ʃæb', 'bɒːrɒːn', 'tænhɒːji'][index],
    })),
  };
  const second = composeProfessionalArrangement({ ...arrangement, vocalRhythmPlan: changedPlan }, { seed: 1 });
  assert.notDeepEqual(
    first.tracks.find(track => track.id === 'lead')!.notes.map(note => note.midi),
    second.tracks.find(track => track.id === 'lead')!.notes.map(note => note.midi),
  );
});

test('AI-generated full-song melody replaces the fixed lead motif and preserves variation', () => {
  const generatedMelody = {
    version: 1 as const,
    engine: 'rayan-ai-melody' as const,
    bpm: 104,
    meter: '4/4' as const,
    key: 'D' as const,
    scale: 'minor' as const,
    variationSeed: 77,
    notes: [
      { midi: 62, startBeat: 0, durationBeats: 0.75, velocity: 0.7 },
      { midi: 65, startBeat: 1, durationBeats: 1.25, velocity: 0.82 },
      { midi: 69, startBeat: 3, durationBeats: 0.5, velocity: 0.74 },
    ],
  };
  const result = composeProfessionalArrangement({ ...arrangement, generatedMelody });
  const lead = result.tracks.find(track => track.id === 'lead')!;
  assert.deepEqual(lead.notes, generatedMelody.notes);
  assert.ok(result.warnings.some(warning => warning.includes('ملودی مستقل')));

  const changed = composeProfessionalArrangement({
    ...arrangement,
    generatedMelody: { ...generatedMelody, variationSeed: 78, notes: [
      { midi: 74, startBeat: 0, durationBeats: 1.5, velocity: 0.9 },
      { midi: 71, startBeat: 2, durationBeats: 1, velocity: 0.68 },
    ] },
  });
  assert.notDeepEqual(changed.tracks.find(track => track.id === 'lead')!.notes, lead.notes);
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
