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

function providerConfig(env) {
  const base = env.RVC_GPU_URL?.trim();
  const secret = env.RVC_GPU_SERVICE_TOKEN?.trim();
  if (!base || !secret) return null;
  try {
    const url = new URL(base);
    if (url.protocol !== "https:") return null;
    return { base: url.toString().replace(/\/$/, ""), secret };
  } catch {
    return null;
  }
}

function validModelId(value) {
  return typeof value === "string" && /^[A-Za-z0-9][A-Za-z0-9_.-]{0,99}$/.test(value);
}

const RVC_ALLOWED_EMAIL = "tattoo.rayan2015@gmail.com";
const RVC_FIREBASE_PROJECT_ID = "robotic-maker-99v0l";
let firebaseJwksCache = { expiresAt: 0, keys: [] };

function decodeBase64Url(value) {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized + "=".repeat((4 - normalized.length % 4) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

async function verifyFirebaseIdentityToken(request) {
  const authorization = request.headers.get("Authorization") || "";
  const match = authorization.match(/^Bearer ([A-Za-z0-9._~-]+)$/);
  if (!match) return null;
  const parts = match[1].split(".");
  if (parts.length !== 3) return null;
  let header;
  let claims;
  try {
    header = JSON.parse(new TextDecoder().decode(decodeBase64Url(parts[0])));
    claims = JSON.parse(new TextDecoder().decode(decodeBase64Url(parts[1])));
  } catch { return null; }
  if (header.alg !== "RS256" || typeof header.kid !== "string" ||
      claims.aud !== RVC_FIREBASE_PROJECT_ID || claims.iss !== `https://securetoken.google.com/${RVC_FIREBASE_PROJECT_ID}` ||
      claims.email !== RVC_ALLOWED_EMAIL || claims.email_verified !== true ||
      typeof claims.sub !== "string" || !claims.sub || claims.sub.length > 128) return null;
  const now = Math.floor(Date.now() / 1000);
  if (!Number.isFinite(claims.exp) || claims.exp <= now ||
      !Number.isFinite(claims.iat) || claims.iat > now + 300 ||
      !Number.isFinite(claims.auth_time) || claims.auth_time > now + 300) return null;
  try {
    if (firebaseJwksCache.expiresAt <= Date.now()) {
      const response = await fetch("https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com", {
        headers: { Accept: "application/json" },
        signal: AbortSignal.timeout(10000),
      });
      if (!response.ok) return null;
      const payload = await response.json();
      if (!Array.isArray(payload.keys)) return null;
      firebaseJwksCache = { keys: payload.keys, expiresAt: Date.now() + 50 * 60 * 1000 };
    }
    const jwk = firebaseJwksCache.keys.find(key => key.kid === header.kid && key.kty === "RSA");
    if (!jwk) return null;
    const key = await crypto.subtle.importKey("jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
    const valid = await crypto.subtle.verify(
      "RSASSA-PKCS1-v1_5",
      key,
      decodeBase64Url(parts[2]),
      new TextEncoder().encode(`${parts[0]}.${parts[1]}`),
    );
    return valid ? { ownerId: claims.sub, email: claims.email } : null;
  } catch {
    return null;
  }
}

async function authenticate(request, env) {
  const identity = await verifyFirebaseIdentityToken(request);
  if (!identity) {
    return { error: json({ error: "برای استفاده از موتور RVC با حساب مجاز گوگل وارد شو.", code: "RVC_GOOGLE_AUTH_REQUIRED" }, 401) };
  }
  return { ownerId: identity.ownerId, email: identity.email };
}

export async function handleRvcRequest(request, env, url) {
  const path = url.pathname;
  if (!path.startsWith("/api/v1/rvc/")) return null;
  if (request.method === "OPTIONS") return new Response(null, { status: 204 });

  const deletePairMatch = path.match(new RegExp("^/api/v1/rvc/dataset/pair/([a-f0-9]{32})$"));
  const expectedMethod = path === "/api/v1/rvc/capabilities" || path === "/api/v1/rvc/models" || path === "/api/v1/rvc/gpu-check"
    ? "GET"
    : ["/api/v1/rvc/convert", "/api/v1/rvc/dataset/pair"].includes(path) ? "POST"
    : deletePairMatch ? "DELETE" : null;
  if (!expectedMethod) return json({ error: "مسیر RVC پیدا نشد." }, 404);
  if (request.method !== expectedMethod) return json({ error: "متد درخواست برای این مسیر پشتیبانی نمی‌شود." }, 405);

  const auth = await authenticate(request, env);
  if (auth.error) return auth.error;
  const provider = providerConfig(env);

  if (deletePairMatch) {
    if (!provider) return json({ error: "درگاه خصوصی ذخیره داده آموزشی تنظیم نشده است.", code: "RVC_DATASET_PROVIDER_UNAVAILABLE" }, 503);
    const upstream = await fetch(`${provider.base}/v1/rvc/dataset/pair/${deletePairMatch[1]}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${provider.secret}`, "X-Rayan-Owner-Id": auth.ownerId, Accept: "application/json" },
      signal: AbortSignal.timeout(60000),
    });
    const payload = await upstream.json().catch(() => ({}));
    if (!upstream.ok) return json({ error: typeof payload.detail === "string" ? payload.detail.slice(0, 240) : "حذف جفت صوتی ناموفق بود.", code: "RVC_DATASET_DELETE_FAILED" }, upstream.status >= 500 ? 502 : upstream.status);
    if (payload.status !== "deleted" || payload.pairId !== deletePairMatch[1]) return json({ error: "پاسخ حذف داده آموزشی معتبر نیست." }, 502);
    return json({ status: "deleted", pairId: payload.pairId });
  }

  if (path === "/api/v1/rvc/dataset/pair") {
    if (request.headers.get("X-Rayan-Training-Consent") !== "true") {
      return json({ error: "رضایت مستقل برای ارسال نمونه‌ها و آموزش تأیید نشده است.", code: "TRAINING_CONSENT_REQUIRED" }, 403);
    }
    if (!provider) return json({ error: "درگاه خصوصی ذخیره داده آموزشی تنظیم نشده است.", code: "RVC_DATASET_PROVIDER_UNAVAILABLE" }, 503);
    const length = request.headers.get("Content-Length");
    if (length && (!/^\d+$/.test(length) || Number(length) > 60 * 1024 * 1024)) {
      return json({ error: "حجم جفت صوتی بیش از حد مجاز است.", code: "RVC_DATASET_TOO_LARGE" }, 413);
    }
    let form;
    try { form = await request.formData(); } catch { return json({ error: "فرم جفت صوتی معتبر نیست." }, 400); }
    const speech = form.get("speech");
    const singing = form.get("singing");
    const submittedTranscript = form.get("transcript");
    const manifest = form.get("manifest");
    if (!(speech instanceof File) || !(singing instanceof File) || !(manifest instanceof File)) {
      return json({ error: "فایل‌های گفتار، آواز و مشخصات آموزشی الزامی هستند." }, 400);
    }
    // Backward compatibility: older Android builds do not attach transcript.txt.
    // Recover the exact original Persian text from the submitted manifest and
    // create the UTF-8 text asset server-side; never invent transcript content.
    let manifestData;
    try {
      manifestData = JSON.parse(await manifest.text());
    } catch {
      return json({ error: "فایل مشخصات آموزشی JSON معتبر نیست.", code: "RVC_DATASET_MANIFEST_INVALID" }, 400);
    }
    const transcriptText = typeof manifestData?.text_original === "string" ? manifestData.text_original.trim() : "";
    if (!transcriptText) {
      return json({ error: "متن اصلی در مشخصات آموزشی وجود ندارد؛ فایل متن قابل بازیابی نیست.", code: "RVC_DATASET_TRANSCRIPT_MISSING" }, 400);
    }
    const transcript = submittedTranscript instanceof File
      ? submittedTranscript
      : new File([transcriptText + "\n"], "transcript.txt", { type: "text/plain" });
    for (const file of [speech, singing]) {
      if (!file.size || file.size > 25 * 1024 * 1024 || !["audio/wav", "audio/x-wav"].includes(file.type)) {
        return json({ error: "هر دو برداشت باید WAV معتبر و حداکثر ۲۵ مگابایت باشند.", code: "RVC_DATASET_AUDIO_INVALID" }, 415);
      }
    }
    if (!transcript.size || transcript.size > 16 * 1024 || (submittedTranscript instanceof File && !["text/plain", "text/plain;charset=utf-8"].includes(transcript.type))) {
      return json({ error: "فایل متن فارسی باید UTF-8 و حداکثر ۱۶ کیلوبایت باشد.", code: "RVC_DATASET_TRANSCRIPT_INVALID" }, 400);
    }
    let submittedText;
    try { submittedText = (await transcript.text()).trim(); } catch {
      return json({ error: "خواندن فایل متن فارسی ناموفق بود.", code: "RVC_DATASET_TRANSCRIPT_INVALID" }, 400);
    }
    if (submittedText !== transcriptText) {
      return json({ error: "متن ساده با متن اصلی مشخصات آموزشی مطابقت ندارد.", code: "RVC_DATASET_TRANSCRIPT_MISMATCH" }, 400);
    }
    if (manifest.size > 128 * 1024 || !["application/json", "text/json"].includes(manifest.type)) {
      return json({ error: "فایل مشخصات آموزشی معتبر نیست." }, 400);
    }
    const upstreamForm = new FormData();
    upstreamForm.set("speech", speech, "speech.wav");
    upstreamForm.set("singing", singing, "singing.wav");
    upstreamForm.set("transcript", transcript, "transcript.txt");
    upstreamForm.set("manifest", manifest, "manifest.json");
    let upstream;
    try {
      upstream = await fetch(`${provider.base}/v1/rvc/dataset/pair`, {
        method: "POST",
        headers: { Authorization: `Bearer ${provider.secret}`, "X-Rayan-Owner-Id": auth.ownerId, Accept: "application/json" },
        body: upstreamForm,
        signal: AbortSignal.timeout(120000),
      });
    } catch (error) {
      const timedOut = error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
      return json({
        error: timedOut
          ? "ارتباط با مخزن خصوصی بیش از زمان مجاز طول کشید. فایل‌های محلی حفظ شده‌اند؛ کمی بعد دوباره تلاش کن."
          : "اتصال Worker به مخزن خصوصی برقرار نشد. فایل‌های محلی حفظ شده‌اند؛ وضعیت سرویس مخزن باید بررسی شود.",
        code: timedOut ? "RVC_DATASET_UPSTREAM_TIMEOUT" : "RVC_DATASET_UPSTREAM_UNREACHABLE",
      }, timedOut ? 504 : 502);
    }
    const payload = await upstream.json().catch(() => ({}));
    if (!upstream.ok) return json({ error: typeof payload.detail === "string" ? payload.detail.slice(0, 240) : "ذخیره خصوصی جفت صوتی ناموفق بود.", code: "RVC_DATASET_UPLOAD_FAILED" }, upstream.status >= 500 ? 502 : upstream.status);
    if (payload.status !== "stored" || typeof payload.pairId !== "string") return json({ error: "پاسخ ذخیره‌سازی داده آموزشی معتبر نیست." }, 502);
    return json({ status: "stored", pairId: payload.pairId, dataset: "private" }, 201);
  }

  if (path === "/api/v1/rvc/capabilities" && request.method === "GET") {
    let inferenceReady = false;
    if (provider) {
      try {
        const probe = await fetch(`${provider.base}/v1/rvc/models`, {
          headers: { Authorization: `Bearer ${provider.secret}`, "X-Rayan-Owner-Id": auth.ownerId, Accept: "application/json" },
          signal: AbortSignal.timeout(30000),
        });
        if (probe.ok) {
          const catalog = await probe.json();
          inferenceReady = Array.isArray(catalog.models) && catalog.models.some(model =>
            model?.id === "RayanPersianSinging" && model.status === "ready" && model.task === "voice_conversion"
          );
        }
      } catch {
        inferenceReady = false;
      }
    }
    return json({
      service: "rayan-rvc",
      access: "private",
      providerConfigured: Boolean(provider),
      inferenceReady,
      conversion: "singing-to-singing-voice-conversion",
      sourceRequired: "singing-audio",
      output: { format: "wav", accompaniment: false },
      message: inferenceReady
        ? "مدل RayanPersianSinging در فهرست سرویس آماده است؛ تبدیل واقعی هنوز با فایل آواز آزموده نشده است."
        : provider
          ? "اتصال GPU تنظیم است، اما آماده‌بودن مدل RayanPersianSinging از سرویس تأیید نشد."
          : "موتور RVC هنوز به سرویس GPU متصل نشده است.",
    });
  }

  if (!provider) {
    return json({ error: "موتور تبدیل صدای RVC هنوز به Worker متصل نشده است.", code: "RVC_ENGINE_UNAVAILABLE" }, 503);
  }

  if (path === "/api/v1/rvc/gpu-check" && request.method === "GET") {
    const response = await fetch(`${provider.base}/v1/rvc/gpu-check`, {
      headers: { Authorization: `Bearer ${provider.secret}`, "X-Rayan-Owner-Id": auth.ownerId, Accept: "application/json" },
      signal: AbortSignal.timeout(90000),
    });
    let payload;
    try { payload = await response.json(); } catch { return json({ error: "پاسخ آزمون GPU معتبر نیست.", code: "RVC_GPU_CHECK_INVALID" }, 502); }
    if (!response.ok) return json({ error: payload.detail || "آزمون GPU در سرویس انجام نشد.", code: "RVC_GPU_CHECK_FAILED" }, response.status >= 500 ? 502 : 400);
    if (payload.service !== "rayan-rvc-gpu" || typeof payload.available !== "boolean" || typeof payload.cuda !== "boolean") {
      return json({ error: "ساختار نتیجه آزمون GPU معتبر نیست.", code: "RVC_GPU_CHECK_INVALID" }, 502);
    }
    return json({ service: payload.service, status: payload.status, available: payload.available, cuda: payload.cuda,
      device: Number.isInteger(payload.device) ? payload.device : null,
      deviceName: typeof payload.deviceName === "string" ? payload.deviceName.slice(0, 120) : null,
      memoryBytes: Number.isSafeInteger(payload.memoryBytes) ? payload.memoryBytes : null });
  }

  if (path === "/api/v1/rvc/models" && request.method === "GET") {
    const response = await fetch(`${provider.base}/v1/rvc/models`, {
      headers: { Authorization: `Bearer ${provider.secret}`, "X-Rayan-Owner-Id": auth.ownerId, Accept: "application/json" },
      signal: AbortSignal.timeout(30000),
    });
    if (!response.ok) return json({ error: "فهرست مدل‌های RVC از سرویس دریافت نشد.", code: "RVC_MODELS_UNAVAILABLE" }, response.status >= 500 ? 502 : 400);
    let payload;
    try { payload = await response.json(); } catch { return json({ error: "پاسخ فهرست مدل‌های RVC معتبر نیست." }, 502); }
    if (!Array.isArray(payload.models) || payload.models.length > 200) return json({ error: "ساختار فهرست مدل‌های RVC معتبر نیست." }, 502);
    const models = payload.models.filter(model => model && validModelId(model.id) &&
      typeof model.name === "string" && model.name.length <= 120 &&
      model.status === "ready" && model.task === "voice_conversion")
      .map(model => ({ id: model.id, name: model.name, language: typeof model.language === "string" ? model.language : "unknown" }));
    return json({ models });
  }

  if (path === "/api/v1/rvc/convert" && request.method === "POST") {
    const length = request.headers.get("Content-Length");
    if (length && (!/^\d+$/.test(length) || Number(length) > 32 * 1024 * 1024)) {
      return json({ error: "حجم درخواست تبدیل از ۳۲ مگابایت بیشتر است.", code: "RVC_REQUEST_TOO_LARGE" }, 413);
    }
    let form;
    try { form = await request.formData(); } catch { return json({ error: "فرم فایل صوتی معتبر نیست." }, 400); }
    const audio = form.get("audio");
    const modelId = form.get("modelId");
    const pitch = Number(form.get("pitch") ?? 0);
    const indexRate = Number(form.get("indexRate") ?? 0.75);
    const f0Method = form.get("f0Method") || "rmvpe";
    if (!(audio instanceof File) || !audio.size || audio.size > 30 * 1024 * 1024) return json({ error: "فایل آواز معتبر با حداکثر حجم ۳۰ مگابایت انتخاب کن." }, 400);
    if (!["audio/wav", "audio/x-wav", "audio/mpeg", "audio/mp4", "audio/ogg", "audio/flac"].includes(audio.type)) return json({ error: "فقط فایل صوتی WAV، MP3، M4A، OGG یا FLAC پذیرفته می‌شود." }, 415);
    if (!validModelId(modelId)) return json({ error: "مدل RVC معتبر انتخاب نشده است." }, 400);
    if (!Number.isInteger(pitch) || pitch < -12 || pitch > 12) return json({ error: "تغییر گام باید بین منفی ۱۲ تا مثبت ۱۲ نیم‌پرده باشد." }, 400);
    if (!Number.isFinite(indexRate) || indexRate < 0 || indexRate > 1) return json({ error: "Index rate باید بین صفر و یک باشد." }, 400);
    if (!["rmvpe", "harvest", "crepe"].includes(f0Method)) return json({ error: "روش استخراج گام معتبر نیست." }, 400);

    const upstreamForm = new FormData();
    upstreamForm.set("audio", audio, audio.name || "singing-source");
    upstreamForm.set("modelId", modelId);
    upstreamForm.set("pitch", String(pitch));
    upstreamForm.set("indexRate", String(indexRate));
    upstreamForm.set("f0Method", f0Method);
    const upstream = await fetch(`${provider.base}/v1/rvc/convert`, {
      method: "POST",
      headers: { Authorization: `Bearer ${provider.secret}`, "X-Rayan-Owner-Id": auth.ownerId, Accept: "audio/wav" },
      body: upstreamForm,
      signal: AbortSignal.timeout(240000),
    });
    if (!upstream.ok) {
      const detail = await upstream.text();
      return json({ error: detail.slice(0, 400) || "تبدیل RVC انجام نشد.", code: "RVC_CONVERSION_FAILED" }, upstream.status === 429 ? 429 : upstream.status >= 500 ? 502 : 400);
    }
    const mime = (upstream.headers.get("Content-Type") || "").split(";")[0].toLowerCase();
    if (mime !== "audio/wav" && mime !== "audio/x-wav" && mime !== "application/octet-stream") {
      await upstream.body?.cancel();
      return json({ error: "موتور RVC به‌جای WAV خروجی معتبر برنگرداند.", code: "RVC_INVALID_OUTPUT" }, 502);
    }
    if (!upstream.body) return json({ error: "خروجی صوتی RVC خالی است.", code: "RVC_EMPTY_OUTPUT" }, 502);
    let bytes = 0;
    const bounded = upstream.body.pipeThrough(new TransformStream({
      transform(chunk, controller) {
        bytes += chunk.byteLength;
        if (bytes > 80 * 1024 * 1024) {
          controller.error(new Error("RVC_OUTPUT_TOO_LARGE"));
          return;
        }
        controller.enqueue(chunk);
      },
    }));
    return new Response(bounded, {
      status: 200,
      headers: {
        "Content-Type": "audio/wav",
        "Content-Disposition": 'attachment; filename="rayan-rvc-vocal.wav"',
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  }

  return json({ error: "مسیر RVC پیدا نشد." }, 404);
}
