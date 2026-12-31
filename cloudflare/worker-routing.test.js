import test from "node:test";
import assert from "node:assert/strict";
import { generateKeyPairSync, sign } from "node:crypto";
import worker from "./worker.js";

const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048 });
const jwk = { ...publicKey.export({ format: "jwk" }), kid: "rayan-test-key", alg: "RS256", use: "sig" };
const jwksUrl = "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com";
function makeFirebaseToken(projectId = "robotic-maker-99v0l") {
  const now = Math.floor(Date.now() / 1000);
  const encode = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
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
async function withFirebaseJwks(run) {
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (input, init) => String(input) === jwksUrl
    ? new Response(JSON.stringify({ keys: [jwk] }), { status: 200, headers: { "Content-Type": "application/json" } })
    : originalFetch(input, init);
  try { return await run(); } finally { globalThis.fetch = originalFetch; }
}

test("production Worker routes RVC capabilities instead of returning the generic 405", async () => {
  const request = new Request("https://worker.example/api/v1/rvc/capabilities", {
    method: "GET",
    headers: {
      "Authorization": `Bearer ${token}`,
      Origin: "https://sterio-rayan.pages.dev",
    },
  });
  const response = await withFirebaseJwks(() => worker.fetch(request, {}));
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("Access-Control-Allow-Origin"), "https://sterio-rayan.pages.dev");
  const payload = await response.json();
  assert.equal(payload.service, "rayan-rvc");
  assert.equal(payload.providerConfigured, false);
});


test("RVC rejects a valid Firebase token issued by a different project", async () => {
  const request = new Request("https://worker.example/api/v1/rvc/capabilities", {
    method: "GET",
    headers: { Authorization: `Bearer ${makeFirebaseToken("untrusted-project")}` },
  });
  const response = await withFirebaseJwks(() => worker.fetch(request, {}));
  assert.equal(response.status, 401);
});

test("production Worker returns a full lyric-aware melody for AI music requests", async () => {
  const originalFetch = globalThis.fetch;
  let upstreamRequest;
  const melodyNotes = Array.from({ length: 64 }, (_, index) => ({
    midi: 62 + (index % 7),
    startBeat: index * 1.5,
    durationBeats: 0.75,
    velocity: 0.7,
  }));
  const generated = {
    name: "ملودی تازه",
    bpm: 104,
    key: "D",
    scale: "minor",
    meter: "4/4",
    chordDegrees: [0, 5, 3, 4],
    kick: Array(16).fill(0),
    snare: Array(16).fill(0),
    hihat: Array(16).fill(0),
    perc: Array(16).fill(0),
    melodyNotes,
    arrangementNotes: "ملودی اختصاصی بر اساس متن.",
    vocalStyleHint: "با مکث‌های طبیعی بخوان.",
  };
  globalThis.fetch = async (_url, init) => {
    upstreamRequest = JSON.parse(init.body);
    return new Response(JSON.stringify({ output_text: JSON.stringify(generated) }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  };
  try {
    const request = new Request("https://worker.example/api/ai/music", {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: "https://sterio-rayan.pages.dev" },
      body: JSON.stringify({
        genre: "پاپ",
        mood: "احساسی",
        lyrics: "باران آرام می‌بارد",
        energy: 70,
        variationSeed: 20261231,
      }),
    });
    const response = await worker.fetch(request, { GEMINI_API_KEY: "test-key" });
    assert.equal(response.status, 200);
    const payload = await response.json();
    assert.equal(payload.melodyNotes.length, 64);
    assert.equal(payload.melodyNotes[0].midi, 62);
    assert.ok(upstreamRequest.input.includes("باران آرام می‌بارد"));
    assert.ok(upstreamRequest.input.includes("20261231"));
    assert.ok(upstreamRequest.response_format.schema.required.includes("melodyNotes"));
  } finally {
    globalThis.fetch = originalFetch;
  }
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
  const response = await worker.fetch(request, {});
  assert.equal(response.status, 404);
});

test("RVC dataset upload accepts a numeric Content-Length below the configured limit", async () => {
  const form = new FormData();
  form.set("unused", "test");
  const request = new Request("https://worker.example/api/v1/rvc/dataset/pair", {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${token}`,
      "X-Rayan-Training-Consent": "true",
      "Content-Length": "1203200",
    },
    body: form,
  });
  const response = await withFirebaseJwks(() => worker.fetch(request, {
    RVC_GPU_URL: "https://dataset.example",
    RVC_GPU_SERVICE_TOKEN: "dataset-service-token",
  }));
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
