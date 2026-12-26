/**
 * Persian orthographic normalization used before phonemization/alignment.
 * This module deliberately does not pretend to be a G2P/phoneme model.
 */
const ARABIC_TO_PERSIAN: Record<string, string> = {
  "\\u0643": "ک",
  "\\u064a": "ی",
  "\\u0649": "ی",
  "\\u06c0": "هٔ",
  "\\u0629": "ه",
};
const ARABIC_DIGITS = "٠١٢٣٤٥٦٧٨٩";
const PERSIAN_DIGITS = "۰۱۲۳۴۵۶۷۸۹";

export interface PersianTextToken {
  index: number;
  text: string;
  normalized: string;
  kind: "word" | "punctuation";
}

export function normalizePersianText(input: string): string {
  if (typeof input !== "string") throw new TypeError("Persian text must be a string.");
  let value = input.normalize("NFC");
  value = value.replace(/[\\u0643\\u064a\\u0649\\u06c0\\u0629]/gu, (character) => ARABIC_TO_PERSIAN[character] ?? character);
  value = value.replace(/[٠-٩]/gu, (digit) => PERSIAN_DIGITS[ARABIC_DIGITS.indexOf(digit)]);
  value = value.replace(/[۰-۹]/gu, (digit) => digit);
  value = value.replace(/[\u0640\u200e\u200f\u202a-\u202e\u2066-\u2069]/gu, "");
  value = value.replace(/[\u064b-\u065f\u0670]/gu, "");
  value = value.replace(/[\t\r\n\u00a0 ]+/gu, " ");
  value = value.replace(/\s*([،؛؟.!؟,:;])\s*/gu, "$1 ");
  value = value.replace(/\s+([،؛؟.!؟,:;])/gu, "$1");
  value = value.replace(/ {2,}/gu, " ").trim();
  return value;
}

export function tokenizePersianText(input: string): PersianTextToken[] {
  const normalized = normalizePersianText(input);
  const parts = normalized.match(/[\p{L}\p{M}\p{N}]+(?:‌[\p{L}\p{M}\p{N}]+)*|[^\s]/gu) ?? [];
  return parts.map((text, index) => ({
    index,
    text,
    normalized: text,
    kind: /^[\p{L}\p{M}\p{N}]/u.test(text) ? "word" : "punctuation",
  }));
}

export function splitPersianWords(input: string): string[] {
  return tokenizePersianText(input).filter((token) => token.kind === "word").map((token) => token.normalized);
}
