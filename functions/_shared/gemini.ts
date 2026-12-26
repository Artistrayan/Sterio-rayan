export interface AiEnv {
  GEMINI_API_KEY?: string;
  GEMINI_MODEL?: string;
}

const ALLOWED_ORIGINS = new Set([
  "https://sterio-rayan.pages.dev",
  "capacitor://localhost",
  "https://localhost",
  "http://localhost",
]);

function corsHeaders(origin: string | null): Headers {
  const headers = new Headers({
    "Vary": "Origin",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "86400",
  });
  if (origin && ALLOWED_ORIGINS.has(origin)) {
    headers.set("Access-Control-Allow-Origin", origin);
  }
  return headers;
}

export function optionsResponse(request: Request): Response {
  const origin = request.headers.get("Origin");
  if (origin && !ALLOWED_ORIGINS.has(origin)) {
    return Response.json({ error: "Origin مجاز نیست." }, { status: 403 });
  }
  return new Response(null, { status: 204, headers: corsHeaders(origin) });
}

export function jsonResponse(request: Request, body: unknown, status = 200): Response {
  const origin = request.headers.get("Origin");
  const headers = corsHeaders(origin);
  headers.set("Content-Type", "application/json; charset=utf-8");
  return new Response(JSON.stringify(body), { status, headers });
}

function cleanText(value: unknown, fallback: string, maxLength: number): string {
  return typeof value === "string" ? value.trim().slice(0, maxLength) : fallback;
}

export function boundedNumber(value: unknown, fallback: number, min: number, max: number): number {
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fallback;
}

export async function runGemini(
  request: Request,
  env: AiEnv,
  build: (body: Record<string, unknown>) => { prompt: string; system: string; schema: Record<string, unknown> },
): Promise<Response> {
  const origin = request.headers.get("Origin");
  if (origin && !ALLOWED_ORIGINS.has(origin)) {
    return jsonResponse(request, { error: "Origin مجاز نیست." }, 403);
  }
  if (request.method !== "POST") {
    return jsonResponse(request, { error: "متد درخواست پشتیبانی نمی‌شود." }, 405);
  }
  if (!env.GEMINI_API_KEY?.trim()) {
    return jsonResponse(request, {
      error: "کلید Gemini هنوز در تنظیمات Cloudflare Pages ثبت نشده است. متغیر محرمانه GEMINI_API_KEY را در محیط Production اضافه کنید.",
      code: "AI_NOT_CONFIGURED",
    }, 503);
  }

  const length = Number(request.headers.get("Content-Length") || 0);
  if (length > 64_000) {
    return jsonResponse(request, { error: "حجم درخواست بیش از حد مجاز است." }, 413);
  }

  let body: Record<string, unknown>;
  try {
    const parsed: unknown = await request.json();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return jsonResponse(request, { error: "ساختار درخواست معتبر نیست." }, 400);
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return jsonResponse(request, { error: "بدنه درخواست JSON معتبر نیست." }, 400);
  }

  try {
    const input = build(body);
    const model = cleanText(env.GEMINI_MODEL, "gemini-3.8-flash", 100);
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/interactions`;
    const upstream = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": env.GEMINI_API_KEY,
      },
      body: JSON.stringify({
        model,
        input: input.prompt,
        system_instruction: input.system,
        generation_config: { thinking_level: "low" },
        response_format: {
          type: "text",
          mime_type: "application/json",
          schema: input.schema,
        },
        store: false,
      }),
      signal: AbortSignal.timeout(55_000),
    });

    const payload = await upstream.json() as {
      output_text?: string;
      status?: string;
      steps?: Array<{ type?: string; content?: Array<{ type?: string; text?: string }> }>;
      error?: { message?: string; status?: string };
    };

    if (!upstream.ok) {
      const message = payload.error?.message || "سرویس Gemini درخواست را نپذیرفت.";
      const status = upstream.status === 429 ? 429 : upstream.status >= 500 ? 502 : 502;
      return jsonResponse(request, {
        error: upstream.status === 429
          ? "سهمیه یا محدودیت درخواست Gemini پر شده است؛ کمی بعد دوباره تلاش کنید."
          : upstream.status === 401 || upstream.status === 403
            ? "کلید Gemini معتبر نیست یا دسترسی مدل فعال نشده است."
            : message.slice(0, 500),
        code: payload.error?.status || "GEMINI_UPSTREAM_ERROR",
      }, status);
    }

    const outputText = payload.output_text || payload.steps
      ?.filter((step) => step.type === "model_output")
      .flatMap((step) => step.content || [])
      .filter((part) => part.type === "text")
      .map((part) => part.text || "")
      .join("");
    const text = outputText?.trim();
    if (!text) {
      return jsonResponse(request, {
        error: payload.status ? `Gemini پاسخ قابل‌استفاده نداد: ${payload.status}` : "پاسخ خالی از Gemini دریافت شد.",
      }, 502);
    }

    const cleaned = text.replace(/^\`\`\`(?:json)?\s*/i, "").replace(/\`\`\`\s*$/, "").trim();
    const result = JSON.parse(cleaned) as Record<string, unknown>;
    return jsonResponse(request, result);
  } catch (error) {
    const message = error instanceof Error ? error.message : "خطای ناشناخته در پردازش درخواست.";
    const timedOut = /timeout|timed out|abort/i.test(message);
    return jsonResponse(request, {
      error: timedOut ? "پاسخ Gemini بیش از زمان مجاز طول کشید؛ دوباره تلاش کنید." : message.slice(0, 500),
    }, timedOut ? 504 : 500);
  }
}

export function text(body: Record<string, unknown>, key: string, fallback: string, max = 1200): string {
  return cleanText(body[key], fallback, max);
}
