import { handleSingingRequest } from "./singing-control-plane.js";
import { handleRvcRequest } from "./rvc-control-plane.js";
import { handleLiveUpdateRequest } from "./live-update.js";

const ALLOWED_ORIGINS = new Set(["https://sterio-rayan.pages.dev","capacitor://localhost","https://localhost","http://localhost"]);
const DEFAULT_GEMINI_MODEL = "gemini-3.8-flash";
const DEFAULT_LYRIA_MODEL = "lyria-3-pro-preview";

const lyricSchema = {
  type: "object",
  properties: {
    title: { type: "string" }, genre: { type: "string" }, mood: { type: "string" },
    suggestedBpm: { type: "integer" }, suggestedKey: { type: "string" },
    suggestedScale: { type: "string" }, lyrics: { type: "string" },
    singingTips: { type: "array", items: { type: "string" } }
  },
  required: ["title","genre","mood","suggestedBpm","suggestedKey","suggestedScale","lyrics","singingTips"]
};

const musicSchema = {
  type: "object",
  properties: {
    name: { type: "string" }, bpm: { type: "integer" }, key: { type: "string" },
    scale: { type: "string" }, meter: { type: "string", enum: ["4/4","6/8"] },
    chordDegrees: { type: "array", items: { type: "integer" }, minItems: 4, maxItems: 4 },
    kick: { type: "array", items: { type: "integer" }, minItems: 16, maxItems: 16 },
    snare: { type: "array", items: { type: "integer" }, minItems: 16, maxItems: 16 },
    hihat: { type: "array", items: { type: "integer" }, minItems: 16, maxItems: 16 },
    perc: { type: "array", items: { type: "integer" }, minItems: 16, maxItems: 16 },
    melodyNotes: {
      type: "array", minItems: 64, maxItems: 512,
      items: {
        type: "object",
        properties: {
          midi: { type: "integer" }, startBeat: { type: "number" },
          durationBeats: { type: "number" }, velocity: { type: "number" }
        },
        required: ["midi","startBeat","durationBeats","velocity"]
      }
    },
    arrangementNotes: { type: "string" }, vocalStyleHint: { type: "string" }
  },
  required: ["name","bpm","key","scale","meter","chordDegrees","kick","snare","hihat","perc","melodyNotes","arrangementNotes"]
};

const songifySchema = {
  type: "object",
  properties: {
    transcript: { type: "string" }, title: { type: "string" },
    lyrics: { type: "string" }, genre: { type: "string" }, mood: { type: "string" },
    bpm: { type: "integer" }, key: { type: "string" },
    scale: { type: "string", enum: ["major","minor","phrygian_dominant","shur","pentatonic"] },
    meter: { type: "string", enum: ["4/4","6/8"] },
    chordDegrees: { type: "array", items: { type: "integer" }, minItems: 4, maxItems: 4 },
    kick: { type: "array", items: { type: "integer" }, minItems: 16, maxItems: 16 },
    snare: { type: "array", items: { type: "integer" }, minItems: 16, maxItems: 16 },
    hihat: { type: "array", items: { type: "integer" }, minItems: 16, maxItems: 16 },
    perc: { type: "array", items: { type: "integer" }, minItems: 16, maxItems: 16 },
    songPrompt: { type: "string" },
    vocalSettings: {
      type: "object",
      properties: {
        highPassHz: { type: "integer" }, eqLow: { type: "number" }, eqMud: { type: "number" },
        eqMid: { type: "number" }, eqPresence: { type: "number" }, eqAir: { type: "number" },
        compressor: { type: "number" }, warmth: { type: "number" }, deEsser: { type: "number" },
        noiseGate: { type: "number" }, autoTuneEnabled: { type: "boolean" },
        autoTuneStrength: { type: "number" }, autoTuneSpeed: { type: "number" },
        pitchShift: { type: "integer" }, formantShift: { type: "number" },
        harmonyMode: { type: "string", enum: ["off","third","fifth","octave","male_backing","female_backing","duet_mf","choir"] },
        harmonyMix: { type: "number" },
        reverbType: { type: "string", enum: ["room","hall","plate","cathedral"] },
        reverbMix: { type: "number" }, delayMix: { type: "number" }
      },
      required: ["highPassHz","eqLow","eqMud","eqMid","eqPresence","eqAir","compressor","warmth","deEsser","noiseGate","autoTuneEnabled","autoTuneStrength","autoTuneSpeed","pitchShift","formantShift","harmonyMode","harmonyMix","reverbType","reverbMix","delayMix"]
    }
  },
  required: ["transcript","title","lyrics","genre","mood","bpm","key","scale","meter","chordDegrees","kick","snare","hihat","perc","songPrompt","vocalSettings"]
};

function cors(origin) {
  const headers = {
    "Vary": "Origin",
    "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Rayan-Personal-Token, X-Rayan-Training-Consent",
    "Access-Control-Max-Age": "86400"
  };
  if (origin && ALLOWED_ORIGINS.has(origin)) headers["Access-Control-Allow-Origin"] = origin;
  return headers;
}
function json(request, data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...cors(request.headers.get("Origin")), "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" }
  });
}
function txt(value, fallback, max = 1200) {
  return typeof value === "string" ? value.trim().slice(0, max) : fallback;
}
function outputText(payload) {
  if (typeof payload.output_text === "string" && payload.output_text.trim()) return payload.output_text.trim();
  return (payload.steps || [])
    .filter(step => step.type === "model_output")
    .flatMap(step => step.content || [])
    .filter(part => part.type === "text")
    .map(part => part.text || "")
    .join("\n").trim();
}
function parseJsonText(value) {
  const cleaned = value.trim().replace(/^\`\`\`(?:json)?\s*/i, "").replace(/\`\`\`\s*$/, "");
  return JSON.parse(cleaned);
}
async function geminiStructured(request, env, input, system, schema) {
  if (!env.GEMINI_API_KEY?.trim()) return { response: json(request, { error: "کلید Gemini هنوز در Cloudflare Worker ثبت نشده است.", code: "AI_NOT_CONFIGURED" }, 503) };

  // Retry transient capacity errors, then fail over to supported Flash models.
  const primary = env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL;
  const configuredFallbacks = txt(env.GEMINI_FALLBACK_MODELS, "gemini-3.5-flash,gemini-3.5-flash-lite", 300)
    .split(",").map(value => value.trim()).filter(Boolean);
  const models = [...new Set([primary, ...configuredFallbacks])];
  let lastStatus = 503;
  let lastPayload = null;

  for (let modelIndex = 0; modelIndex < models.length; modelIndex++) {
    const model = models[modelIndex];
    for (let attempt = 0; attempt < 2; attempt++) {
      let upstream;
      try {
        upstream = await fetch("https://generativelanguage.googleapis.com/v1beta/interactions", {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-goog-api-key": env.GEMINI_API_KEY },
          body: JSON.stringify({
            model,
            input,
            system_instruction: system,
            response_format: { type: "text", mime_type: "application/json", schema },
            store: false
          }),
          signal: AbortSignal.timeout(55000)
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : "خطای ارتباط با Gemini";
        if (attempt === 0) {
          await new Promise(resolve => setTimeout(resolve, 1200));
          continue;
        }
        lastPayload = { error: { message, status: "NETWORK_ERROR" } };
        lastStatus = 503;
        break;
      }

      const payload = await upstream.json().catch(() => ({}));
      if (upstream.ok) {
        const text = outputText(payload);
        if (!text) return { response: json(request, { error: "Gemini پاسخ متنی قابل‌استفاده برنگرداند.", model }, 502) };
        try { return { data: parseJsonText(text), model }; }
        catch { return { response: json(request, { error: "ساختار پاسخ هوش مصنوعی معتبر نبود؛ دوباره تلاش کن.", model }, 502) }; }
      }

      lastStatus = upstream.status;
      lastPayload = payload;
      if (upstream.status === 401 || upstream.status === 403) {
        const message = "کلید Gemini معتبر نیست یا دسترسی مدل فعال نشده است.";
        return { response: json(request, { error: message, code: payload?.error?.status || "GEMINI_AUTH_ERROR" }, upstream.status) };
      }
      // A 429 can indicate exhausted project quota, so do not silently multiply usage.
      if (upstream.status === 429) {
        const message = "سهمیه یا محدودیت درخواست Gemini فعال شده است. وضعیت سهمیه و صورتحساب پروژه Google AI را بررسی کن.";
        return { response: json(request, { error: message, code: payload?.error?.status || "RESOURCE_EXHAUSTED" }, 429) };
      }
      if (upstream.status !== 503 && upstream.status !== 500) {
        return { response: json(request, { error: txt(payload?.error?.message, "سرویس Gemini درخواست را نپذیرفت.", 500), code: payload?.error?.status || "GEMINI_ERROR" }, 502) };
      }
      if (attempt === 0) await new Promise(resolve => setTimeout(resolve, 1200));
      else break;
    }
  }

  const detail = txt(lastPayload?.error?.message, "مدل اصلی و مدل‌های جایگزین موقتاً در دسترس نیستند.", 500);
  return { response: json(request, {
    error: "مدل اصلی Gemini با وجود تلاش مجدد در دسترس نبود و مدل‌های جایگزین نیز موفق نشدند. کمی بعد دوباره امتحان کن.",
    detail,
    code: lastPayload?.error?.status || "GEMINI_CAPACITY_EXHAUSTED",
    attemptedModels: models
  }, lastStatus === 429 ? 429 : 503) };
}
async function handleLyrics(request, env, body) {
  const mode = body.mode === "edit" ? "edit" : "generate";
  const genre = txt(body.genre, "پاپ", 80);
  const mood = txt(body.mood, "احساسی", 80);
  const language = body.language === "en" ? "English" : "Persian (فارسی روان و خوش‌آهنگ)";
  const existing = txt(body.existingLyrics, "", 5000);
  const prompt = mode === "edit" && existing
    ? `متن ترانه را طبق دستور کاربر بازنویسی کن. زبان: ${language}. سبک: ${genre}. حس: ${mood}. دستور: ${txt(body.instruction,"بهبود وزن و قافیه",700)}\n\nمتن فعلی:\n${existing}`
    : `یک ترانه کاملاً اصیل و خوش‌وزن بساز. زبان: ${language}. سبک: ${genre}. حس: ${mood}. موضوع: ${txt(body.topic,"عشق و دلتنگی شبانه",500)}. بند اول، ترجیع‌بند، بند دوم و پل داشته باشد.`;
  return geminiStructured(request, env, prompt, "ترانه‌سرای حرفه‌ای فارسی باش؛ وزن هجایی، قافیه طبیعی و قابلیت اجرای واقعی را رعایت کن. فقط JSON مطابق schema بده.", lyricSchema);
}
async function handleMusic(request, env, body) {
  const genre = txt(body.genre, "پاپ مدرن", 80), mood = txt(body.mood, "احساسی", 80);
  const energy = Math.max(0, Math.min(100, Number(body.energy) || 65));
  const variationSeed = Number.isInteger(body.variationSeed) ? body.variationSeed : 1;
  const lyrics = txt(body.lyrics, "", 4000);
  const prompt = [
    "یک آهنگ‌ساز و ملودی‌پرداز حرفه‌ای فارسی هستی. یک تنظیم کامل همراه با ملودی لید واقعاً تازه بساز؛ فقط تمپوی یک ملودی ثابت را عوض نکن.",
    "سبک: " + genre + "؛ حس: " + mood + "؛ انرژی: " + energy + "/100؛ حس ایرانی: " + (body.preferPersianFeel === true ? "بله؛ ریتم ۶/۸ و پرکاشن ایرانی در صورت تناسب" : "بر اساس شعر انتخاب کن"),
    "شناسه تنوع این اجرا: " + variationSeed + ". با هر شناسه باید ایده ملودیک متفاوتی بسازی.",
    "متن کامل ترانه و ترتیب بندها را رعایت کن:\n" + (lyrics || "متن وجود ندارد؛ یک تم سازی اصیل با هوک مشخص بساز."),
    "ملودی کامل را در ساختار مقدمه، ورس اول، پیش‌کورس، کورس، ورس دوم، کورس دوم، بریج، کورس پایانی و پایان بساز.",
    "زمان نت‌ها از ضرب صفر و برای ۵۶ میزان کامل باشد؛ هر میزان در ۴/۴ چهار ضرب و در ۶/۸ سه ضرب دارد.",
    "بین ۸۰ تا ۱۸۰ نت معنادار تولید کن؛ از لوپ چهارنُتی تکراری پرهیز کن. طول نت‌ها متنوع، جمله‌بندی با مکث و تنفس، حرکت پله‌ای همراه با پرش‌های هدفمند، پایان جمله‌های هماهنگ با آکورد، هوک مشخص کورس و بریج متضاد باشد.",
    "همه نت‌ها در گام انتخابی باشند؛ MIDI بین ۴۸ تا ۸۴، کشش ۰٫۲ تا ۳٫۵ ضرب و velocity بین ۰٫۳۵ تا ۰٫۹۵. نت‌ها بر اساس startBeat مرتب و ملودی لید تک‌صدایی و بدون هم‌پوشانی باشد.",
    "kick، snare، hihat و perc هرکدام دقیقاً ۱۶ عدد صفر یا یک و chordDegrees دقیقاً چهار درجه بین صفر تا شش باشد. در کنار ملودی توضیح کوتاه فارسی بده."
  ].join("\n");
  const result = await geminiStructured(
    request,
    env,
    prompt,
    "آهنگ‌ساز و تنظیم‌کننده حرفه‌ای موسیقی فارسی باش. ملودی باید از وزن و آوای شعر الهام بگیرد و بین بخش‌های آهنگ تفاوت واقعی داشته باشد. فقط JSON مطابق schema بده.",
    musicSchema
  );
  if (result.response) return result;
  const notes = result.data?.melodyNotes;
  const totalBeats = result.data?.meter === "6/8" ? 168 : 224;
  const validNotes = Array.isArray(notes)
    ? notes.filter(note => note && Number.isInteger(note.midi) && note.midi >= 48 && note.midi <= 84
      && Number.isFinite(note.startBeat) && note.startBeat >= 0 && note.startBeat < totalBeats
      && Number.isFinite(note.durationBeats) && note.durationBeats >= 0.2 && note.durationBeats <= 3.5
      && Number.isFinite(note.velocity) && note.velocity >= 0.01 && note.velocity <= 1)
      .sort((left, right) => left.startBeat - right.startBeat)
    : [];
  if (validNotes.length < 64 || validNotes.length > 512) {
    return { response: json(request, { error: "مدل ملودی کامل و قابل‌استفاده تولید نکرد؛ تنظیم قبلی حفظ شد.", code: "INVALID_MELODY_OUTPUT" }, 502) };
  }
  result.data.melodyNotes = validNotes;
  return result;
}
async function handleVocalCoach(request, env, body) {
  const stats = body.acousticStats && typeof body.acousticStats === "object" ? JSON.stringify(body.acousticStats).slice(0,2500) : "داده آکوستیکی در دسترس نیست؛ تنظیم عمومی متعادل بده.";
  const prompt = `هدف: ${txt(body.goal,"صدای شفاف و خوش‌طنین",500)}. سبک: ${txt(body.genre,"پاپ",80)}. جنس درخواستی: ${txt(body.desiredGender,"keep",20)}. تحلیل صوت: ${stats}. تنظیمات عملی DSP با EQ حداکثر ±۸dB و مقادیر درصدی ۰ تا ۱۰۰ بده.`;
  const schema = {
    type:"object",properties:{
      presetLabel:{type:"string"},summary:{type:"string"},
      settings:{type:"object",properties:{
        highPassHz:{type:"integer"},eqLow:{type:"number"},eqMud:{type:"number"},eqMid:{type:"number"},eqPresence:{type:"number"},eqAir:{type:"number"},
        compressor:{type:"number"},warmth:{type:"number"},deEsser:{type:"number"},noiseGate:{type:"number"},autoTuneStrength:{type:"number"},autoTuneSpeed:{type:"number"},
        pitchShift:{type:"integer"},formantShift:{type:"number"},harmonyMode:{type:"string",enum:["off","third","fifth","octave","male_backing","female_backing","duet_mf","choir"]},
        harmonyMix:{type:"number"},reverbType:{type:"string",enum:["room","hall","plate","cathedral"]},reverbMix:{type:"number"},delayMix:{type:"number"}
      },required:["eqLow","eqMud","eqPresence","eqAir","compressor","autoTuneStrength","reverbMix","delayMix"]},
      coachingTips:{type:"array",items:{type:"string"}}
    },required:["presetLabel","summary","settings","coachingTips"]
  };
  return geminiStructured(request,env,prompt,"مهندس میکس آواز و مربی خوانندگی حرفه‌ای باش. صدای ضبط را اگر نشنیده‌ای ادعای شنیدن نکن. فقط JSON بده.",schema);
}
async function handleSongify(request, env, body) {
  if (!env.GEMINI_API_KEY?.trim()) return { response: json(request,{error:"کلید Gemini در Cloudflare Worker ثبت نشده است.",code:"AI_NOT_CONFIGURED"},503) };
  const audio = typeof body.audioBase64 === "string" ? body.audioBase64 : "";
  if (!audio || audio.length > 7_500_000) return { response: json(request,{error:"فایل صوتی خالی است یا از سقف ۶۰ ثانیه بیشتر است. یک برداشت کوتاه‌تر ضبط کن."},413) };
  if (body.mimeType !== "audio/wav") return { response: json(request,{error:"قالب صوت باید WAV باشد."},415) };
  const key = txt(body.preferredKey,"A",4);
  const scale = txt(body.preferredScale,"minor",30);
  const prompt = `این فایل صوتی، خوانش ساده یا گفتار کاربر از یک متن است. اول تمام کلمات قابل‌شنیدن را دقیقاً به فارسی رونویسی کن؛ اگر بخشی نامفهوم است حدس قطعی نزن و آن را با [نامفهوم] مشخص کن. سپس همان مفهوم و واژگان اصلی را به یک ترانه فارسی خوش‌وزن و قابل‌خواندن تبدیل کن؛ یک بند، ترجیع‌بند تکرارپذیر، بند دوم و پل بساز. متن کاربر را بی‌دلیل عوض نکن. برای صدای انسانی معمولی، تنظیمی مناسب خوانندگی پیشنهاد بده. گام ترجیحی ${key} و مقیاس ${scale} است؛ در صورت ناسازگاری، گام مناسب‌تری انتخاب کن. BPM پیشنهادی فعلی ${Math.max(60,Math.min(180,Number(body.preferredBpm)||100))} است. عنوان قبلی: ${txt(body.titleHint,"",120)}. متن موجود (اگر کاربر نوشته): ${txt(body.currentLyrics,"",2500)}. آرایه‌های kick، snare، hihat و perc هرکدام دقیقاً ۱۶ عدد صفر یا یک و chordDegrees دقیقاً چهار عدد صحیح بین صفر تا شش باشند. برای سازها و خواننده توضیح کوتاه بساز.`;
  const input = [
    { type: "text", text: prompt },
    { type: "audio", data: audio, mime_type: "audio/wav" }
  ];
  const result = await geminiStructured(request,env,input,
    "تو تهیه‌کننده موسیقی، ترانه‌سرای فارسی و مهندس صدای حرفه‌ای هستی. رونویسی را از محتوای واقعی فایل انجام بده. ترانه باید طبیعی، خوش‌وزن و قابل اجرا باشد. برای تنظیم صوتی محافظه‌کار و کاربردی باش؛ pitchShift و formantShift را فقط در حد کم پیشنهاد بده. songPrompt باید یک توصیف انگلیسی دقیق برای تولید آهنگ با خواننده باشد و lyrics فارسی دقیق را داخل آن نقل کند. نام خواننده یا هنرمند واقعی را تقلید نکن. فقط JSON معتبر مطابق schema برگردان.",
    songifySchema
  );
  if (result.response) return result;
  const d = result.data;
  const noteNames = new Set(["C","C#","D","D#","E","F","F#","G","G#","A","A#","B"]);
  d.key = noteNames.has(d.key) ? d.key : key;
  d.bpm = Math.max(60,Math.min(180,Math.round(Number(d.bpm)||100)));
  d.meter = d.meter === "6/8" ? "6/8" : "4/4";
  d.chordDegrees = Array.isArray(d.chordDegrees) && d.chordDegrees.length===4 ? d.chordDegrees.map(v=>Math.max(0,Math.min(6,Math.round(Number(v)||0)))) : [0,5,3,4];
  for (const name of ["kick","snare","hihat","perc"]) {
    d[name] = Array.isArray(d[name]) && d[name].length===16 ? d[name].map(v=>v?1:0) : Array(16).fill(0);
  }
  d.vocalSettings = d.vocalSettings || {};
  d.vocalSettings.autoTuneEnabled = true;
  return { data: d };
}
async function handleSongAudio(request, env, body) {
  if (!env.GEMINI_API_KEY?.trim()) return { response: json(request,{error:"کلید Gemini در Cloudflare Worker ثبت نشده است.",code:"AI_NOT_CONFIGURED"},503) };
  const lyrics = txt(body.lyrics,"",6500);
  if (!lyrics) return { response: json(request,{error:"متن ترانه خالی است."},400) };
  const title = txt(body.title,"Rayan Stereo Song",120);
  const genre = txt(body.genre,"Persian pop",100);
  const mood = txt(body.mood,"emotional",100);
  const bpm = Math.max(60,Math.min(180,Math.round(Number(body.bpm)||100)));
  const key = txt(body.key,"A",4);
  const scale = txt(body.scale,"minor",30);
  const prompt = `Create an original Persian-language vocal song, not an instrumental. Title: ${title}. Genre: ${genre}. Mood: ${mood}. Tempo: ${bpm} BPM. Key: ${key} ${scale}. Use a polished, expressive, modern professional lead singer, natural Persian pronunciation, clear diction, memorable melodic hook, coherent verse/chorus/bridge structure, professional studio production, balanced bass and drums. Sing the following Persian lyrics as written; do not replace them with unrelated lyrics:\n\n${lyrics}\n\nAdditional production direction: ${txt(body.songPrompt,"Catchy chorus, tasteful harmony and polished mix.",1800)}. Do not imitate any named real singer or existing recording.`;
  try {
    const upstream = await fetch("https://generativelanguage.googleapis.com/v1beta/interactions",{
      method:"POST",
      headers:{"Content-Type":"application/json","x-goog-api-key":env.GEMINI_API_KEY},
      body:JSON.stringify({model:env.LYRIA_MODEL||DEFAULT_LYRIA_MODEL,input:prompt,response_format:{type:"audio"},store:false}),
      signal:AbortSignal.timeout(240000)
    });
    const payload = await upstream.json();
    if (!upstream.ok) {
      const msg = upstream.status===429 ? "سهمیه تولید موسیقی Lyria تمام شده است یا محدودیت درخواست فعال است."
        : upstream.status===401 || upstream.status===403 ? "کلید Gemini یا سطح دسترسی/صورتحساب برای مدل Lyria فعال نیست."
        : txt(payload?.error?.message,"مدل تولید موسیقی درخواست را نپذیرفت.",500);
      return {response:json(request,{error:msg,code:payload?.error?.status||"LYRIA_ERROR"},upstream.status===429?429:502)};
    }
    let audio = payload.output_audio?.data || "";
    let mime = payload.output_audio?.mime_type || "audio/mpeg";
    if (!audio) {
      for (const step of payload.steps||[]) {
        for (const part of step.content||[]) {
          if (part.type==="audio" && part.data) {
            audio=part.data;
            mime=part.mime_type||part.mimeType||mime;
          }
        }
      }
    }
    if (!audio) return {response:json(request,{error:"Lyria پاسخ داد اما فایل صوتی در خروجی نبود."},502)};
    return {data:{audioBase64:audio,mimeType:mime,model:env.LYRIA_MODEL||DEFAULT_LYRIA_MODEL}};
  } catch (error) {
    const message=error instanceof Error?error.message:"خطای ناشناخته";
    return {response:json(request,{error:/timeout|abort/i.test(message)?"ساخت آهنگ بیش از زمان مجاز طول کشید؛ دوباره تلاش کن.":message.slice(0,400)},504)};
  }
}
export default {
  async fetch(request,env) {
    const origin=request.headers.get("Origin");
    if (origin && !ALLOWED_ORIGINS.has(origin)) return json(request,{error:"Origin مجاز نیست."},403);
    const url=new URL(request.url);
    if(request.method==="OPTIONS") return new Response(null,{status:204,headers:cors(origin)});
    const liveUpdateResponse = await handleLiveUpdateRequest(request,env,url);
    if (liveUpdateResponse) return new Response(liveUpdateResponse.body, { status: liveUpdateResponse.status, statusText: liveUpdateResponse.statusText, headers: { ...Object.fromEntries(liveUpdateResponse.headers), ...cors(origin) } });
    const rvcResponse = await handleRvcRequest(request,env,url);
    if (rvcResponse) return new Response(rvcResponse.body, { status: rvcResponse.status, statusText: rvcResponse.statusText, headers: { ...Object.fromEntries(rvcResponse.headers), ...cors(origin) } });
    const singingResponse = await handleSingingRequest(request,env,url);
    if (singingResponse) return new Response(singingResponse.body, { status: singingResponse.status, statusText: singingResponse.statusText, headers: { ...Object.fromEntries(singingResponse.headers), ...cors(origin) } });
    if(url.pathname==="/api/health" && request.method==="GET") {
      return json(request,{ok:true,provider:"Google Gemini + Lyria",model:env.GEMINI_MODEL||DEFAULT_GEMINI_MODEL,lyriaModel:env.LYRIA_MODEL||DEFAULT_LYRIA_MODEL,configured:Boolean(env.GEMINI_API_KEY?.trim())});
    }
    if(request.method!=="POST") return json(request,{error:"متد درخواست پشتیبانی نمی‌شود."},405);
    const length=Number(request.headers.get("Content-Length")||0);
    if(length>8_500_000) return json(request,{error:"حجم درخواست بیش از حد مجاز است."},413);
    let body;
    try {
      body=await request.json();
      if(!body||typeof body!=="object"||Array.isArray(body)) throw new Error("invalid");
    } catch { return json(request,{error:"بدنه JSON معتبر نیست."},400); }
    let result;
    if(url.pathname==="/api/ai/lyrics") result=await handleLyrics(request,env,body);
    else if(url.pathname==="/api/ai/music") result=await handleMusic(request,env,body);
    else if(url.pathname==="/api/ai/vocal-coach") result=await handleVocalCoach(request,env,body);
    else if(url.pathname==="/api/ai/songify") result=await handleSongify(request,env,body);
    else if(url.pathname==="/api/ai/song-audio") result=await handleSongAudio(request,env,body);
    else return json(request,{error:"مسیر API پیدا نشد."},404);
    if(result.response) return result.response;
    return json(request,result.data);
  }
};
