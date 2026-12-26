import type { PersianPhonemization } from "./singingClient";
import { normalizePersianText } from "./persianText";

const MAX_TEXT_LENGTH = 6000;
const MAX_WORDS = 160;

type EspeakEngine = Awaited<ReturnType<typeof loadEngine>>;
let enginePromise: Promise<EspeakEngine> | null = null;

async function loadEngine() {
  const { createEspeak } = await import("@spelling-creator/spellophone/browser");
  const engine = await createEspeak({ cdn: "jsdelivr", languages: ["fa"], fallback: () => import("@spelling-creator/spellophone/wasm2js") });
  engine.setVoice("fa");
  return engine;
}

async function getEngine(): Promise<EspeakEngine> {
  if (!enginePromise) {
    enginePromise = loadEngine().catch(error => {
      enginePromise = null;
      throw error;
    });
  }
  return enginePromise;
}

function tokenize(text: string): string[] {
  return text.match(/[\p{L}\p{M}\p{N}]+(?:\u200c[\p{L}\p{M}\p{N}]+)*|[^\s]/gu) ?? [];
}

type PhonemizerEngine = {
  version: string;
  setVoice: (voice: string) => void;
  phonemes: (text: string) => string;
};

export function phonemizePersianLyricsWithEngine(
  input: string,
  engine: PhonemizerEngine,
): PersianPhonemization {
  const normalizedText = normalizePersianText(input);
  if (!normalizedText || normalizedText.length > MAX_TEXT_LENGTH) {
    throw new Error("متن فارسی باید بین ۱ تا ۶۰۰۰ نویسه باشد.");
  }

  const rawTokens = tokenize(normalizedText);
  const words = rawTokens.filter(token => /\p{L}/u.test(token));
  if (words.length > MAX_WORDS) {
    throw new Error(`متن از سقف ${MAX_WORDS} واژه برای آوانویسی بیشتر است.`);
  }
  if (words.length === 0) throw new Error("متن، واژه فارسی قابل آوانویسی ندارد.");

  engine.setVoice("fa");
  const tokens = rawTokens.map((token, index) => {
    const hasLetters = /\p{L}/u.test(token);
    const isWord = hasLetters || /\p{N}/u.test(token);
    return {
      index,
      text: token,
      kind: isWord ? "word" as const : "punctuation" as const,
      ipa: hasLetters ? engine.phonemes(token) : "",
    };
  });

  if (!tokens.some(token => token.kind === "word" && token.ipa.length > 0)) {
    throw new Error("موتور eSpeak NG برای این متن خروجی آوایی تولید نکرد.");
  }

  return {
    language: "fa",
    normalizedText,
    engine: "eSpeak NG WebAssembly",
    engineVersion: engine.version,
    phonemeAlphabet: "IPA",
    status: "draft_requires_review",
    syllableSegmentation: false,
    tokens,
  };
}

export async function phonemizePersianLyricsLocal(input: string): Promise<PersianPhonemization> {
  const engine = await getEngine();
  return phonemizePersianLyricsWithEngine(input, engine);
}
