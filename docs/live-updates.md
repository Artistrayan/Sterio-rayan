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

## Required Cloudflare Worker secret

The Worker service `rayan-stereo-ai` must have this secret:

- Name: `LIVE_UPDATE_PRIVATE_KEY`
- Type: Secret (not a plain-text variable)
- Value: the complete PKCS#8 PEM private key supplied separately to the account owner.

Never commit the private key to GitHub, Pages, or this repository. The corresponding public key is embedded in `capacitor.config.json`; replacing the signing key requires a new native bootstrap APK.

## Native compatibility

`minNativeVersionCode` is currently `144`. Raise it when an OTA bundle requires a native capability that was introduced in a later APK. JavaScript, CSS, HTML, and other web assets can ship through OTA. Android permissions, Gradle changes, Capacitor plugins, and native source changes still require a new signed APK.

The Android APK workflow intentionally does not trigger for ordinary `src/**`, `public/**`, or `index.html` edits. It triggers for native configuration, dependency, Android source, and workflow changes.
