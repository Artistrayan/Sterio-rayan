import test from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync, sign } from "node:crypto";
import { handleRvcRequest } from "./rvc-control-plane.js";

const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const jwk = { ...publicKey.export({ format: "jwk" }), kid: "rayan-rvc-test-key", alg: "RS256", use: "sig" };
const jwksUrl = "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com";
const projectId = "robotic-maker-99v0l";

function makeFirebaseToken() {
  const now = Math.floor(Date.now() / 1000);
  const encode = value => Buffer.from(JSON.stringify(value)).toString("base64url");
  const header = encode({ alg: "RS256", typ: "JWT", kid: jwk.kid });
  const claims = encode({
    aud: projectId,
    iss: `https://securetoken.google.com/${projectId}`,
    sub: "stereo-rayan-test-owner",
    email: "tattoo.rayan2015@gmail.com",
    email_verified: true,
    iat: now,
    auth_time: now,
    exp: now + 3600,
  });
  const input = `${header}.${claims}`;
  return `${input}.${sign("RSA-SHA256", Buffer.from(input), privateKey).toString("base64url")}`;
}

const token = makeFirebaseToken();
const originalFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => String(input) === jwksUrl
  ? Response.json({ keys: [jwk] })
  : originalFetch(input, init);

function request(path, init = {}) {
  const headers = new Headers(init.headers);
  headers.set("Authorization", `Bearer ${token}`);
  return new Request(`https://worker.example${path}`, { ...init, headers });
}

test("RVC capabilities report unavailable honestly when no GPU provider is configured", async () => {
  const req = request("/api/v1/rvc/capabilities");
  const res = await handleRvcRequest(req, { SINGING_PERSONAL_ACCESS_TOKEN: token }, new URL(req.url));
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.providerConfigured, false);
  assert.equal(body.inferenceReady, false);
  assert.equal(body.conversion, "singing-to-singing-voice-conversion");
});

test("RVC routes require a verified Google identity token", async () => {
  const req = new Request("https://worker.example/api/v1/rvc/models");
  const res = await handleRvcRequest(req, {}, new URL(req.url));
  assert.equal(res.status, 401);
  assert.equal((await res.json()).code, "RVC_GOOGLE_AUTH_REQUIRED");
});

test("RVC model listing does not call an unconfigured provider", async () => {
  const req = request("/api/v1/rvc/models");
  const res = await handleRvcRequest(req, { SINGING_PERSONAL_ACCESS_TOKEN: token }, new URL(req.url));
  assert.equal(res.status, 503);
  assert.equal((await res.json()).code, "RVC_ENGINE_UNAVAILABLE");
});

test("RVC conversion validates model, pitch and source audio before provider access", async () => {
  const form = new FormData();
  form.set("audio", new File([new Uint8Array([1, 2, 3])], "take.wav", { type: "audio/wav" }));
  form.set("modelId", "../unsafe");
  form.set("pitch", "99");
  const req = request("/api/v1/rvc/convert", { method: "POST", body: form });
  const res = await handleRvcRequest(req, {
    RVC_GPU_URL: "https://rvc.example",
    RVC_GPU_SERVICE_TOKEN: "server-side-rvc-provider-token-value",
  }, new URL(req.url));
  assert.equal(res.status, 400);
  assert.match((await res.json()).error, /مدل RVC معتبر/);
});


test("RVC GPU check proxies the private bearer token and validates the provider response", async () => {
  const originalFetch = globalThis.fetch;
  let receivedAuthorization = "";
  globalThis.fetch = async (input, init = {}) => {
    receivedAuthorization = new Headers(init.headers).get("Authorization") || "";
    assert.equal(String(input), "https://rvc.example/v1/rvc/gpu-check");
    return Response.json({
      service: "rayan-rvc-gpu",
      status: "ready",
      available: true,
      cuda: true,
      device: 0,
      deviceName: "Test GPU",
      memoryBytes: 8 * 1024 ** 3,
    });
  };
  try {
    const req = request("/api/v1/rvc/gpu-check");
    const res = await handleRvcRequest(req, {
      RVC_GPU_URL: "https://rvc.example",
      RVC_GPU_SERVICE_TOKEN: "private-provider-token-that-is-not-client-visible",
    }, new URL(req.url));
    assert.equal(res.status, 200);
    assert.equal(receivedAuthorization, "Bearer private-provider-token-that-is-not-client-visible");
    const body = await res.json();
    assert.equal(body.available, true);
    assert.equal(body.cuda, true);
    assert.equal(body.deviceName, "Test GPU");
    assert.equal(JSON.stringify(body).includes("private-provider-token"), false);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("RVC model catalog exposes only valid ready voice-conversion models", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => Response.json({
    models: [
      { id: "rayan_voice", name: "Rayan Voice", language: "fa", status: "ready", task: "voice_conversion" },
      { id: "../invalid", name: "Invalid", status: "ready", task: "voice_conversion" },
      { id: "not_ready", name: "Not Ready", status: "training", task: "voice_conversion" },
      { id: "tts_model", name: "TTS", status: "ready", task: "text_to_speech" },
    ],
  });
  try {
    const req = request("/api/v1/rvc/models");
    const res = await handleRvcRequest(req, {
      RVC_GPU_URL: "https://rvc.example",
      RVC_GPU_SERVICE_TOKEN: "private-provider-token-that-is-not-client-visible",
    }, new URL(req.url));
    assert.equal(res.status, 200);
    assert.deepEqual((await res.json()).models.map(model => model.id), ["rayan_voice"]);
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("RVC dataset intake refuses upload without a separate affirmative consent header", async () => {
  const form = new FormData();
  form.set("speech", new File([new Uint8Array([1])], "speech.wav", { type: "audio/wav" }));
  form.set("singing", new File([new Uint8Array([1])], "singing.wav", { type: "audio/wav" }));
  form.set("manifest", new File(["{}"], "manifest.json", { type: "application/json" }));
  const req = request("/api/v1/rvc/dataset/pair", { method: "POST", body: form });
  const res = await handleRvcRequest(req, { SINGING_PERSONAL_ACCESS_TOKEN: token }, new URL(req.url));
  assert.equal(res.status, 403);
  assert.equal((await res.json()).code, "TRAINING_CONSENT_REQUIRED");
});

test("RVC dataset intake proxies only explicitly consented WAV pairs to the private provider", async () => {
  const originalFetch = globalThis.fetch;
  let seenAuthorization = "";
  let seenFiles = [];
  globalThis.fetch = async (input, init = {}) => {
    assert.equal(String(input), "https://rvc.example/v1/rvc/dataset/pair");
    seenAuthorization = new Headers(init.headers).get("Authorization") || "";
    const form = init.body;
    seenFiles = ["speech", "singing", "transcript", "manifest"].map(key => form.get(key)?.name);
    return Response.json({ status: "stored", pairId: "pair-123", dataset: "private" }, { status: 201 });
  };
  try {
    const form = new FormData();
    form.set("speech", new File([new Uint8Array([1, 2])], "speech.wav", { type: "audio/wav" }));
    form.set("singing", new File([new Uint8Array([3, 4])], "singing.wav", { type: "audio/wav" }));
    form.set("transcript", new File(["سلام"], "transcript.txt", { type: "text/plain" }));
    form.set("manifest", new File(['{"schema_version":"1.1.0","text_original":"سلام"}'], "manifest.json", { type: "application/json" }));
    const req = request("/api/v1/rvc/dataset/pair", {
      method: "POST", body: form, headers: { "X-Rayan-Training-Consent": "true" },
    });
    const res = await handleRvcRequest(req, {
      RVC_GPU_URL: "https://rvc.example",
      RVC_GPU_SERVICE_TOKEN: "private-provider-token-value",
    }, new URL(req.url));
    assert.equal(res.status, 201);
    assert.equal(seenAuthorization, "Bearer private-provider-token-value");
    assert.deepEqual(seenFiles, ["speech.wav", "singing.wav", "transcript.txt", "manifest.json"]);
    assert.deepEqual(await res.json(), { status: "stored", pairId: "pair-123", dataset: "private" });
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("RVC dataset upload reconstructs transcript for older clients from the original manifest", async () => {
  const originalFetch = globalThis.fetch;
  let receivedTranscript = "";
  globalThis.fetch = async (_input, init = {}) => {
    receivedTranscript = await init.body.get("transcript").text();
    return Response.json({ status: "stored", pairId: "pair-legacy", dataset: "private" }, { status: 201 });
  };
  try {
    const form = new FormData();
    form.set("speech", new File([new Uint8Array([1, 2])], "speech.wav", { type: "audio/wav" }));
    form.set("singing", new File([new Uint8Array([3, 4])], "singing.wav", { type: "audio/wav" }));
    form.set("manifest", new File([JSON.stringify({ schema_version: "1.1.0", text_original: "سلام دنیا" })], "manifest.json", { type: "application/json" }));
    const req = request("/api/v1/rvc/dataset/pair", {
      method: "POST", body: form, headers: { "X-Rayan-Training-Consent": "true" },
    });
    const res = await handleRvcRequest(req, {
      RVC_GPU_URL: "https://rvc.example",
      RVC_GPU_SERVICE_TOKEN: "private-provider-token-value",
    }, new URL(req.url));
    assert.equal(res.status, 201);
    assert.equal(receivedTranscript.trim(), "سلام دنیا");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("RVC dataset deletion validates pair identifiers before provider access", async () => {
  const req = request("/api/v1/rvc/dataset/pair/not-a-valid-id", { method: "DELETE" });
  const res = await handleRvcRequest(req, { SINGING_PERSONAL_ACCESS_TOKEN: token }, new URL(req.url));
  assert.equal(res.status, 404);
});

test("RVC dataset deletion proxies only a valid pair id to the private provider", async () => {
  const originalFetch = globalThis.fetch;
  let requestedUrl = "";
  let authorization = "";
  globalThis.fetch = async (input, init = {}) => {
    requestedUrl = String(input);
    authorization = new Headers(init.headers).get("Authorization") || "";
    assert.equal(init.method, "DELETE");
    return Response.json({ status: "deleted", pairId: "a".repeat(32) });
  };
  try {
    const pairId = "a".repeat(32);
    const req = request(`/api/v1/rvc/dataset/pair/${pairId}`, { method: "DELETE" });
    const res = await handleRvcRequest(req, {
      RVC_GPU_URL: "https://rvc.example",
      RVC_GPU_SERVICE_TOKEN: "private-provider-token-value",
    }, new URL(req.url));
    assert.equal(res.status, 200);
    assert.equal(requestedUrl, `https://rvc.example/v1/rvc/dataset/pair/${pairId}`);
    assert.equal(authorization, "Bearer private-provider-token-value");
    assert.deepEqual(await res.json(), { status: "deleted", pairId });
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("RVC dataset upload returns a structured gateway error when the private provider cannot be reached", async () => {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => { throw new TypeError("network unreachable"); };
  try {
    const form = new FormData();
    form.set("speech", new File([new Uint8Array([1, 2])], "speech.wav", { type: "audio/wav" }));
    form.set("singing", new File([new Uint8Array([3, 4])], "singing.wav", { type: "audio/wav" }));
    form.set("transcript", new File(["سلام"], "transcript.txt", { type: "text/plain" }));
    form.set("manifest", new File(['{"schema_version":"1.1.0","text_original":"سلام"}'], "manifest.json", { type: "application/json" }));
    const req = request("/api/v1/rvc/dataset/pair", {
      method: "POST", body: form, headers: { "X-Rayan-Training-Consent": "true" },
    });
    const res = await handleRvcRequest(req, {
      RVC_GPU_URL: "https://rvc.example",
      RVC_GPU_SERVICE_TOKEN: "private-provider-token-value",
    }, new URL(req.url));
    assert.equal(res.status, 502);
    assert.deepEqual(await res.json(), {
      error: "اتصال Worker به مخزن خصوصی برقرار نشد. فایل‌های محلی حفظ شده‌اند؛ وضعیت سرویس مخزن باید بررسی شود.",
      code: "RVC_DATASET_UPSTREAM_UNREACHABLE",
    });
  } finally {
    globalThis.fetch = originalFetch;
  }
});
