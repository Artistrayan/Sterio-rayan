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


test("speech-to-singing is reported separately and never inherits RVC readiness", async () => {
  const token = "speech-capability-token-value-at-least-32-chars";
  const request = new Request("https://worker.example/api/v1/singing/capabilities", {
    headers: { "X-Rayan-Personal-Token": token },
  });
  const response = await handleSingingRequest(request, {
    SINGING_PERSONAL_ACCESS_TOKEN: token,
    SPEECH_TO_SINGING_URL: "https://speech.example",
    SPEECH_TO_SINGING_SERVICE_TOKEN: "speech-provider-secret-at-least-32-chars",
  }, new URL(request.url));
  const payload = await response.json();
  assert.equal(response.status, 200);
  assert.equal(payload.speechToSingingConfigured, true);
  assert.equal(payload.speechToSingingReady, false);
  assert.equal(payload.inferenceReady, false);
});

test("rejects spoken-audio jobs when the dedicated speech-to-singing provider is absent", async () => {
  const token = "speech-provider-token-value-at-least-32-chars";
  const form = new FormData();
  form.set("audio", new Blob(["spoken audio"], { type: "audio/wav" }), "spoken.wav");
  form.set("lyrics", "سلام");
  form.set("consent", "true");
  const request = new Request("https://worker.example/api/v1/speech-to-singing/jobs", {
    method: "POST", headers: { "X-Rayan-Personal-Token": token }, body: form,
  });
  const response = await handleSingingRequest(request, {
    SINGING_PERSONAL_ACCESS_TOKEN: token,
  }, new URL(request.url));
  assert.equal(response.status, 503);
  assert.equal((await response.json()).code, "SPEECH_TO_SINGING_UNAVAILABLE");
});

test("forwards consented spoken Persian audio only to the dedicated provider", async () => {
  const token = "speech-provider-token-value-at-least-32-chars";
  const providerToken = "speech-provider-secret-value-at-least-32-chars";
  const previousFetch = globalThis.fetch;
  let captured;
  globalThis.fetch = async (input, init = {}) => {
    captured = { url: String(input), headers: new Headers(init.headers), body: init.body };
    return new Response(JSON.stringify({ jobId: "speechjob_12345678", status: "queued" }), {
      status: 202, headers: { "Content-Type": "application/json" },
    });
  };
  try {
    const form = new FormData();
    form.set("audio", new Blob(["spoken audio"], { type: "audio/wav" }), "spoken.wav");
    form.set("lyrics", "سلام رایان");
    form.set("consent", "true");
    const request = new Request("https://worker.example/api/v1/speech-to-singing/jobs", {
      method: "POST", headers: { "X-Rayan-Personal-Token": token }, body: form,
    });
    const response = await handleSingingRequest(request, {
      SINGING_PERSONAL_ACCESS_TOKEN: token,
      SPEECH_TO_SINGING_URL: "https://speech.example",
      SPEECH_TO_SINGING_SERVICE_TOKEN: providerToken,
    }, new URL(request.url));
    assert.equal(response.status, 202);
    assert.equal(captured.url, "https://speech.example/v1/speech-to-singing/jobs");
    assert.equal(captured.headers.get("Authorization"), `Bearer ${providerToken}`);
    assert.equal(captured.headers.get("X-Rayan-Owner-Id"), "rayan-personal");
    assert.equal(captured.body.get("lyrics"), "سلام رایان");
    assert.equal(captured.body.get("consent"), "true");
    assert.equal(captured.body.get("language"), "fa");
    assert.equal(captured.body.get("audio").name, "spoken.wav");
  } finally {
    globalThis.fetch = previousFetch;
  }
});

test("requires explicit consent before forwarding spoken audio", async () => {
  const token = "speech-provider-token-value-at-least-32-chars";
  const form = new FormData();
  form.set("audio", new Blob(["spoken audio"], { type: "audio/wav" }), "spoken.wav");
  form.set("lyrics", "سلام");
  const request = new Request("https://worker.example/api/v1/speech-to-singing/jobs", {
    method: "POST", headers: { "X-Rayan-Personal-Token": token }, body: form,
  });
  const response = await handleSingingRequest(request, {
    SINGING_PERSONAL_ACCESS_TOKEN: token,
    SPEECH_TO_SINGING_URL: "https://speech.example",
    SPEECH_TO_SINGING_SERVICE_TOKEN: "speech-provider-secret-value-at-least-32-chars",
  }, new URL(request.url));
  assert.equal(response.status, 400);
});


test("marks spoken Persian synthesis ready only when the dedicated provider verifies its model and language", async () => {
  const token = "speech-ready-token-value-at-least-32-characters";
  const previousFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({
    inferenceReady: true,
    language: { code: "fa", status: "verified" },
    model: { id: "rayan-fa-speech-singer-v1", status: "ready" },
  }), { status: 200, headers: { "Content-Type": "application/json" } });
  try {
    const request = new Request("https://worker.example/api/v1/singing/capabilities", {
      headers: { "X-Rayan-Personal-Token": token },
    });
    const response = await handleSingingRequest(request, {
      SINGING_PERSONAL_ACCESS_TOKEN: token,
      SPEECH_TO_SINGING_URL: "https://speech.example",
      SPEECH_TO_SINGING_SERVICE_TOKEN: "speech-provider-secret-at-least-32-chars",
    }, new URL(request.url));
    const payload = await response.json();
    assert.equal(payload.speechToSingingReady, true);
    assert.equal(payload.speechToSingingModel, "rayan-fa-speech-singer-v1");
    assert.equal(payload.inferenceReady, false);
  } finally {
    globalThis.fetch = previousFetch;
  }
});

test("does not mark spoken Persian synthesis ready from a non-Persian provider report", async () => {
  const token = "speech-ready-token-value-at-least-32-characters";
  const previousFetch = globalThis.fetch;
  globalThis.fetch = async () => new Response(JSON.stringify({
    inferenceReady: true,
    language: { code: "en", status: "verified" },
    model: { id: "english-singer", status: "ready" },
  }), { status: 200, headers: { "Content-Type": "application/json" } });
  try {
    const request = new Request("https://worker.example/api/v1/singing/capabilities", {
      headers: { "X-Rayan-Personal-Token": token },
    });
    const response = await handleSingingRequest(request, {
      SINGING_PERSONAL_ACCESS_TOKEN: token,
      SPEECH_TO_SINGING_URL: "https://speech.example",
      SPEECH_TO_SINGING_SERVICE_TOKEN: "speech-provider-secret-at-least-32-chars",
    }, new URL(request.url));
    assert.equal((await response.json()).speechToSingingReady, false);
  } finally {
    globalThis.fetch = previousFetch;
  }
});
