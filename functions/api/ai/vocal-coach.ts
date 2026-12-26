import { optionsResponse, runGemini, text, type AiEnv } from "../../_shared/gemini";

const schema = {
  type: "OBJECT",
  properties: {
    presetLabel: { type: "STRING" },
    summary: { type: "STRING" },
    settings: {
      type: "OBJECT",
      properties: {
        highPassHz: { type: "INTEGER" },
        eqLow: { type: "NUMBER" },
        eqMud: { type: "NUMBER" },
        eqMid: { type: "NUMBER" },
        eqPresence: { type: "NUMBER" },
        eqAir: { type: "NUMBER" },
        compressor: { type: "NUMBER" },
        warmth: { type: "NUMBER" },
        deEsser: { type: "NUMBER" },
        noiseGate: { type: "NUMBER" },
        autoTuneStrength: { type: "NUMBER" },
        autoTuneSpeed: { type: "NUMBER" },
        pitchShift: { type: "INTEGER" },
        formantShift: { type: "NUMBER" },
        harmonyMode: { type: "STRING", enum: ["off", "third", "fifth", "octave", "male_backing", "female_backing", "duet_mf", "choir"] },
        harmonyMix: { type: "NUMBER" },
        reverbType: { type: "STRING", enum: ["room", "hall", "plate", "cathedral"] },
        reverbMix: { type: "NUMBER" },
        delayMix: { type: "NUMBER" },
      },
      required: ["eqLow", "eqMud", "eqPresence", "eqAir", "compressor", "autoTuneStrength", "reverbMix", "delayMix"],
    },
    coachingTips: { type: "ARRAY", items: { type: "STRING" } },
  },
  required: ["presetLabel", "summary", "settings", "coachingTips"],
};

export const onRequestOptions = ({ request }: { request: Request }) => optionsResponse(request);

export const onRequestPost = ({ request, env }: { request: Request; env: AiEnv }) =>
  runGemini(request, env, (body) => {
    const goal = text(body, "goal", "صدای معمولی من را صاف، کوک و شفاف کن", 500);
    const desiredGender = ["keep", "male", "female", "choir"].includes(String(body.desiredGender))
      ? String(body.desiredGender) : "keep";
    const genre = text(body, "genre", "پاپ", 80);
    const stats = body.acousticStats && typeof body.acousticStats === "object"
      ? JSON.stringify(body.acousticStats).slice(0, 2500)
      : "هنوز ضبطی برای تحلیل آکوستیکی ارسال نشده است؛ تنظیمات شروع عمومی و امن پیشنهاد بده.";
    const prompt = `هدف کاربر: ${goal}. جهت صدای درخواستی: ${desiredGender}. سبک: ${genre}.\nداده‌های واقعی تحلیل صدا (در صورت وجود):\n${stats}\nتنظیمات DSP دقیق و قابل‌اعمال و سه توصیه عملی فارسی ارائه کن. EQ بین منفی ۸ تا مثبت ۸ دسی‌بل و مقادیر درصدی بین صفر تا صد باشند. مقدارهای لازم را در schema کامل کن.`;
    const system = "تو مهندس میکس و مسترینگ آواز و مربی خوانندگی حرفه‌ای هستی. تنظیمات متعادل و واقعی DSP پیشنهاد بده؛ هیچ‌وقت وانمود نکن صدای خام را شنیده‌ای اگر داده ضبط وجود ندارد. فقط JSON معتبر مطابق schema.";
    return { prompt, system, schema };
  });
