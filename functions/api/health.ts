import { jsonResponse, type AiEnv } from "../_shared/gemini";

export const onRequestGet = ({ request, env }: { request: Request; env: AiEnv }) =>
  jsonResponse(request, { ok: true, provider: "Google Gemini", model: env.GEMINI_MODEL || "gemini-2.5-flash", configured: Boolean(env.GEMINI_API_KEY?.trim()) });

export const onRequestOptions = ({ request }: { request: Request }) =>
  new Response(null, { status: 204, headers: { "Access-Control-Allow-Origin": request.headers.get("Origin") || "https://sterio-rayan.pages.dev", "Access-Control-Allow-Methods": "GET, OPTIONS", "Access-Control-Allow-Headers": "Content-Type", "Vary": "Origin" } });
