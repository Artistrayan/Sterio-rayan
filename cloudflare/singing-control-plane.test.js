import test from "node:test";
import assert from "node:assert/strict";
import { isValidAudioContentLength, handleSingingRequest } from "./singing-control-plane.js";

const limit = 80 * 1024 * 1024;

test("accepts a positive decimal byte count within the limit", () => {
  assert.equal(isValidAudioContentLength("1", limit), true);
  assert.equal(isValidAudioContentLength(String(limit), limit), true);
});

test("rejects empty, zero, malformed and non-decimal lengths", () => {
  for (const value of ["", "0", "-1", "1.5", "1e3", "12x", " 12", "12 "]) {
    assert.equal(isValidAudioContentLength(value, limit), false, value);
  }
  assert.equal(isValidAudioContentLength(null, limit), false);
});

test("rejects values above the configured limit and unsafe integers", () => {
  assert.equal(isValidAudioContentLength(String(limit + 1), limit), false);
  assert.equal(isValidAudioContentLength("9007199254740992", limit), false);
});


test("rejects singing requests without the personal access token", async () => {
  const request = new Request("https://worker.example/api/v1/voice/enrollments/test-id");
  const response = await handleSingingRequest(request, {}, new URL(request.url));
  assert.equal(response.status, 503);
  assert.equal((await response.json()).code, "PERSONAL_ACCESS_NOT_CONFIGURED");
});

test("rejects an incorrect personal access token", async () => {
  const request = new Request("https://worker.example/api/v1/voice/enrollments/test-id", {
    headers: { "X-Rayan-Personal-Token": "incorrect-token-value-which-is-long-enough-123456" },
  });
  const response = await handleSingingRequest(request, {
    SINGING_PERSONAL_ACCESS_TOKEN: "correct-token-value-which-is-long-enough-123456789",
  }, new URL(request.url));
  assert.equal(response.status, 401);
  assert.equal((await response.json()).code, "PERSONAL_ACCESS_DENIED");
});

test("accepts the configured personal token and then checks provider configuration", async () => {
  const token = "correct-token-value-which-is-long-enough-123456789";
  const request = new Request("https://worker.example/api/v1/voice/enrollments/test-id", {
    headers: { "X-Rayan-Personal-Token": token },
  });
  const response = await handleSingingRequest(request, {
    SINGING_PERSONAL_ACCESS_TOKEN: token,
  }, new URL(request.url));
  assert.equal(response.status, 503);
  assert.equal((await response.json()).code, "SINGING_ENGINE_UNAVAILABLE");
});


test("reports honest capability status without requiring a configured GPU provider", async () => {
  const token = "capability-test-token-value-at-least-32-characters";
  const request = new Request("https://worker.example/api/v1/singing/capabilities", {
    headers: { "X-Rayan-Personal-Token": token },
  });
  const response = await handleSingingRequest(request, {
    SINGING_PERSONAL_ACCESS_TOKEN: token,
  }, new URL(request.url));
  assert.equal(response.status, 200);
  const payload = await response.json();
  assert.equal(payload.providerConfigured, false);
  assert.equal(payload.phonemizerConfigured, false);
  assert.equal(payload.inferenceReady, false);
  assert.equal(payload.language.status, "not_verified");
  assert.equal(payload.output.accompaniment, false);
});


test("proxies Persian phonemization with server-side credentials only", async () => {
  const token = "phonemize-personal-token-value-at-least-32-chars";
  const previousFetch = globalThis.fetch;
  let captured;
  globalThis.fetch = async (input, init = {}) => {
    captured = { url: String(input), headers: new Headers(init.headers), body: init.body };
    return new Response(JSON.stringify({ language: "fa", status: "draft_requires_review", tokens: [] }), {
      status: 200, headers: { "Content-Type": "application/json" },
    });
  };
  try {
    const request = new Request("https://worker.example/api/v1/singing/phonemize", {
      method: "POST",
      headers: { "X-Rayan-Personal-Token": token, "Content-Type": "application/json" },
      body: JSON.stringify({ language: "fa", text: "سلام رایان" }),
    });
    const response = await handleSingingRequest(request, {
      SINGING_PERSONAL_ACCESS_TOKEN: token,
      PERSIAN_PHONEMIZER_URL: "https://phonemizer.example",
      PERSIAN_PHONEMIZER_SERVICE_TOKEN: "server-side-provider-token-value-at-least-32",
    }, new URL(request.url));
    assert.equal(response.status, 200, await response.clone().text());
    assert.equal(captured.url, "https://phonemizer.example/v1/phonemize");
    assert.equal(captured.headers.get("Authorization"), "Bearer server-side-provider-token-value-at-least-32");
    assert.equal(captured.headers.get("X-Rayan-Owner-Id"), "rayan-personal");
    assert.deepEqual(JSON.parse(captured.body), { language: "fa", text: "سلام رایان" });
    assert.equal((await response.json()).status, "draft_requires_review");
  } finally {
    globalThis.fetch = previousFetch;
  }
});

test("rejects unsupported language before calling the phonemizer provider", async () => {
  const token = "phonemize-personal-token-value-at-least-32-chars";
  const request = new Request("https://worker.example/api/v1/singing/phonemize", {
    method: "POST",
    headers: { "X-Rayan-Personal-Token": token, "Content-Type": "application/json" },
    body: JSON.stringify({ language: "en", text: "hello" }),
  });
  const response = await handleSingingRequest(request, {
    SINGING_PERSONAL_ACCESS_TOKEN: token,
    PERSIAN_PHONEMIZER_URL: "https://phonemizer.example",
    PERSIAN_PHONEMIZER_SERVICE_TOKEN: "server-side-provider-token-value-at-least-32",
  }, new URL(request.url));
  assert.equal(response.status, 400);
});
