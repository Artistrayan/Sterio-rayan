import { normalizePersianText } from "./persianText";

export function parseSyllableSequence(input: string, expectedNoteCount: number): string[] {
  if (!Number.isInteger(expectedNoteCount) || expectedNoteCount < 1) {
    throw new RangeError("Expected note count must be a positive integer.");
  }

  const normalized = normalizePersianText(input).replace(/[‐‑–—-]/gu, " ");
  const syllables = normalized.split(/\s+/u).filter(Boolean);
  if (syllables.length !== expectedNoteCount) {
    throw new Error(
      `Syllable count (${syllables.length}) must exactly match MIDI note count (${expectedNoteCount}).`,
    );
  }
  return syllables;
}
