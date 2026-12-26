import { optionsResponse, runGemini, text, type AiEnv } from "../../_shared/gemini";

const schema = {
  type: "object",
  properties: {
    presetLabel: { type: "string" },
    summary: { type: "string" },
    settings: {
      type: "object",
      properties: {
        highPassHz: { type: "integer" },
        eqLow: { type: "number" },
        eqMud: { type: "number" },
        eqMid: { type: "number" },
        eqPresence: { type: "number" },
        eqAir: { type: "number" },
        compressor: { type: "number" },
        warmth: { type: "number" },
        deEsser: { type: "number" },
        noiseGate: { type: "number" },
        autoTuneStrength: { type: "number" },
        autoTuneSpeed: { type: "number" },
        pitchShift: { type: "integer" },
        formantShift: { type: "number" },
        harmonyMode: { type: "string", enum: ["off", "third", "fifth", "octave", "male_backing", "female_backing", "duet_mf", "choir"] },
        harmonyMix: { type: "number" },
        reverbType: { type: "string", enum: ["room", "hall", "plate", "cathedral"] },
        reverbMix: { type: "number" },
        delayMix: { type: "number" },
      },
      required: ["eqLow", "eqMud", "eqPresence", "eqAir", "compressor", "autoTuneStrength", "reverbMix", "delayMix"],
    },
    coachingTips: { type: "array", items: { type: "string" } },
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
