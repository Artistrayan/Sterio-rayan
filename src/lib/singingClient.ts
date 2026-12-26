export interface SingingAuth {
  getPersonalToken: () => string;
}
export interface SingingEnrollment {
  enrollmentId: string;
  status: "queued" | "processing" | "ready" | "failed";
  createdAt?: string;
  expiresAt?: string;
}
export interface SingingNote {
  midi: number;
  durationBeats: number;
  lyric: string;
}
export interface SingingJobInput {
  enrollmentId: string;
  lyrics: string;
  melody: {
    notes: SingingNote[];
    tempo: number;
    meter: "4/4" | "6/8" | "3/4";
  };
}
export interface PersianPhonemeToken {
  index: number;
  text: string;
  kind: "word" | "punctuation";
  ipa: string;
}
export interface PersianPhonemization {
  language: "fa";
  normalizedText: string;
  engine: string;
  engineVersion: string;
  phonemeAlphabet: "IPA";
  status: "draft_requires_review";
  syllableSegmentation: false;
  tokens: PersianPhonemeToken[];
}
export interface SingingJob {
  jobId: string;
  status: "queued" | "preprocessing" | "synthesizing" | "postprocessing" | "succeeded" | "failed" | "cancelled" | "expired";
  progress?: number;
  message?: string;
  error?: string;
}
const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL ||
  (import.meta.env.DEV ? "" : "https://rayan-stereo-ai.rayan-market.workers.dev");

async function authorizedFetch(auth: SingingAuth, path: string, init: RequestInit = {}): Promise<Response> {
  const token = auth.getPersonalToken();
  if (!token) throw new Error("کلید دسترسی شخصی را وارد کن.");
  const headers = new Headers(init.headers);
  headers.set("X-Rayan-Personal-Token", token);
  headers.set("Accept", headers.get("Accept") || "application/json");
  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...init, headers, credentials: "omit", cache: "no-store",
  });
  if (!response.ok) {
    let message = "درخواست پردازش آواز ناموفق بود.";
    try {
      const payload = await response.json() as { error?: string };
      if (payload.error) message = payload.error;
    } catch {}
    throw new Error(message);
  }
  return response;
}
export async function enrollVoice(auth: SingingAuth, audio: Blob, consent: boolean): Promise<SingingEnrollment> {
  if (consent !== true) throw new Error("برای ثبت صدای شخصی، رضایت صریح لازم است.");
  if (!audio.size || audio.size > 15 * 1024 * 1024) throw new Error("نمونه صدا باید حداکثر ۱۵ مگابایت باشد.");
  const form = new FormData();
  const ext = audio.type.includes("wav") ? "wav" : audio.type.includes("mpeg") ? "mp3" : audio.type.includes("ogg") ? "ogg" : "webm";
  form.set("audio", audio, `rayan-voice-sample.${ext}`);
  form.set("consent", "true");
  const response = await authorizedFetch(auth, "/api/v1/voice/enrollments", { method: "POST", body: form });
  return response.json() as Promise<SingingEnrollment>;
}
export async function getVoiceEnrollment(auth: SingingAuth, enrollmentId: string): Promise<SingingEnrollment> {
  return (await authorizedFetch(auth, `/api/v1/voice/enrollments/${encodeURIComponent(enrollmentId)}`)).json() as Promise<SingingEnrollment>;
}
export async function deleteVoiceEnrollment(auth: SingingAuth, enrollmentId: string): Promise<void> {
  await authorizedFetch(auth, `/api/v1/voice/enrollments/${encodeURIComponent(enrollmentId)}`, { method: "DELETE" });
}
export async function phonemizePersianLyrics(auth: SingingAuth, text: string): Promise<PersianPhonemization> {
  const response = await authorizedFetch(auth, "/api/v1/singing/phonemize", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ language: "fa", text }),
  });
  return response.json() as Promise<PersianPhonemization>;
}
export async function createSingingJob(auth: SingingAuth, input: SingingJobInput): Promise<SingingJob> {
  const response = await authorizedFetch(auth, "/api/v1/singing/jobs", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ...input, language: "fa" }),
  });
  return response.json() as Promise<SingingJob>;
}
export async function getSingingJob(auth: SingingAuth, jobId: string): Promise<SingingJob> {
  return (await authorizedFetch(auth, `/api/v1/singing/jobs/${encodeURIComponent(jobId)}`)).json() as Promise<SingingJob>;
}
export async function cancelSingingJob(auth: SingingAuth, jobId: string): Promise<void> {
  await authorizedFetch(auth, `/api/v1/singing/jobs/${encodeURIComponent(jobId)}`, { method: "DELETE" });
}
export async function downloadSingingVocal(auth: SingingAuth, jobId: string): Promise<Blob> {
  const response = await authorizedFetch(auth, `/api/v1/singing/jobs/${encodeURIComponent(jobId)}/audio`, {
    headers: { Accept: "audio/wav" },
  });
  const blob = await response.blob();
  if (!blob.size || blob.type !== "audio/wav") throw new Error("فایل خروجی WAV معتبر نیست.");
  return blob;
}

export interface SingingCapabilities {
  service: string;
  access: "private";
  providerConfigured: boolean;
  phonemizerConfigured: boolean;
  inferenceReady: boolean;
  language: { code: "fa"; status: "not_verified" | "verified" };
  model: { id: string | null; status: "not_connected" | "ready" };
  output: { format: "wav"; stems: string[]; accompaniment: false };
  message: string;
}
export async function getSingingCapabilities(auth: SingingAuth): Promise<SingingCapabilities> {
  return (await authorizedFetch(auth, "/api/v1/singing/capabilities")).json() as Promise<SingingCapabilities>;
}
