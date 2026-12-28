import test from "node:test";
import assert from "node:assert/strict";
import worker from "./worker.js";

const token = "rvc-personal-token-value-at-least-32-characters";

test("production Worker routes RVC capabilities instead of returning the generic 405", async () => {
  const request = new Request("https://worker.example/api/v1/rvc/capabilities", {
    method: "GET",
    headers: {
      "X-Rayan-Personal-Token": token,
      Origin: "https://sterio-rayan.pages.dev",
    },
  });
  const response = await worker.fetch(request, { SINGING_PERSONAL_ACCESS_TOKEN: token });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("Access-Control-Allow-Origin"), "https://sterio-rayan.pages.dev");
  const payload = await response.json();
  assert.equal(payload.service, "rayan-rvc");
  assert.equal(payload.providerConfigured, false);
});

test("production Worker handles browser preflight for RVC routes", async () => {
  const request = new Request("https://worker.example/api/v1/rvc/capabilities", {
    method: "OPTIONS",
    headers: { Origin: "https://sterio-rayan.pages.dev" },
  });
  const response = await worker.fetch(request, {});
  assert.equal(response.status, 204);
  assert.equal(response.headers.get("Access-Control-Allow-Methods"), "GET, POST, DELETE, OPTIONS");
  assert.match(response.headers.get("Access-Control-Allow-Methods"), /DELETE/);
});

test("production Worker returns 404, not 405, for unknown API GET routes", async () => {
  const request = new Request("https://worker.example/api/v1/rvc/unknown", {
    method: "GET",
    headers: { "X-Rayan-Personal-Token": token },
  });
  const response = await worker.fetch(request, { SINGING_PERSONAL_ACCESS_TOKEN: token });
  assert.equal(response.status, 404);
});

test("RVC dataset upload accepts a numeric Content-Length below the configured limit", async () => {
  const form = new FormData();
  form.set("unused", "test");
  const request = new Request("https://worker.example/api/v1/rvc/dataset/pair", {
    method: "POST",
    headers: {
      "X-Rayan-Personal-Token": token,
      "X-Rayan-Training-Consent": "true",
      "Content-Length": "1203200",
    },
    body: form,
  });
  const response = await worker.fetch(request, {
    SINGING_PERSONAL_ACCESS_TOKEN: token,
    RVC_GPU_URL: "https://dataset.example",
    RVC_GPU_SERVICE_TOKEN: "dataset-service-token",
  });
  assert.equal(response.status, 400);
  const payload = await response.json();
  assert.equal(payload.code, undefined);
  assert.match(payload.error, /فایل‌های گفتار، آواز و مشخصات/);
});

test("Android training upload preflight allows the independent consent header", async () => {
  const request = new Request("https://worker.example/api/v1/rvc/dataset/pair", {
    method: "OPTIONS",
    headers: {
      Origin: "https://localhost",
      "Access-Control-Request-Method": "POST",
      "Access-Control-Request-Headers": "content-type,x-rayan-personal-token,x-rayan-training-consent",
    },
  });
  const response = await worker.fetch(request, {});
  assert.equal(response.status, 204);
  assert.equal(response.headers.get("Access-Control-Allow-Origin"), "https://localhost");
  const allowed = response.headers.get("Access-Control-Allow-Headers").toLowerCase();
  assert.match(allowed, /x-rayan-training-consent/);
  assert.match(allowed, /x-rayan-personal-token/);
  assert.match(allowed, /content-type/);
});
