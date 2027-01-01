function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
}
function constantTimeEqual(a, b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}
async function authenticate(request, env) {
  const expected = env.SINGING_PERSONAL_ACCESS_TOKEN?.trim();
  if (!expected || expected.length < 32) return { error: json({ error: "کلید دسترسی شخصی در Worker پیکربندی نشده است.", code: "PERSONAL_ACCESS_NOT_CONFIGURED" }, 503) };
  const token = request.headers.get("X-Rayan-Personal-Token") || "";
  if (!token || token.length > 256 || !constantTimeEqual(token, expected)) {
    return { error: json({ error: "کلید دسترسی شخصی معتبر نیست.", code: "PERSONAL_ACCESS_DENIED" }, 401) };
  }
  return { uid: "rayan-personal" };
}
function providerConfig(env) {
  const base = env.SINGING_GPU_URL?.trim();
  const secret = env.SINGING_GPU_SERVICE_TOKEN?.trim();
  if (!base || !secret) return null;
  try {
    const url = new URL(base);
    if (url.protocol !== "https:") return null;
    return { base: url.toString().replace(/\/$/, ""), secret };
  } catch { return null; }
}
function phonemizerConfig(env) {
  const base = env.PERSIAN_PHONEMIZER_URL?.trim();
  const secret = env.PERSIAN_PHONEMIZER_SERVICE_TOKEN?.trim();
  if (!base || !secret) return null;
  try {
    const url = new URL(base);
    if (url.protocol !== "https:") return null;
    return { base: url.toString().replace(/\/$/, ""), secret };
  } catch { return null; }
}
function speechToSingingConfig(env) {
  const base = env.SPEECH_TO_SINGING_URL?.trim();
  const secret = env.SPEECH_TO_SINGING_SERVICE_TOKEN?.trim();
  if (!base || !secret) return null;
  try {
    const url = new URL(base);
    if (url.protocol !== "https:") return null;
    return { base: url.toString().replace(/\/$/, ""), secret };
  } catch { return null; }
}
async function callGpu(config, path, method, ownerId, body, contentType) {
  const headers = new Headers({
    Authorization: `Bearer ${config.secret}`,
    "X-Rayan-Owner-Id": ownerId,
    Accept: "application/json",
  });
  if (contentType) headers.set("Content-Type", contentType);
  const response = await fetch(`${config.base}${path}`, {
    method, headers, body,
    signal: AbortSignal.timeout(method === "POST" ? 120000 : 30000),
  });
  const text = await response.text();
  let payload;
  try { payload = text ? JSON.parse(text) : {}; } catch { payload = { error: "GPU service returned invalid JSON" }; }
  if (!response.ok) {
    const status = response.status === 404 ? 404 : response.status === 409 ? 409 : response.status === 429 ? 429 : response.status >= 500 ? 502 : 400;
    const detail = typeof payload.error === "string" ? payload.error : typeof payload.detail === "string" ? payload.detail : "سرویس پردازش آواز درخواست را نپذیرفت.";
    return json({ error: detail.slice(0, 400), code: payload.code || "SINGING_PROVIDER_ERROR" }, status);
  }
  return json(payload, response.status);
}
export function isValidAudioContentLength(length, maxBytes) {
  if (typeof length !== "string" || !/^\d+$/.test(length)) return false;
  const size = Number(length);
  return Number.isSafeInteger(size) && size > 0 && size <= maxBytes;
}
function safeId(value) {
  return typeof value === "string" && /^[A-Za-z0-9_-]{8,100}$/.test(value);
}
async function callGpuAudio(config, path, ownerId) {
  const response = await fetch(`${config.base}${path}`, {
    method: "GET",
    headers: { Authorization: `Bearer ${config.secret}`, "X-Rayan-Owner-Id": ownerId, Accept: "audio/wav" },
    signal: AbortSignal.timeout(60000),
  });
  if (!response.ok) {
    const text = await response.text();
    let payload = {};
    try { payload = text ? JSON.parse(text) : {}; } catch {}
    return json({ error: typeof payload.error === "string" ? payload.error.slice(0, 400) : "فایل صوتی آماده نیست.", code: payload.code || "AUDIO_NOT_READY" }, response.status === 404 ? 404 : response.status >= 500 ? 502 : 409);
  }
  const type = (response.headers.get("Content-Type") || "").split(";")[0].toLowerCase();
  if (type !== "audio/wav" && type !== "audio/x-wav" && type !== "application/octet-stream") {
    return json({ error: "سرویس پردازش فایل WAV معتبر برنگرداند.", code: "INVALID_AUDIO_OUTPUT" }, 502);
  }
  const headers = new Headers({
    "Content-Type": "audio/wav",
    "Content-Disposition": 'attachment; filename="rayan-vocal.wav"',
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
  });
  const maxBytes = 80 * 1024 * 1024;
  const length = response.headers.get("Content-Length");
  if (length && !isValidAudioContentLength(length, maxBytes)) {
    await response.body?.cancel();
    return json({ error: "فایل خروجی از سقف حجم مجاز بیشتر است.", code: "AUDIO_TOO_LARGE" }, 413);
  }
  if (length) headers.set("Content-Length", length);
  if (!response.body) return json({ error: "فایل صوتی خالی از سرویس پردازش دریافت شد.", code: "EMPTY_AUDIO" }, 502);
  let streamedBytes = 0;
  const boundedBody = response.body.pipeThrough(new TransformStream({
    transform(chunk, controller) {
      streamedBytes += chunk.byteLength;
      if (streamedBytes > maxBytes) {
        controller.error(new Error("SINGING_AUDIO_SIZE_LIMIT"));
        return;
      }
      controller.enqueue(chunk);
    },
  }));
  return new Response(boundedBody, { status: 200, headers });
}
export async function handleSingingRequest(request, env, url) {
  const path = url.pathname;
  if (!path.startsWith("/api/v1/voice/") && !path.startsWith("/api/v1/singing/") && !path.startsWith("/api/v1/speech-to-singing/")) return null;
  if (request.method === "OPTIONS") return new Response(null, { status: 204 });
  const auth = await authenticate(request, env);
  if (auth.error) return auth.error;
  const config = providerConfig(env);
  const phonemizer = phonemizerConfig(env);
  const speechToSinging = speechToSingingConfig(env);
  if (path === "/api/v1/singing/capabilities" && request.method === "GET") {
    let speechProviderStatus = null;
    if (speechToSinging) {
      try {
        const statusResponse = await callGpu(speechToSinging, "/v1/speech-to-singing/capabilities", "GET", auth.uid);
        if (statusResponse.ok) speechProviderStatus = await statusResponse.json();
      } catch {}
    }
    const speechModelId = typeof speechProviderStatus?.model?.id === "string" ? speechProviderStatus.model.id : null;
    const speechToSingingReady = speechProviderStatus?.inferenceReady === true &&
      speechProviderStatus?.language?.code === "fa" &&
      speechProviderStatus?.language?.status === "verified" &&
      speechProviderStatus?.model?.status === "ready" && Boolean(speechModelId);
    return json({
      service: "rayan-singing",
      access: "private",
      providerConfigured: Boolean(config),
      phonemizerConfigured: Boolean(phonemizer),
      speechToSingingConfigured: Boolean(speechToSinging),
      speechToSingingReady,
      speechToSingingModel: speechModelId,
      inferenceReady: false,
      language: { code: "fa", status: "not_verified" },
      model: { id: null, status: "not_connected" },
      output: { format: "wav", stems: ["lead_vocal"], accompaniment: false },
      message: speechToSingingReady
        ? "موتور گفتار به آواز فارسی و مدل آن توسط سرویس اختصاصی تأیید شده‌اند."
        : speechToSinging
          ? "سرویس گفتار به آواز تنظیم شده، اما آمادگی مدل فارسی هنوز تأیید نشده است."
          : config
            ? "سرویس GPU تنظیم شده است؛ آمادگی مدل و پشتیبانی فارسی هنوز باید آزمایش شود."
            : "سرویس GPU هنوز متصل نشده است."
    });
  }
  if (path === "/api/v1/singing/phonemize" && request.method === "POST") {
    if (!phonemizer) return json({ error: "سرویس تلفظ فارسی هنوز متصل نشده است.", code: "PERSIAN_PHONEMIZER_UNAVAILABLE" }, 503);
    const length = Number(request.headers.get("Content-Length") || 0);
    if (length > 16_000) return json({ error: "متن برای تحلیل تلفظ بیش از حد بزرگ است." }, 413);
    let body;
    try { body = await request.json(); } catch { return json({ error: "بدنه JSON معتبر نیست." }, 400); }
    const text = typeof body.text === "string" ? body.text.trim() : "";
    if (!text || text.length > 6000) return json({ error: "متن فارسی باید بین ۱ تا ۶۰۰۰ نویسه باشد." }, 400);
    if (body.language !== "fa") return json({ error: "این سرویس فقط برای زبان فارسی پیکربندی شده است." }, 400);
    return callGpu(phonemizer, "/v1/phonemize", "POST", auth.uid, JSON.stringify({ language: "fa", text }), "application/json");
  }


  // Spoken Persian audio -> sung Persian vocal. This is a separate provider from RVC
  // and from the MIDI-conditioned singing endpoint; never fall back to synthetic audio.
  if (path === "/api/v1/speech-to-singing/jobs" && request.method === "POST") {
    if (!speechToSinging) return json({ error: "موتور تبدیل گفتار فارسی به آواز هنوز متصل نشده است.", code: "SPEECH_TO_SINGING_UNAVAILABLE" }, 503);
    const length = request.headers.get("Content-Length");
    if (length && !isValidAudioContentLength(length, 22 * 1024 * 1024)) return json({ error: "حجم درخواست صوتی از سقف ۲۲ مگابایت بیشتر است یا معتبر نیست." }, 413);
    let form;
    try { form = await request.formData(); } catch { return json({ error: "فرم صوتی معتبر نیست." }, 400); }
    const audio = form.get("audio");
    const lyrics = typeof form.get("lyrics") === "string" ? String(form.get("lyrics")).trim() : "";
    if (!(audio instanceof File) || !audio.size || audio.size > 20 * 1024 * 1024) return json({ error: "فایل گفتار معتبر با حداکثر حجم ۲۰ مگابایت انتخاب کن." }, 400);
    if (!["audio/wav", "audio/x-wav", "audio/mpeg", "audio/mp4", "audio/webm", "audio/ogg"].includes(audio.type)) return json({ error: "قالب فایل گفتار پشتیبانی نمی‌شود." }, 415);
    if (!lyrics || lyrics.length > 6000) return json({ error: "متن شعر باید بین ۱ تا ۶۰۰۰ نویسه باشد." }, 400);
    if (form.get("consent") !== "true") return json({ error: "رضایت صریح برای پردازش صدای گفتاری الزامی است." }, 400);
    const safeForm = new FormData();
    safeForm.set("audio", audio, audio.name || "spoken-persian.wav");
    safeForm.set("lyrics", lyrics);
    safeForm.set("language", "fa");
    safeForm.set("consent", "true");
    return callGpu(speechToSinging, "/v1/speech-to-singing/jobs", "POST", auth.uid, safeForm);
  }
  const speechJobMatch = path.match(/^\\/api\\/v1\\/speech-to-singing\\/jobs\\/([^/]+)(?:\\/(audio))?$/);
  if (speechJobMatch && safeId(speechJobMatch[1])) {
    if (!speechToSinging) return json({ error: "موتور تبدیل گفتار به آواز متصل نیست.", code: "SPEECH_TO_SINGING_UNAVAILABLE" }, 503);
    if (speechJobMatch[2] === "audio" && request.method === "GET") {
      return callGpuAudio(speechToSinging, `/v1/speech-to-singing/jobs/${encodeURIComponent(speechJobMatch[1])}/audio`, auth.uid);
    }
    if (!speechJobMatch[2] && ["GET", "DELETE"].includes(request.method)) {
      return callGpu(speechToSinging, `/v1/speech-to-singing/jobs/${encodeURIComponent(speechJobMatch[1])}`, request.method, auth.uid);
    }
  }

  if (!config) return json({ error: "موتور پردازش ابری هنوز به Worker متصل نشده است.", code: "SINGING_ENGINE_UNAVAILABLE" }, 503);

  if (path === "/api/v1/voice/enrollments" && request.method === "POST") {
    const length = Number(request.headers.get("Content-Length") || 0);
    if (length > 16 * 1024 * 1024) return json({ error: "حجم نمونه صدا از ۱۶ مگابایت بیشتر است." }, 413);
    let form;
    try { form = await request.formData(); } catch { return json({ error: "فرم نمونه صدا معتبر نیست." }, 400); }
    const file = form.get("audio");
    if (!(file instanceof File) || !file.size || file.size > 15 * 1024 * 1024) return json({ error: "فایل صوتی معتبر با حداکثر حجم ۱۵ مگابایت انتخاب کن." }, 400);
    if (!["audio/wav", "audio/x-wav", "audio/mpeg", "audio/mp4", "audio/webm", "audio/ogg"].includes(file.type)) return json({ error: "قالب فایل صوتی پشتیبانی نمی‌شود." }, 415);
    if (form.get("consent") !== "true") return json({ error: "رضایت صریح صاحب صدا الزامی است." }, 400);
    const safeForm = new FormData();
    safeForm.set("audio", file, file.name || "voice-sample");
    safeForm.set("consent", "true");
    safeForm.set("language", "fa");
    return callGpu(config, "/v1/voice/enrollments", "POST", auth.uid, safeForm);
  }

  const enrollmentMatch = path.match(/^\/api\/v1\/voice\/enrollments\/([^/]+)$/);
  if (enrollmentMatch && safeId(enrollmentMatch[1]) && ["GET", "DELETE"].includes(request.method)) {
    return callGpu(config, `/v1/voice/enrollments/${encodeURIComponent(enrollmentMatch[1])}`, request.method, auth.uid);
  }

  if (path === "/api/v1/singing/jobs" && request.method === "POST") {
    const length = Number(request.headers.get("Content-Length") || 0);
    if (length > 48_000) return json({ error: "درخواست بیش از حد بزرگ است." }, 413);
    let body;
    try { body = await request.json(); } catch { return json({ error: "بدنه JSON معتبر نیست." }, 400); }
    if (!safeId(body.enrollmentId)) return json({ error: "پروفایل صدای معتبر انتخاب نشده است." }, 400);
    const lyrics = typeof body.lyrics === "string" ? body.lyrics.trim() : "";
    if (!lyrics || lyrics.length > 6000) return json({ error: "متن ترانه باید بین ۱ تا ۶۰۰۰ نویسه باشد." }, 400);
    if (body.language !== "fa") return json({ error: "در این نسخه فقط فارسی پشتیبانی می‌شود." }, 400);
    const melody = body.melody;
    if (!melody || !Array.isArray(melody.notes) || melody.notes.length < 2 || melody.notes.length > 1200 ||
        !Number.isFinite(melody.tempo) || melody.tempo < 40 || melody.tempo > 220 ||
        !["4/4", "6/8", "3/4"].includes(melody.meter)) return json({ error: "اطلاعات ملودی یا نت‌ها معتبر نیست." }, 400);
    for (const note of melody.notes) {
      if (!note || !Number.isInteger(note.midi) || note.midi < 36 || note.midi > 96 ||
          !Number.isFinite(note.durationBeats) || note.durationBeats <= 0 || note.durationBeats > 16 ||
          typeof note.lyric !== "string" || note.lyric.length > 80) return json({ error: "یکی از نت‌ها یا هجاهای ملودی معتبر نیست." }, 400);
    }
    const safeBody = JSON.stringify({
      enrollmentId: body.enrollmentId, lyrics, language: "fa",
      melody: { notes: melody.notes, tempo: melody.tempo, meter: melody.meter },
      output: { format: "wav", stems: ["lead_vocal"], accompaniment: false },
    });
    return callGpu(config, "/v1/singing/jobs", "POST", auth.uid, safeBody, "application/json");
  }

  const jobMatch = path.match(/^\/api\/v1\/singing\/jobs\/([^/]+)(?:\/(audio))?$/);
  if (jobMatch && safeId(jobMatch[1])) {
    if (jobMatch[2] === "audio" && request.method === "GET") {
      return callGpuAudio(config, `/v1/singing/jobs/${encodeURIComponent(jobMatch[1])}/audio`, auth.uid);
    }
    if (!jobMatch[2] && ["GET", "DELETE"].includes(request.method)) {
      return callGpu(config, `/v1/singing/jobs/${encodeURIComponent(jobMatch[1])}`, request.method, auth.uid);
    }
  }
  return json({ error: "مسیر پردازش آواز پیدا نشد." }, 404);
}
