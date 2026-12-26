const FIREBASE_JWKS_URL = "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com";
let jwksCache = { expiresAt: 0, keys: [] };

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
}
function decodePart(value) {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "="));
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}
function decodeJson(value) {
  return JSON.parse(new TextDecoder().decode(decodePart(value)));
}
async function firebaseKeys() {
  if (jwksCache.expiresAt > Date.now() && jwksCache.keys.length) return jwksCache.keys;
  const response = await fetch(FIREBASE_JWKS_URL, { cf: { cacheTtl: 3600, cacheEverything: true } });
  if (!response.ok) throw new Error("FIREBASE_KEY_FETCH_FAILED");
  const data = await response.json();
  jwksCache = { keys: data.keys || [], expiresAt: Date.now() + 50 * 60 * 1000 };
  return jwksCache.keys;
}
async function authenticate(request, env) {
  const projectId = env.FIREBASE_PROJECT_ID?.trim();
  if (!projectId) return { error: json({ error: "احراز هویت سرویس هنوز پیکربندی نشده است.", code: "AUTH_NOT_CONFIGURED" }, 503) };
  const header = request.headers.get("Authorization") || "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!token || token.length > 12000) return { error: json({ error: "برای این عملیات باید وارد حساب کاربری شوی.", code: "AUTH_REQUIRED" }, 401) };
  try {
    const parts = token.split(".");
    if (parts.length !== 3) throw new Error("BAD_TOKEN");
    const headerPart = decodeJson(parts[0]);
    const claims = decodeJson(parts[1]);
    if (headerPart.alg !== "RS256" || typeof headerPart.kid !== "string") throw new Error("BAD_ALGORITHM");
    const now = Math.floor(Date.now() / 1000);
    if (claims.aud !== projectId || claims.iss !== `https://securetoken.google.com/${projectId}` ||
        typeof claims.sub !== "string" || !claims.sub || claims.sub.length > 128 ||
        !Number.isFinite(claims.exp) || claims.exp <= now ||
        !Number.isFinite(claims.iat) || claims.iat > now + 60 ||
        !Number.isFinite(claims.auth_time) || claims.auth_time > now + 60) throw new Error("BAD_CLAIMS");
    const jwk = (await firebaseKeys()).find((key) => key.kid === headerPart.kid);
    if (!jwk) { jwksCache.expiresAt = 0; throw new Error("UNKNOWN_KEY"); }
    const publicKey = await crypto.subtle.importKey("jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
    const valid = await crypto.subtle.verify(
      "RSASSA-PKCS1-v1_5", publicKey, decodePart(parts[2]),
      new TextEncoder().encode(`${parts[0]}.${parts[1]}`),
    );
    if (!valid) throw new Error("BAD_SIGNATURE");
    return { uid: claims.sub };
  } catch {
    return { error: json({ error: "نشست ورود معتبر نیست یا منقضی شده است؛ دوباره وارد شو.", code: "AUTH_INVALID" }, 401) };
  }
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
    return json({ error: typeof payload.error === "string" ? payload.error.slice(0, 400) : "سرویس پردازش آواز درخواست را نپذیرفت.", code: payload.code || "SINGING_PROVIDER_ERROR" }, status);
  }
  return json(payload, response.status);
}
export function isValidAudioContentLength(length, maxBytes) {
  if (typeof length !== "string" || !/^\\d+$/.test(length)) return false;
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
  if (length && (!/^\d+$/.test(length) || Number(length) > maxBytes)) {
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
  if (!path.startsWith("/api/v1/voice/") && !path.startsWith("/api/v1/singing/")) return null;
  if (request.method === "OPTIONS") return new Response(null, { status: 204 });
  const auth = await authenticate(request, env);
  if (auth.error) return auth.error;
  const config = providerConfig(env);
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
