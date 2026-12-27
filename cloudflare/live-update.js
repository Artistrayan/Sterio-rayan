const ASSET_BASE_URL = "https://sterio-rayan.pages.dev";
const MANIFEST_PATH = "capawesome-live-update-manifest.json";
const LATEST_PATH = "live-update/latest.json";
const ALLOWED_ORIGINS = new Set([
  "https://sterio-rayan.pages.dev",
  "capacitor://localhost",
  "https://localhost",
  "http://localhost",
]);

function corsHeaders(origin) {
  const headers = {
    "Vary": "Origin",
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Expose-Headers": "X-Checksum, X-Signature",
  };
  if (origin && ALLOWED_ORIGINS.has(origin)) headers["Access-Control-Allow-Origin"] = origin;
  return headers;
}

function json(request, data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      ...corsHeaders(request.headers.get("Origin")),
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

function toHex(bytes) {
  return Array.from(new Uint8Array(bytes), value => value.toString(16).padStart(2, "0")).join("");
}

function fromBase64(value) {
  const binary = atob(value);
  return Uint8Array.from(binary, character => character.charCodeAt(0));
}

function toBase64(bytes) {
  let binary = "";
  for (const byte of new Uint8Array(bytes)) binary += String.fromCharCode(byte);
  return btoa(binary);
}

async function fetchAsset(path) {
  const response = await fetch(new URL(path, ASSET_BASE_URL + "/"), {
    method: "GET",
    headers: { "Accept": "*/*", "Cache-Control": "no-cache" },
    redirect: "error",
  });
  if (!response.ok) throw new Error("LIVE_UPDATE_ASSET_UNAVAILABLE");
  return {
    bytes: new Uint8Array(await response.arrayBuffer()),
    contentType: response.headers.get("Content-Type") || "application/octet-stream",
  };
}

async function loadRelease() {
  const [manifestAsset, latestAsset] = await Promise.all([
    fetchAsset(MANIFEST_PATH),
    fetchAsset(LATEST_PATH),
  ]);
  let manifest;
  let latest;
  try {
    manifest = JSON.parse(new TextDecoder().decode(manifestAsset.bytes));
    latest = JSON.parse(new TextDecoder().decode(latestAsset.bytes));
  } catch {
    throw new Error("LIVE_UPDATE_RELEASE_INVALID");
  }
  if (!Array.isArray(manifest) || manifest.length === 0 || manifest.length > 10000) {
    throw new Error("LIVE_UPDATE_MANIFEST_INVALID");
  }
  const seen = new Set();
  for (const item of manifest) {
    if (!item || typeof item.href !== "string" ||
        typeof item.checksum !== "string" || !/^[a-f0-9]{64}$/.test(item.checksum) ||
        !Number.isSafeInteger(item.sizeInBytes) || item.sizeInBytes < 0 ||
        item.href.startsWith("/") || item.href.includes("\\") ||
        item.href.split("/").some(part => part === "." || part === "..") ||
        seen.has(item.href)) {
      throw new Error("LIVE_UPDATE_MANIFEST_INVALID");
    }
    seen.add(item.href);
  }
  const digest = await crypto.subtle.digest("SHA-256", manifestAsset.bytes);
  const bundleId = toHex(digest);
  const minNativeVersionCode = Number(latest.minNativeVersionCode);
  if (!Number.isSafeInteger(minNativeVersionCode) || minNativeVersionCode < 1) {
    throw new Error("LIVE_UPDATE_RELEASE_INVALID");
  }
  return { manifestAsset, manifest, bundleId, minNativeVersionCode };
}

async function signFile(env, bytes) {
  const pem = env.LIVE_UPDATE_PRIVATE_KEY;
  if (typeof pem !== "string" || !pem.includes("BEGIN PRIVATE KEY")) {
    throw new Error("LIVE_UPDATE_SIGNING_KEY_MISSING");
  }
  const encoded = pem.replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s+/g, "");
  const key = await crypto.subtle.importKey(
    "pkcs8",
    fromBase64(encoded),
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const [checksum, signature] = await Promise.all([
    crypto.subtle.digest("SHA-256", bytes),
    crypto.subtle.sign("RSASSA-PKCS1-v1_5", key, bytes),
  ]);
  return { checksum: toHex(checksum), signature: toBase64(signature) };
}

export async function handleLiveUpdateRequest(request, env, url) {
  if (!url.pathname.startsWith("/api/live-update/")) return null;
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: corsHeaders(request.headers.get("Origin")) });
  }
  if (request.method !== "GET") return json(request, { error: "Method not allowed." }, 405);

  if (url.pathname === "/api/live-update/latest") {
    try {
      const release = await loadRelease();
      return json(request, {
        bundleId: release.bundleId,
        minNativeVersionCode: release.minNativeVersionCode,
        artifactType: "manifest",
      });
    } catch (error) {
      const code = error instanceof Error ? error.message : "LIVE_UPDATE_UNAVAILABLE";
      return json(request, { error: "نسخهٔ به‌روزرسانی فعلاً در دسترس نیست.", code }, 503);
    }
  }

  if (url.pathname === "/api/live-update/download") {
    const bundleId = url.searchParams.get("bundleId") || "";
    const href = url.searchParams.get("href") || "";
    if (!/^[a-f0-9]{64}$/.test(bundleId) || !href || href.length > 512 ||
        href.startsWith("/") || href.includes("\\") ||
        href.split("/").some(part => part === "." || part === "..")) {
      return json(request, { error: "درخواست فایل به‌روزرسانی معتبر نیست." }, 400);
    }

    try {
      const release = await loadRelease();
      if (bundleId !== release.bundleId) {
        return json(request, { error: "این نسخه دیگر آخرین بستهٔ منتشرشده نیست." }, 409);
      }

      let asset;
      if (href === MANIFEST_PATH) {
        asset = release.manifestAsset;
      } else {
        const item = release.manifest.find(entry => entry.href === href);
        if (!item) return json(request, { error: "فایل در فهرست بستهٔ معتبر وجود ندارد." }, 404);
        asset = await fetchAsset(href);
        const actualChecksum = toHex(await crypto.subtle.digest("SHA-256", asset.bytes));
        if (actualChecksum !== item.checksum || asset.bytes.byteLength !== item.sizeInBytes) {
          return json(request, { error: "یکپارچگی فایل منتشرشده تأیید نشد." }, 502);
        }
      }

      const signed = await signFile(env, asset.bytes);
      return new Response(asset.bytes, {
        status: 200,
        headers: {
          ...corsHeaders(request.headers.get("Origin")),
          "Content-Type": asset.contentType,
          "Content-Length": String(asset.bytes.byteLength),
          "Cache-Control": "no-store",
          "X-Checksum": signed.checksum,
          "X-Signature": signed.signature,
          "X-Content-Type-Options": "nosniff",
        },
      });
    } catch (error) {
      const code = error instanceof Error ? error.message : "LIVE_UPDATE_DOWNLOAD_FAILED";
      const status = code === "LIVE_UPDATE_SIGNING_KEY_MISSING" ? 503 : 502;
      return json(request, {
        error: status === 503
          ? "کلید امضای به‌روزرسانی هنوز در Cloudflare Worker ثبت نشده است."
          : "دریافت یا امضای بستهٔ به‌روزرسانی ناموفق بود.",
        code,
      }, status);
    }
  }

  return json(request, { error: "Live update route not found." }, 404);
}
