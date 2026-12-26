import assert from "node:assert/strict";
import test from "node:test";
import { parseSyllableSequence } from "./syllableAlignment";

test("splits reviewed Persian syllables on whitespace and explicit hyphens", () => {
  assert.deepEqual(parseSyllableSequence("سا- لا\nم", 3), ["سا", "لا", "م"]);
});

test("normalizes Arabic glyph variants before alignment", () => {
  assert.deepEqual(parseSyllableSequence("كِتا ب", 2), ["کتا", "ب"]);
});

test("rejects mismatched syllable and MIDI note counts", () => {
  assert.throws(() => parseSyllableSequence("سا لا", 3), /must exactly match/);
});

test("rejects empty sequences and invalid note counts", () => {
  assert.throws(() => parseSyllableSequence("   ", 2), /must exactly match/);
  assert.throws(() => parseSyllableSequence("سا", 0), /positive integer/);
});
