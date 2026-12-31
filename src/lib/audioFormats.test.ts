import test from "node:test";
import assert from "node:assert/strict";
import { normalizeAudioUpload } from "./audioFormats";

test("infers WAV MIME type from Android files with an empty MIME type", () => {
  const file = new File([new Uint8Array([1, 2, 3])], "take.wav");
  const normalized = normalizeAudioUpload(file, ["audio/wav"]);
  assert.equal(normalized.type, "audio/wav");
  assert.equal(normalized.name, "take.wav");
});

test("normalizes common WAV and MP3 MIME aliases", () => {
  const wav = new File([new Uint8Array([1])], "take.wav", { type: "audio/x-wav" });
  const mp3 = new File([new Uint8Array([1])], "take.mp3", { type: "audio/mp3" });
  assert.equal(normalizeAudioUpload(wav, ["audio/wav"]).type, "audio/wav");
  assert.equal(normalizeAudioUpload(mp3, ["audio/mpeg"]).type, "audio/mpeg");
});

test("does not override a conflicting non-empty MIME type using the filename", () => {
  const file = new File([new Uint8Array([1])], "take.wav", { type: "application/pdf" });
  assert.throws(() => normalizeAudioUpload(file, ["audio/wav"]), /قالب فایل صوتی/);
});

test("rejects empty and unsupported audio files", () => {
  const empty = new File([], "take.wav");
  const unsupported = new File([new Uint8Array([1])], "take.aiff", { type: "audio/aiff" });
  assert.throws(() => normalizeAudioUpload(empty, ["audio/wav"]), /خالی یا نامعتبر/);
  assert.throws(() => normalizeAudioUpload(unsupported, ["audio/wav"]), /قالب فایل صوتی/);
});
