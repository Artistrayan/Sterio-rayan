import { optionsResponse, runGemini, text, type AiEnv } from "../../_shared/gemini";

const schema = {
  type: "object",
  properties: {
    title: { type: "string" },
    genre: { type: "string" },
    mood: { type: "string" },
    suggestedBpm: { type: "integer" },
    suggestedKey: { type: "string" },
    suggestedScale: { type: "string" },
    lyrics: { type: "string" },
    singingTips: { type: "array", items: { type: "string" } },
  },
  required: ["title", "suggestedBpm", "suggestedKey", "suggestedScale", "lyrics", "singingTips"],
};

export const onRequestOptions = ({ request }: { request: Request }) => optionsResponse(request);

export const onRequestPost = ({ request, env }: { request: Request; env: AiEnv }) =>
  runGemini(request, env, (body) => {
    const mode = body.mode === "edit" ? "edit" : "generate";
    const topic = text(body, "topic", "عشق و دلتنگی شبانه", 500);
    const genre = text(body, "genre", "پاپ", 80);
    const mood = text(body, "mood", "احساسی", 80);
    const language = body.language === "en" ? "English" : "Persian (فارسی روان و خوش‌آهنگ)";
    const existing = text(body, "existingLyrics", "", 5000);
    const instruction = text(body, "instruction", "بهبود وزن، قافیه و خوش‌آهنگی برای خوانندگی", 700);
    const prompt = mode === "edit" && existing
      ? `متن ترانه را طبق دستور کاربر بازنویسی و حرفه‌ای‌تر کن. زبان: ${language}. سبک: ${genre}. حس: ${mood}. دستور: ${instruction}\n\nمتن فعلی:\n${existing}`
      : `یک ترانه کاملاً اصیل، خوش‌وزن و قابل‌خواندن تولید کن. زبان: ${language}. سبک: ${genre}. حس: ${mood}. موضوع: ${topic}. بخش‌ها: بند اول، ترجیع‌بند به‌یادماندنی، بند دوم، پل و ترجیع‌بند پایانی. از کلیشه و قافیه‌های تصنعی دوری کن.`;
    const system = "تو ترانه‌سرای حرفه‌ای و تهیه‌کننده آواز هستی. وزن هجایی، روانی زبان، قافیه طبیعی و قابلیت اجرای واقعی را رعایت کن. پاسخ فقط JSON مطابق schema باشد و توضیحات فارسی باشند.";
    return { prompt, system, schema };
  });
