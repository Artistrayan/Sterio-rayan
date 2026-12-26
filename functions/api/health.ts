import { jsonResponse, optionsResponse, type AiEnv } from "../_shared/gemini";

export const onRequestGet = ({ request, env }: { request: Request; env: AiEnv }) =>
  jsonResponse(request, { ok: true, provider: "Google Gemini", model: env.GEMINI_MODEL || "gemini-3.8-flash", configured: Boolean(env.GEMINI_API_KEY?.trim()) });

export const onRequestOptions = ({ request }: { request: Request }) => optionsResponse(request);
