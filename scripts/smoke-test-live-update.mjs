import {createHash, verify as verifySignature} from 'node:crypto';
import {readFile} from 'node:fs/promises';

const base = process.env.LIVE_UPDATE_WORKER_URL;
if (!base) throw new Error('LIVE_UPDATE_WORKER_URL is required.');

const config = JSON.parse(await readFile('capacitor.config.json', 'utf8'));
const publicKey = config.plugins?.LiveUpdate?.publicKey;
if (typeof publicKey !== 'string' || !publicKey.includes('BEGIN PUBLIC KEY')) {
  throw new Error('The OTA verification public key is missing from capacitor.config.json.');
}

let latestResponse;
for (let attempt = 0; attempt < 8; attempt++) {
  latestResponse = await fetch(new URL('/api/live-update/latest', base), {cache: 'no-store'});
  if (latestResponse.ok) break;
  if (attempt < 7) await new Promise(resolve => setTimeout(resolve, 5000));
}
if (!latestResponse?.ok) {
  throw new Error(`Live-update metadata endpoint returned HTTP ${latestResponse?.status ?? 'unknown'}.`);
}

const latest = await latestResponse.json();
if (!/^[a-f0-9]{64}$/.test(latest.bundleId || '') || !Number.isSafeInteger(latest.minNativeVersionCode)) {
  throw new Error('Live-update metadata has an invalid bundle ID or native version floor.');
}

const manifestUrl = new URL('/api/live-update/download', base);
manifestUrl.searchParams.set('bundleId', latest.bundleId);
manifestUrl.searchParams.set('href', 'capawesome-live-update-manifest.json');
const manifestResponse = await fetch(manifestUrl, {cache: 'no-store'});

if (manifestResponse.status === 503) {
  const error = await manifestResponse.json().catch(() => ({}));
  if (error.code === 'LIVE_UPDATE_SIGNING_KEY_MISSING') {
    throw new Error('OTA signing is NOT configured: add LIVE_UPDATE_PRIVATE_KEY as an encrypted secret to the rayan-stereo-ai Worker.');
  }
}
if (!manifestResponse.ok) {
  throw new Error(`Live-update manifest endpoint returned HTTP ${manifestResponse.status}.`);
}

const manifestBytes = Buffer.from(await manifestResponse.arrayBuffer());
const checksum = createHash('sha256').update(manifestBytes).digest('hex');
if (checksum !== latest.bundleId || checksum !== manifestResponse.headers.get('X-Checksum')) {
  throw new Error('Live-update manifest checksum does not match the published bundle ID.');
}
const signature = manifestResponse.headers.get('X-Signature');
if (!signature || !verifySignature('RSA-SHA256', manifestBytes, publicKey, Buffer.from(signature, 'base64'))) {
  throw new Error('Live-update manifest RSA signature verification failed.');
}
const manifest = JSON.parse(manifestBytes.toString('utf8'));
if (!Array.isArray(manifest) || !manifest.some(item => item.href === 'index.html')) {
  throw new Error('Live-update manifest is missing index.html.');
}
console.log(`Live-update release verified: ${latest.bundleId} (${manifest.length} files, min native version ${latest.minNativeVersionCode}).`);
