import assert from "node:assert/strict";
import test from "node:test";
import { createEspeak } from "@spelling-creator/spellophone/node";
import { phonemizePersianLyricsWithEngine } from "./persianPhonemizer";

test("real eSpeak NG WebAssembly produces Persian IPA word drafts", async () => {
  const engine = await createEspeak({ languages: ["fa"] });
  const result = phonemizePersianLyricsWithEngine("سلام، کتاب من!", engine);
  assert.equal(result.language, "fa");
  assert.equal(result.phonemeAlphabet, "IPA");
  assert.equal(result.status, "draft_requires_review");
  assert.equal(result.syllableSegmentation, false);
  assert.match(result.engineVersion, /^\\d+\\.\\d+/);
  const words = result.tokens.filter(token => token.kind === "word" && /\\p{L}/u.test(token.text));
  assert.deepEqual(words.map(token => token.text), ["سلام", "کتاب", "من"]);
  assert.ok(words.every(token => token.ipa.trim().length > 0));
  assert.ok(result.tokens.some(token => token.text === "،" && token.kind === "punctuation"));
});

test("rejects empty or oversized lyric input before loading the engine", async () => {
  const engine = await createEspeak({ languages: ["fa"] });
  assert.throws(() => phonemizePersianLyricsWithEngine("   ", engine), /۶۰۰۰ نویسه/);
  assert.throws(() => phonemizePersianLyricsWithEngine("ا".repeat(6001), engine), /۶۰۰۰ نویسه/);
});
