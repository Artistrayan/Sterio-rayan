import test from "node:test";
import assert from "node:assert/strict";
import { handleRvcRequest } from "./rvc-control-plane.js";

const token = "rvc-personal-token-value-at-least-32-characters";

function request(path, init = {}) {
  const headers = new Headers(init.headers);
  headers.set("X-Rayan-Personal-Token", token);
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

test("RVC routes require the private personal access token", async () => {
  const req = new Request("https://worker.example/api/v1/rvc/models");
  const res = await handleRvcRequest(req, {}, new URL(req.url));
  assert.equal(res.status, 503);
  assert.equal((await res.json()).code, "PERSONAL_ACCESS_NOT_CONFIGURED");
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
    SINGING_PERSONAL_ACCESS_TOKEN: token,
    RVC_GPU_URL: "https://rvc.example",
    RVC_GPU_SERVICE_TOKEN: "server-side-rvc-provider-token-value",
  }, new URL(req.url));
  assert.equal(res.status, 400);
  assert.match((await res.json()).error, /مدل RVC معتبر/);
});
