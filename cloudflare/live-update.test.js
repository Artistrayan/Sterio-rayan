import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
import {handleLiveUpdateRequest} from './live-update.js';

globalThis.crypto = webcrypto;

const assets = new Map();
let privatePem = '';
let publicKey;

test.before(async () => {
  const pair = await crypto.subtle.generateKey({
    name: 'RSASSA-PKCS1-v1_5',
    modulusLength: 2048,
    publicExponent: new Uint8Array([1, 0, 1]),
    hash: 'SHA-256',
  }, true, ['sign', 'verify']);
  const privateBytes = new Uint8Array(await crypto.subtle.exportKey('pkcs8', pair.privateKey));
  const publicBytes = new Uint8Array(await crypto.subtle.exportKey('spki', pair.publicKey));
  const encode = bytes => {
    let binary = '';
    for (const byte of bytes) binary += String.fromCharCode(byte);
    return btoa(binary);
  };
  privatePem = `-----BEGIN PRIVATE KEY-----\n${encode(privateBytes)}\n-----END PRIVATE KEY-----`;
  publicKey = await crypto.subtle.importKey('spki', publicBytes, {
    name: 'RSASSA-PKCS1-v1_5',
    hash: 'SHA-256',
  }, false, ['verify']);

  const appJs = new TextEncoder().encode('window.rayanStereo = true;');
  const checksum = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', appJs)),
    value => value.toString(16).padStart(2, '0')).join('');
  const manifest = new TextEncoder().encode(JSON.stringify([
    {href: 'index.html', checksum, sizeInBytes: appJs.byteLength},
  ]));
  assets.set('/capawesome-live-update-manifest.json', manifest);
  assets.set('/live-update/latest.json', new TextEncoder().encode(JSON.stringify({minNativeVersionCode: 144})));
  assets.set('/index.html', appJs);
});

test.beforeEach(() => {
  globalThis.fetch = async input => {
    const pathname = new URL(String(input)).pathname;
    const bytes = assets.get(pathname);
    return bytes
      ? new Response(bytes, {status: 200, headers: {'Content-Type': pathname.endsWith('.json') ? 'application/json' : 'text/html'}})
      : new Response('not found', {status: 404});
  };
});

test('latest release returns a content-addressed bundle id and native floor', async () => {
  const response = await handleLiveUpdateRequest(
    new Request('https://worker.example/api/live-update/latest'),
    {},
    new URL('https://worker.example/api/live-update/latest'),
  );
  assert.equal(response.status, 200);
  const payload = await response.json();
  assert.match(payload.bundleId, /^[a-f0-9]{64}$/);
  assert.equal(payload.minNativeVersionCode, 144);
  assert.equal(payload.artifactType, 'manifest');
});

test('download endpoint signs manifest files and provides checksum headers', async () => {
  const latest = await handleLiveUpdateRequest(
    new Request('https://worker.example/api/live-update/latest'),
    {},
    new URL('https://worker.example/api/live-update/latest'),
  );
  const {bundleId} = await latest.json();
  const url = new URL('https://worker.example/api/live-update/download');
  url.searchParams.set('bundleId', bundleId);
  url.searchParams.set('href', 'index.html');
  const response = await handleLiveUpdateRequest(
    new Request(url),
    {LIVE_UPDATE_PRIVATE_KEY: privatePem},
    url,
  );
  assert.equal(response.status, 200);
  const bytes = new Uint8Array(await response.arrayBuffer());
  const checksum = response.headers.get('X-Checksum');
  const signature = response.headers.get('X-Signature');
  assert.ok(checksum);
  assert.ok(signature);
  const verified = await crypto.subtle.verify(
    'RSASSA-PKCS1-v1_5',
    publicKey,
    Uint8Array.from(atob(signature), character => character.charCodeAt(0)),
    bytes,
  );
  assert.equal(verified, true);
});

test('download endpoint rejects paths outside the release manifest', async () => {
  const latest = await handleLiveUpdateRequest(
    new Request('https://worker.example/api/live-update/latest'),
    {},
    new URL('https://worker.example/api/live-update/latest'),
  );
  const {bundleId} = await latest.json();
  const url = new URL('https://worker.example/api/live-update/download');
  url.searchParams.set('bundleId', bundleId);
  url.searchParams.set('href', '../secrets.txt');
  const response = await handleLiveUpdateRequest(new Request(url), {LIVE_UPDATE_PRIVATE_KEY: privatePem}, url);
  assert.equal(response.status, 400);
});

test('download endpoint fails closed when the signing key is not configured', async () => {
  const latest = await handleLiveUpdateRequest(
    new Request('https://worker.example/api/live-update/latest'),
    {},
    new URL('https://worker.example/api/live-update/latest'),
  );
  const {bundleId} = await latest.json();
  const url = new URL('https://worker.example/api/live-update/download');
  url.searchParams.set('bundleId', bundleId);
  url.searchParams.set('href', 'index.html');
  const response = await handleLiveUpdateRequest(new Request(url), {}, url);
  assert.equal(response.status, 503);
});
