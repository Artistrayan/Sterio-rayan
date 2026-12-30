import type { PersianPhonemization, PersianPhonemeToken } from "../lib/singingClient";

export type VocalDeliveryStyle = "conversational" | "legato" | "rhythmic";
export interface VocalRhythmOptions {
  bpm: number;
  meter: "4/4" | "6/8";
  style: VocalDeliveryStyle;
  phraseTargetBeats?: number;
  rubato?: number;
}
export interface VocalWordEvent {
  tokenIndex: number;
  text: string;
  ipa: string;
  onsetBeat: number;
  durationBeats: number;
  pauseAfterBeats: number;
  phraseIndex: number;
  confidence: "heuristic";
}
export interface VocalRhythmPlan {
  version: 1;
  engine: "rayan-vocal-rhythm";
  sourceEngine: string;
  sourceEngineVersion: string;
  bpm: number;
  meter: "4/4" | "6/8";
  style: VocalDeliveryStyle;
  events: VocalWordEvent[];
  totalBeats: number;
  warnings: string[];
}

const clamp = (value: number, min: number, max: number) => Math.max(min, Math.min(max, value));
const isPause = (text: string) => /[،,;؛]/u.test(text);
const isPhraseEnd = (text: string) => /[.!؟?]/u.test(text);

function phrasePause(token: PersianPhonemeToken | undefined): number {
  if (!token || token.kind !== "punctuation") return 0;
  if (isPhraseEnd(token.text)) return 1.5;
  if (isPause(token.text)) return 0.75;
  return 0;
}

/**
 * Produces a word-level timing draft from real Persian IPA tokens.
 * eSpeak NG does not provide reviewed syllable boundaries here, so this engine
 * deliberately does not label word events as syllables or claim syllable accuracy.
 */
export function proposeVocalRhythm(
  phonemization: PersianPhonemization,
  options: VocalRhythmOptions,
): VocalRhythmPlan {
  if (phonemization.language !== "fa" || phonemization.phonemeAlphabet !== "IPA") {
    throw new Error("موتور ریتم فقط آوانویسی فارسی با الفبای IPA را می‌پذیرد.");
  }
  if (!Number.isFinite(options.bpm) || options.bpm < 50 || options.bpm > 220) {
    throw new RangeError("سرعت باید بین ۵۰ تا ۲۲۰ BPM باشد.");
  }
  const meter = options.meter;
  const beatsPerBar = meter === "6/8" ? 3 : 4;
  const target = clamp(options.phraseTargetBeats ?? beatsPerBar * 2, beatsPerBar, beatsPerBar * 8);
  const rubato = clamp(options.rubato ?? 0.08, 0, 0.3);
  const words: Array<{ token: PersianPhonemeToken; pause: number }> = [];
  const phrases: typeof words[] = [];
  let current: typeof words = [];

  for (const token of phonemization.tokens) {
    if (token.kind === "word" && token.ipa.trim()) {
      current.push({ token, pause: 0 });
    } else {
      const pause = phrasePause(token);
      if (current.length && pause > 0) {
        current[current.length - 1].pause = pause;
        phrases.push(current);
        current = [];
      }
    }
  }
  if (current.length) phrases.push(current);
  if (!phrases.length) throw new Error("هیچ واژه آوانویسی‌شده‌ای برای پیشنهاد ریتم وجود ندارد.");

  const events: VocalWordEvent[] = [];
  let cursor = 0;
  phrases.forEach((phrase, phraseIndex) => {
    const weights = phrase.map(({ token }) => {
      // IPA symbol count is only a relative phonetic-load proxy, not a syllable count.
      const symbols = Array.from(token.ipa.replace(/[ˈˌː.\s]/gu, "")).length;
      return clamp(Math.sqrt(Math.max(1, symbols)), 1, 3.2);
    });
    const sum = weights.reduce((a, b) => a + b, 0);
    const phraseBeats = options.style === "legato"
      ? target * 1.18
      : options.style === "rhythmic"
        ? target * 0.82
        : target;
    const available = Math.max(beatsPerBar, phraseBeats - phrase.reduce((s, item) => s + item.pause, 0));
    let local = 0;
    phrase.forEach(({ token, pause }, index) => {
      const proportional = available * weights[index] / sum;
      const styleFactor = options.style === "legato" ? 1.18 : options.style === "rhythmic" ? 0.84 : 1;
      const duration = clamp(proportional * styleFactor, 0.25, beatsPerBar * 2);
      const swing = index === 0 ? 0 : (options.style === "rhythmic" ? rubato : rubato * 0.35) * (index % 2 ? 1 : -1);
      const onset = cursor + Math.max(local, local + swing);
      events.push({
        tokenIndex: token.index,
        text: token.text,
        ipa: token.ipa,
        onsetBeat: Number(onset.toFixed(4)),
        durationBeats: Number(duration.toFixed(4)),
        pauseAfterBeats: pause,
        phraseIndex,
        confidence: "heuristic",
      });
      local = onset - cursor + duration + pause;
    });
    cursor += Math.max(phraseBeats, local) + (phraseIndex < phrases.length - 1 ? beatsPerBar * 0.25 : 0);
  });

  return {
    version: 1,
    engine: "rayan-vocal-rhythm",
    sourceEngine: phonemization.engine,
    sourceEngineVersion: phonemization.engineVersion,
    bpm: options.bpm,
    meter,
    style: options.style,
    events,
    totalBeats: Number(cursor.toFixed(4)),
    warnings: [
      "این خروجی پیش‌نویس زمان‌بندی واژه‌هاست؛ مرزبندی هجاها توسط موتور آوانویسی فعلی ارائه نمی‌شود.",
      "زمان‌بندی بر اساس بار آوایی IPA و قواعد ریتمیک تخمین زده شده و باید پیش از اجرای نهایی بازبینی شود.",
    ],
  };
}
