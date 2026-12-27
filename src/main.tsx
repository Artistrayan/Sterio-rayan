import {Capacitor} from '@capacitor/core';
import {LiveUpdate} from '@capawesome/capacitor-live-update';
import {createRoot} from 'react-dom/client';
import {registerSW} from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

const LIVE_UPDATE_API = 'https://rayan-stereo-ai.rayan-market.workers.dev';
const MINIMUM_NATIVE_VERSION_CODE = 144;

async function removeLegacyServiceWorker(): Promise<void> {
  if (!('serviceWorker' in navigator)) return;
  const registrations = await navigator.serviceWorker.getRegistrations();
  await Promise.all(registrations.map(registration => registration.unregister()));
}

async function initializeAndroidLiveUpdates(): Promise<void> {
  try {
    // Must run before any bundle-changing operation so rollback protection is active.
    await LiveUpdate.ready();
  } catch (error) {
    console.warn('[Rayan Stereo] Live Update readiness check failed; keeping the installed bundle.', error);
    return;
  }

  try {
    await removeLegacyServiceWorker();
  } catch (error) {
    console.warn('[Rayan Stereo] Could not unregister the legacy PWA worker; continuing safely.', error);
  }

  try {
    const response = await fetch(`${LIVE_UPDATE_API}/api/live-update/latest`, {
      method: 'GET',
      headers: {Accept: 'application/json'},
      cache: 'no-store',
    });
    if (!response.ok) return;

    const latest = await response.json() as {
      bundleId?: string;
      minNativeVersionCode?: number;
    };
    if (typeof latest.bundleId !== 'string' || !/^[a-f0-9]{64}$/.test(latest.bundleId)) return;

    const nativeVersion = await LiveUpdate.getVersionCode();
    const installedVersionCode = Number.parseInt(nativeVersion.versionCode, 10);
    const requiredVersionCode = Number(latest.minNativeVersionCode || MINIMUM_NATIVE_VERSION_CODE);
    if (!Number.isSafeInteger(installedVersionCode) || installedVersionCode < requiredVersionCode) return;

    const [current, next, downloaded, blocked] = await Promise.all([
      LiveUpdate.getCurrentBundle(),
      LiveUpdate.getNextBundle(),
      LiveUpdate.getDownloadedBundles(),
      LiveUpdate.getBlockedBundles(),
    ]);

    const bundleId = latest.bundleId;
    if (bundleId === current.bundleId || bundleId === next.bundleId) return;
    // Never re-queue a bundle that previously failed the native readiness check and was rolled back.
    if ((blocked.bundleIds || []).includes(bundleId)) return;

    if ((downloaded.bundleIds || []).includes(bundleId)) {
      await LiveUpdate.setNextBundle({bundleId});
      return;
    }

    await LiveUpdate.downloadBundle({
      artifactType: 'manifest',
      bundleId,
      url: `${LIVE_UPDATE_API}/api/live-update/download?bundleId=${encodeURIComponent(bundleId)}`,
    });
    // The active recording/audio session is never interrupted; the bundle is applied on next app start.
    await LiveUpdate.setNextBundle({bundleId});
  } catch (error) {
    // OTA is best-effort. A network or update failure must never block the studio.
    console.warn('[Rayan Stereo] Background update check failed; current version remains active.', error);
  }
}

if (Capacitor.getPlatform() === 'android') {
  void initializeAndroidLiveUpdates();
} else if (!Capacitor.isNativePlatform()) {
  // Service-worker updates remain for browsers/PWA only, not the native Android WebView.
  registerSW({immediate: true});
}

createRoot(document.getElementById('root')!).render(<App />);
