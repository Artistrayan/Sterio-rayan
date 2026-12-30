import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import fs from 'fs';
import path from 'path';
import {defineConfig} from 'vite';
import {VitePWA} from 'vite-plugin-pwa';

export default defineConfig(() => {
  const canonicalProductionHost = 'sterio-rayan.pages.dev';
  const deploymentUrl = process.env.CF_PAGES_URL;
  const isCloudflarePreview = process.env.CF_PAGES === '1'
    && Boolean(deploymentUrl)
    && new URL(deploymentUrl as string).hostname !== canonicalProductionHost;

  return {
    plugins: [
      react(),
      tailwindcss(),
      VitePWA({
        registerType: 'autoUpdate',
        disable: isCloudflarePreview,
        includeAssets: ['icon.svg', 'apple-touch-icon.png', 'pwa-192x192.png', 'pwa-512x512.png', 'pwa-maskable-512x512.png'],
        // Preview deployments use a different origin and must not create a second installable app.
        // Keep the PWA manifest only on the canonical production hostname.
        manifest: isCloudflarePreview ? false : {
          id: '/',
          name: 'رایان استریو — استودیوی هوشمند خوانندگی',
          short_name: 'رایان استریو',
          description: 'استودیوی خوانندگی هوش مصنوعی برای اندروید و وب: ضبط با پیش‌نمایش زنده افکت‌ها، هم‌خوان زن و مرد، تولید شعر و ریتم، میکس و مسترینگ.',
          lang: 'fa',
          dir: 'rtl',
          theme_color: '#0E0F12',
          background_color: '#0E0F12',
          display: 'standalone',
          orientation: 'any',
          start_url: '/',
          scope: '/',
          categories: ['music', 'entertainment', 'utilities'],
          icons: [
            {
              src: '/pwa-192x192.png',
              sizes: '192x192',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'any',
            },
            {
              src: '/pwa-maskable-512x512.png',
              sizes: '512x512',
              type: 'image/png',
              purpose: 'maskable',
            },
          ],
          shortcuts: [
            {
              name: 'شروع ضبط',
              short_name: 'ضبط',
              url: '/?tab=record',
              icons: [{src: '/pwa-192x192.png', sizes: '192x192'}],
            },
            {
              name: 'شعر هوشمند',
              short_name: 'شعر',
              url: '/?tab=lyrics',
              icons: [{src: '/pwa-192x192.png', sizes: '192x192'}],
            },
            {
              name: 'میکس و مستر',
              short_name: 'میکس',
              url: '/?tab=master',
              icons: [{src: '/pwa-192x192.png', sizes: '192x192'}],
            },
          ],
        },
        workbox: {
          globPatterns: ['**/*.{js,css,html,ico,png,svg,jpg,woff,woff2}'],
          navigateFallback: '/index.html',
          navigateFallbackDenylist: [/^\/api\//],
          runtimeCaching: [
            {
              // Instrument samples are fetched lazily by smplr and retained for offline replay.
              urlPattern: /^https:\/\/smpldsnds\.github\.io\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'rayan-instrument-samples',
                expiration: {
                  maxEntries: 300,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {statuses: [0, 200]},
              },
            },
            {
              // FluidR3 GM mirrors may be used by third-party instrument presets.
              urlPattern: /^https:\/\/gleitz\.github\.io\/midi-js-soundfonts\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'rayan-gm-soundfonts',
                expiration: {
                  maxEntries: 180,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {statuses: [0, 200]},
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.googleapis\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'google-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {statuses: [0, 200]},
              },
            },
            {
              urlPattern: /^https:\/\/fonts\.gstatic\.com\/.*/i,
              handler: 'CacheFirst',
              options: {
                cacheName: 'gstatic-fonts-cache',
                expiration: {
                  maxEntries: 10,
                  maxAgeSeconds: 60 * 60 * 24 * 365,
                },
                cacheableResponse: {statuses: [0, 200]},
              },
            },
          ],
        },
        devOptions: {
          enabled: true,
          type: 'module',
        },
      }),
      // Copies src/assets into dist/ so root-relative URLs like
      // "/src/assets/images/..." (e.g. generate_image output) still resolve
      // in production builds. Do not remove.
      {
        name: 'copy-unbundled-src-assets',
        apply: 'build',
        closeBundle(error?: Error): void {
          if (error) {
            return;
          }
          const distDir = path.resolve(__dirname, 'dist');
          const srcAssets = path.resolve(__dirname, 'src/assets');
          const distAssets = path.resolve(distDir, 'src/assets');
          if (fs.existsSync(distDir) && fs.existsSync(srcAssets)) {
            fs.cpSync(srcAssets, distAssets, {recursive: true, force: true});
          }
        },
      },
    ],
    // Pre-bundle pre-installed React hook libraries at boot so lazy discovery
    // with HMR disabled cannot split React across mismatched .vite/deps hashes.
    optimizeDeps: {
      include: ['react', 'react-dom', 'react-dom/client', 'lucide-react'],
    },
    resolve: {
      dedupe: ['react', 'react-dom'],
      alias: {
        '@': path.resolve(__dirname, '.'),
      },
    },
    server: {
      // HMR is disabled in AI Studio via DISABLE_HMR env var.
      // Do not modify—file watching is disabled to prevent flickering during agent edits.
      hmr: process.env.DISABLE_HMR !== 'true',
      // Disable file watching when DISABLE_HMR is true to save CPU during agent edits.
      watch: process.env.DISABLE_HMR === 'true' ? null : {},
    },
  };
});
