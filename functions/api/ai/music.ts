import { optionsResponse, runGemini, text, boundedNumber, type AiEnv } from "../../_shared/gemini";

const schema = {
  type: "OBJECT",
  properties: {
    name: { type: "STRING" },
    bpm: { type: "INTEGER" },
    key: { type: "STRING" },
    scale: { type: "STRING" },
    meter: { type: "STRING", enum: ["4/4", "6/8"] },
    chordDegrees: { type: "ARRAY", items: { type: "INTEGER" }, minItems: 4, maxItems: 4 },
    kick: { type: "ARRAY", items: { type: "INTEGER" }, minItems: 16, maxItems: 16 },
    snare: { type: "ARRAY", items: { type: "INTEGER" }, minItems: 16, maxItems: 16 },
    hihat: { type: "ARRAY", items: { type: "INTEGER" }, minItems: 16, maxItems: 16 },
    perc: { type: "ARRAY", items: { type: "INTEGER" }, minItems: 16, maxItems: 16 },
    arrangementNotes: { type: "STRING" },
    vocalStyleHint: { type: "STRING" },
  },
  required: ["name", "bpm", "key", "scale", "meter", "chordDegrees", "kick", "snare", "hihat", "perc", "arrangementNotes"],
};

export const onRequestOptions = ({ request }: { request: Request }) => optionsResponse(request);

export const onRequestPost = ({ request, env }: { request: Request; env: AiEnv }) =>
  runGemini(request, env, (body) => {
    const genre = text(body, "genre", "پاپ مدرن", 80);
    const mood = text(body, "mood", "احساسی", 80);
    const lyrics = text(body, "lyrics", "", 1600);
    const energy = boundedNumber(body.energy, 65, 0, 100);
    const persianFeel = body.preferPersianFeel === true;
    const prompt = `یک تنظیم موسیقی و groove دقیق بساز. سبک: ${genre}. حس: ${mood}. انرژی: ${energy}/100. رنگ ریتم ایرانی: ${persianFeel ? "بله، با امکان ۶/۸ یا حس تمبک" : "اختیاری"}. ${lyrics ? `بخشی از ترانه:\n${lyrics}\n` : ""}آرایه‌های kick، snare، hihat و perc هرکدام دقیقاً ۱۶ عدد صحیح صفر یا یک داشته باشند. chordDegrees دقیقاً ۴ درجه گام از صفر تا شش باشد. بیس و آکورد با فضای ملودی خواننده هماهنگ باشند. توضیحات کوتاه فارسی باشند.`;
    const system = "تو تنظیم‌کننده حرفه‌ای موسیقی پاپ فارسی، تلفیقی، R&B، هیپ‌هاپ و الکترونیک هستی. یک الگوی اجرایی منسجم و موسیقایی تولید کن. فقط JSON مطابق schema برگردان.";
    return { prompt, system, schema };
  });
