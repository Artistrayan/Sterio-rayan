import test from "node:test";
import assert from "node:assert/strict";
import { normalizePersianText, splitPersianWords, tokenizePersianText } from "./persianText";

test("normalizes Arabic kaf and yeh to Persian code points", () => {
  assert.equal(normalizePersianText("كتاب علي"), "کتاب علی");
});

test("normalizes Arabic and Persian digits without changing their values", () => {
  assert.equal(normalizePersianText("۱۲۳ ٤٥٦"), "۱۲۳ ۴۵۶");
});

test("removes tatweel, directional controls and optional Arabic vowel marks", () => {
  assert.equal(normalizePersianText("سَـلام\u200f"), "سلام");
});

test("preserves Persian half-space inside compounds", () => {
  assert.deepEqual(splitPersianWords("می‌روم خانه"), ["می‌روم", "خانه"]);
});

test("normalizes punctuation spacing and tokenizes punctuation separately", () => {
  assert.equal(normalizePersianText("سلام ، دنیا ؟"), "سلام، دنیا؟");
  assert.deepEqual(tokenizePersianText("سلام، دنیا؟").map((item) => item.kind), ["word", "punctuation", "word", "punctuation"]);
});

test("does not claim to produce phonemes or syllables", () => {
  assert.deepEqual(splitPersianWords("آوازِ فارسی"), ["آواز", "فارسی"]);
});
