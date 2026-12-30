import assert from "node:assert/strict";
import test from "node:test";
import { createEspeak } from "@spelling-creator/spellophone/node";
import { phonemizePersianLyricsWithEngine } from "../lib/persianPhonemizer";
import { proposeVocalRhythm } from "./vocalRhythmEngine";

test("creates distinct Persian word-timing proposals from real eSpeak NG IPA", async () => {
  const engine = await createEspeak({ languages: ["fa"] });
  const phonemes = phonemizePersianLyricsWithEngine("سلام، حالِ من خوبه!", engine);
  const common = { bpm: 96, meter: "4/4" as const };
  const legato = proposeVocalRhythm(phonemes, { ...common, style: "legato" });
  const rhythmic = proposeVocalRhythm(phonemes, { ...common, style: "rhythmic" });
  assert.equal(legato.events.length, 4);
  assert.equal(legato.events[0].text, "سلام");
  assert.equal(legato.events.at(-1)?.text, "خوبه");
  assert.ok(legato.totalBeats > rhythmic.totalBeats);
  assert.ok(legato.events.every(event => event.durationBeats > 0 && event.confidence === "heuristic"));
  assert.ok(legato.warnings.some(warning => warning.includes("مرزبندی هجاها")));
});

test("punctuation creates phrase pauses and meter affects phrase grid", async () => {
  const engine = await createEspeak({ languages: ["fa"] });
  const phonemes = phonemizePersianLyricsWithEngine("من می‌آیم، تو می‌مانی.", engine);
  const plan = proposeVocalRhythm(phonemes, { bpm: 110, meter: "6/8", style: "conversational" });
  assert.equal(plan.meter, "6/8");
  assert.equal(plan.events[1].pauseAfterBeats, 0.75);
  assert.ok(plan.events.at(-1)!.pauseAfterBeats >= 1.5);
  assert.ok(plan.events[2].onsetBeat > plan.events[1].onsetBeat);
});

test("rejects invalid tempo and missing phonetic words", async () => {
  const engine = await createEspeak({ languages: ["fa"] });
  const phonemes = phonemizePersianLyricsWithEngine("سلام", engine);
  assert.throws(() => proposeVocalRhythm(phonemes, { bpm: 20, meter: "4/4", style: "legato" }), /۵۰/);
  assert.throws(() => proposeVocalRhythm({ ...phonemes, tokens: [] }, { bpm: 90, meter: "4/4", style: "legato" }), /هیچ واژه/);
});
