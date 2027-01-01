import assert from "node:assert/strict";

const worker = (process.env.RAYAN_STEREO_WORKER_URL || "https://rayan-stereo-ai.rayan-market.workers.dev").replace(/\/$/, "");
const space = (process.env.RAYAN_STS_SPACE_URL || "https://artistrayan-stereo-rayan-persian-sts.hf.space").replace(/\/$/, "");
const personalToken = process.env.SINGING_PERSONAL_ACCESS_TOKEN || "";

async function request(url, init = {}, attempts = 1) {
  let lastError;
  for (let attempt = 0; attempt < attempts; attempt++) {
    try {
      const response = await fetch(url, { ...init, signal: AbortSignal.timeout(25000), redirect: "error" });
      if ((response.status === 502 || response.status === 503 || response.status === 504) && attempt + 1 < attempts) {
        await new Promise(resolve => setTimeout(resolve, 5000));
        continue;
      }
      return response;
    } catch (error) {
      lastError = error;
      if (attempt + 1 < attempts) await new Promise(resolve => setTimeout(resolve, 5000));
    }
  }
  throw lastError || new Error("Request failed");
}

const healthResponse = await request(`${worker}/api/health`, {}, 4);
assert.equal(healthResponse.status, 200, "Worker health endpoint must return HTTP 200");
const health = await healthResponse.json();
assert.equal(health.ok, true, "Worker health payload must report ok=true");

const protectedResponse = await request(`${worker}/api/v1/singing/capabilities`);
assert.equal(protectedResponse.status, 401, "Private singing API must reject requests without a personal token");

const preflight = await request(`${worker}/api/v1/singing/capabilities`, {
  method: "OPTIONS",
  headers: {
    Origin: "capacitor://localhost",
    "Access-Control-Request-Method": "GET",
    "Access-Control-Request-Headers": "x-rayan-personal-token",
  },
});
assert.equal(preflight.status, 204, "Capacitor CORS preflight must return HTTP 204");
assert.equal(preflight.headers.get("access-control-allow-origin"), "capacitor://localhost", "Capacitor origin must be allowed");

const spaceHealthResponse = await request(`${space}/health`, {}, 12);
assert.equal(spaceHealthResponse.status, 200, "Private STS Space health endpoint must be reachable");
const spaceHealth = await spaceHealthResponse.json();
assert.equal(spaceHealth.service, "rayan-persian-sts");
assert.equal(spaceHealth.status, "ok");
assert.equal(spaceHealth.modelReady, false, "Diagnostic-only Space must not claim a deployed model");

const privateProviderResponse = await request(`${space}/v1/speech-to-singing/capabilities`);
assert.equal(privateProviderResponse.status, 401, "STS provider capabilities must reject requests without its service credential");

if (personalToken) {
  const capabilityResponse = await request(`${worker}/api/v1/singing/capabilities`, {
    headers: { "X-Rayan-Personal-Token": personalToken, Accept: "application/json" },
  });
  assert.equal(capabilityResponse.status, 200, "Authenticated singing capabilities request must succeed");
  const capabilities = await capabilityResponse.json();
  assert.equal(capabilities.speechToSingingConfigured, true, "Worker must have the STS provider configured");
  assert.equal(capabilities.speechToSingingReady, false, "Do not report STS ready without a real Persian model");
  console.log("Authenticated capability check: passed; Persian STS remains intentionally not ready.");
} else {
  console.log("Authenticated capability check: skipped (GitHub secret SINGING_PERSONAL_ACCESS_TOKEN is not configured).");
}

console.log("Worker health, private API denial, Capacitor CORS, STS Space health and provider authentication checks passed.");
console.log("No user audio was uploaded; this smoke test does not claim speech-to-singing inference readiness.");
