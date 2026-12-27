# Android live updates

Rayan Stereo uses the open-source Capawesome Capacitor Live Update plugin (the Capacitor 7 LTS line) with self-hosted bundles. No Capawesome Cloud subscription is required.

## Release flow

1. Cloudflare Pages runs `npm run build`.
2. `scripts/generate-live-update-manifest.mjs` writes `capawesome-live-update-manifest.json` with SHA-256 checksums and file sizes, plus `live-update/latest.json`.
3. The manifest hash is the immutable bundle ID.
4. The Android app checks `/api/live-update/latest` on startup.
5. The Worker serves the manifest and individual assets through `/api/live-update/download?bundleId=...`. It verifies each asset against the manifest and returns `X-Checksum` and an RSA/SHA-256 `X-Signature`.
6. The plugin downloads only files whose checksums differ from the installed bundle, verifies signatures against the public key embedded in `capacitor.config.json`, and sets the bundle for the next app start.

The active app session is not reloaded during recording or playback. A new bundle is selected on the next launch. A 15-second readiness timeout rolls back a bundle that fails to start, and rolled-back bundle IDs are blocked from being queued again.

## One-time signing bootstrap

Run the GitHub Actions workflow **Bootstrap signed Android OTA** after configuring these repository Actions secrets:

- `CLOUDFLARE_API_TOKEN`: a Cloudflare API token permitted to edit Workers scripts and secrets.
- `CLOUDFLARE_ACCOUNT_ID`: the Cloudflare account ID that owns `rayan-stereo-ai`.

The workflow generates an RSA-2048 key pair on an ephemeral GitHub runner, stores the PKCS#8 private key as the encrypted `LIVE_UPDATE_PRIVATE_KEY` secret on the Worker, and commits only the public verification key into `capacitor.config.json`. The private key is never printed or committed. Run this bootstrap only once; rerunning it rotates the signing key and requires a new native bootstrap APK.

After bootstrap completes, deploy the Worker and build/install the new signed Android bootstrap APK. The production smoke test must verify an actual RSA signature; missing signing configuration is a hard failure, not a successful skip.

## Native compatibility

`minNativeVersionCode` is currently `144`. Raise it when an OTA bundle requires a native capability that was introduced in a later APK. JavaScript, CSS, HTML, and other web assets can ship through OTA. Android permissions, Gradle changes, Capacitor plugins, and native source changes still require a new signed APK.

The Android APK workflow intentionally does not trigger for ordinary `src/**`, `public/**`, or `index.html` edits. It triggers for native configuration, dependency, Android source, and workflow changes.
