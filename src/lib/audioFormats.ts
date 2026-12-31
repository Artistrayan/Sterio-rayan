const MIME_BY_EXTENSION: Record<string, string> = {
  wav: "audio/wav",
  wave: "audio/wav",
  mp3: "audio/mpeg",
  m4a: "audio/mp4",
  mp4: "audio/mp4",
  webm: "audio/webm",
  ogg: "audio/ogg",
  oga: "audio/ogg",
  flac: "audio/flac",
};

const MIME_ALIASES: Record<string, string> = {
  "audio/x-wav": "audio/wav",
  "audio/wave": "audio/wav",
  "audio/vnd.wave": "audio/wav",
  "audio/mp3": "audio/mpeg",
};

export function normalizeAudioUpload(file: File, allowedMimeTypes: readonly string[]): File {
  if (!(file instanceof File) || file.size <= 0) {
    throw new Error("فایل صوتی خالی یا نامعتبر است.");
  }

  const extension = file.name.split(".").pop()?.toLowerCase() || "";
  const inferredMime = MIME_BY_EXTENSION[extension];
  const suppliedMime = file.type.trim().toLowerCase();
  const detectedMime = suppliedMime || inferredMime || "";
  const mimeType = MIME_ALIASES[detectedMime] || detectedMime;

  if (!mimeType || !allowedMimeTypes.includes(mimeType)) {
    throw new Error("قالب فایل صوتی پشتیبانی نمی‌شود.");
  }

  if (file.type === mimeType) return file;
  return new File([file], file.name, { type: mimeType, lastModified: file.lastModified });
}
