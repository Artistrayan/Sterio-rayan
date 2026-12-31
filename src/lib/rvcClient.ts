export interface RvcAuth {
  getPersonalToken: () => Promise<string> | string;
}
export interface RvcModel {
  id: string;
  name: string;
  language: string;
}
export interface RvcGpuCheck {
  service: "rayan-rvc-gpu";
  status: "ready" | "unavailable";
  available: boolean;
  cuda: boolean;
  device: number | null;
  deviceName: string | null;
  memoryBytes: number | null;
}
export interface RvcCapabilities {
  service: "rayan-rvc";
  access: "private";
  providerConfigured: boolean;
  inferenceReady: boolean;
  conversion: "singing-to-singing-voice-conversion";
  sourceRequired: "singing-audio";
  output: { format: "wav"; accompaniment: false };
  message: string;
}
const API_BASE_URL =
  import.meta.env.VITE_API_BASE_URL ||
  (import.meta.env.DEV ? "" : "https://rayan-stereo-ai.rayan-market.workers.dev");

async function rvcFetch(auth: RvcAuth, path: string, init: RequestInit = {}): Promise<Response> {
  const token = await auth.getPersonalToken();
  if (!token) throw new Error("ابتدا با حساب گوگل مجاز وارد شو.");
  const headers = new Headers(init.headers);
  headers.set("Authorization", `Bearer ${token}`);
  headers.set("Accept", headers.get("Accept") || "application/json");
  const response = await fetch(`${API_BASE_URL}${path}`, { ...init, headers, credentials: "omit", cache: "no-store" });
  if (!response.ok) {
    let message = "درخواست تبدیل صدای RVC ناموفق بود.";
    try {
      const payload = await response.json() as { error?: string };
      if (payload.error) message = payload.error;
    } catch {}
    throw new Error(message);
  }
  return response;
}
export async function getRvcCapabilities(auth: RvcAuth): Promise<RvcCapabilities> {
  return (await rvcFetch(auth, "/api/v1/rvc/capabilities")).json() as Promise<RvcCapabilities>;
}
export async function getRvcGpuCheck(auth: RvcAuth): Promise<RvcGpuCheck> {
  return (await rvcFetch(auth, "/api/v1/rvc/gpu-check")).json() as Promise<RvcGpuCheck>;
}
export async function getRvcModels(auth: RvcAuth): Promise<RvcModel[]> {
  const payload = await (await rvcFetch(auth, "/api/v1/rvc/models")).json() as { models: RvcModel[] };
  return payload.models;
}
export async function convertRvcVoice(auth: RvcAuth, input: {
  audio: Blob;
  modelId: string;
  pitch: number;
  indexRate: number;
  f0Method: "rmvpe" | "harvest" | "crepe";
}): Promise<Blob> {
  const form = new FormData();
  const ext = input.audio.type.includes("wav") ? "wav" : input.audio.type.includes("mpeg") ? "mp3" : input.audio.type.includes("ogg") ? "ogg" : input.audio.type.includes("flac") ? "flac" : "m4a";
  form.set("audio", input.audio, `rayan-singing-source.${ext}`);
  form.set("modelId", input.modelId);
  form.set("pitch", String(input.pitch));
  form.set("indexRate", String(input.indexRate));
  form.set("f0Method", input.f0Method);
  const response = await rvcFetch(auth, "/api/v1/rvc/convert", { method: "POST", body: form, headers: { Accept: "audio/wav" } });
  const blob = await response.blob();
  if (!blob.size || !["audio/wav", "audio/x-wav", "application/octet-stream"].includes(blob.type)) {
    throw new Error("خروجی موتور RVC فایل WAV معتبر نیست.");
  }
  return blob;
}
export interface RvcTrainingPairResult {
  status: "stored";
  pairId: string;
  dataset: "private";
}

export async function uploadRvcTrainingPair(auth: RvcAuth, input: {
  speech: Blob;
  singing: Blob;
  transcript: Blob;
  manifest: Blob;
}): Promise<RvcTrainingPairResult> {
  for (const [name, blob] of Object.entries(input)) {
    if (!(blob instanceof Blob) || !blob.size) throw new Error(`فایل ${name} خالی است.`);
    if ((name === "speech" || name === "singing") && !["audio/wav", "audio/x-wav"].includes(blob.type)) {
      throw new Error("هر دو برداشت باید پیش از ارسال به WAV تبدیل شوند.");
    }
  }
  if (input.speech.size > 25 * 1024 * 1024 || input.singing.size > 25 * 1024 * 1024 || input.transcript.size > 16 * 1024 || input.manifest.size > 128 * 1024) {
    throw new Error("حجم فایل‌های آموزشی از حد مجاز بیشتر است.");
  }
  const form = new FormData();
  form.set("speech", input.speech, "speech.wav");
  form.set("singing", input.singing, "singing.wav");
  form.set("transcript", input.transcript, "transcript.txt");
  form.set("manifest", input.manifest, "manifest.json");
  const response = await rvcFetch(auth, "/api/v1/rvc/dataset/pair", {
    method: "POST",
    body: form,
    headers: { "X-Rayan-Training-Consent": "true" },
  });
  const result = await response.json() as RvcTrainingPairResult;
  if (result.status !== "stored" || !result.pairId || result.dataset !== "private") {
    throw new Error("پاسخ ذخیره‌سازی خصوصی معتبر نیست.");
  }
  return result;
}
export async function deleteRvcTrainingPair(auth: RvcAuth, pairId: string): Promise<void> {
  if (!/^[a-f0-9]{32}$/.test(pairId)) throw new Error("شناسه جفت صوتی معتبر نیست.");
  const response = await rvcFetch(auth, `/api/v1/rvc/dataset/pair/${pairId}`, { method: "DELETE" });
  const result = await response.json() as { status?: string; pairId?: string };
  if (result.status !== "deleted" || result.pairId !== pairId) {
    throw new Error("تأیید حذف از مخزن خصوصی دریافت نشد.");
  }
}
