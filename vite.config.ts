import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';
import { devLanServerPlugin } from './scripts/devLanServerPlugin.mjs';

import productionPublicFiles from './scripts/production-public-files.json' with { type: 'json' };

const privateArtDir = 'assets/private-unified';
const privateBondingFile = privateArtDir + '/bonding.png';
const privateArtFiles = ['world.png', 'world-props.png', 'avatars.png', 'manifest.json', 'props-manifest.json', 'CREDITS.md']
  .map((file) => privateArtDir + '/' + file);
const privateAudioDir = 'assets/private-audio/music';
const privateAudioFiles = ['home_garden_theme.mp3', 'farm.mp3', 'blue_forest.mp3', 'beach.mp3', 'pet_care.mp3']
  .map((file) => privateAudioDir + '/' + file);

function devMobileTransportOptimize(): Plugin {
  return {
    name: 'olw-dev-mobile-transport',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        if (req.method !== 'GET' || !req.url || req.url.startsWith('/api/')) {
          next();
          return;
        }
        const acceptsGzip = String(req.headers['accept-encoding'] ?? '').includes('gzip');
        const isDepChunk = req.url.startsWith('/node_modules/.vite/deps/');
        const origWrite = res.write.bind(res);
        const origEnd = res.end.bind(res);
        const origWriteHead = res.writeHead.bind(res);
        let chunks: Buffer[] | null = null;
        let bypassed = false;
        let pendingHead: { statusCode: number; statusMessage?: string } | null = null;

        const toBuffer = (chunk: unknown, encOrCb?: unknown) =>
          chunk instanceof Uint8Array
            ? Buffer.from(chunk)
            : Buffer.from(String(chunk), typeof encOrCb === 'string' ? (encOrCb as BufferEncoding) : 'utf8');

        const shouldBuffer = () => {
          if (bypassed || res.statusCode !== 200 || res.getHeader('content-encoding') || res.getHeader('transfer-encoding')) {
            return false;
          }
          const ctype = String(res.getHeader('content-type') ?? '');
          return /(?:javascript|ecmascript|json|text\/css|text\/html|svg)/i.test(ctype);
        };

        const restore = () => {
          bypassed = true;
          res.writeHead = origWriteHead;
          res.write = origWrite;
          res.end = origEnd;
        };

        const flushBypass = () => {
          restore();
          if (pendingHead) {
            origWriteHead(pendingHead.statusCode, pendingHead.statusMessage as never);
            pendingHead = null;
          }
          if (chunks?.length) {
            for (const c of chunks) origWrite(c);
            chunks = null;
          }
        };

        res.writeHead = ((statusCode: number, reasonOrHeaders?: unknown, maybeHeaders?: unknown) => {
          res.statusCode = statusCode;
          if (typeof reasonOrHeaders === 'string') res.statusMessage = reasonOrHeaders;
          const hdrs = typeof reasonOrHeaders === 'string' ? maybeHeaders : reasonOrHeaders;
          if (hdrs && typeof hdrs === 'object') {
            for (const [k, v] of Object.entries(hdrs as Record<string, unknown>)) {
              if (v !== undefined) res.setHeader(k, v as string | number | readonly string[]);
            }
          }
          pendingHead = { statusCode, statusMessage: typeof reasonOrHeaders === 'string' ? reasonOrHeaders : undefined };
          if (!shouldBuffer()) flushBypass();
          return res;
        }) as typeof res.writeHead;

        res.write = ((chunk: unknown, encodingOrCb?: unknown, cb?: unknown) => {
          if (!bypassed && chunks === null) {
            if (shouldBuffer()) chunks = [];
            else flushBypass();
          }
          if (bypassed || chunks === null) {
            return origWrite(chunk as never, encodingOrCb as never, cb as never);
          }
          chunks.push(toBuffer(chunk, encodingOrCb));
          if (typeof encodingOrCb === 'function') (encodingOrCb as () => void)();
          else if (typeof cb === 'function') (cb as () => void)();
          return true;
        }) as typeof res.write;

        res.end = ((chunk?: unknown, encodingOrCb?: unknown, cb?: unknown) => {
          const callback = typeof chunk === 'function' ? chunk : typeof encodingOrCb === 'function' ? encodingOrCb : typeof cb === 'function' ? cb : undefined;
          if (!bypassed && chunks === null) {
            if (shouldBuffer()) chunks = [];
            else flushBypass();
          }
          if (bypassed || chunks === null) {
            return origEnd(chunk as never, encodingOrCb as never, cb as never);
          }
          if (chunk !== undefined && typeof chunk !== 'function') {
            chunks.push(toBuffer(chunk, encodingOrCb));
          }
          let body = Buffer.concat(chunks);
          chunks = null;
          if (isDepChunk) {
            const ctype = String(res.getHeader('content-type') ?? '');
            if (/javascript/i.test(ctype)) {
              const marker = body.lastIndexOf('//# sourceMappingURL=data:');
              if (marker > 0) body = body.subarray(0, marker);
            }
            if (req.url!.includes('?v=')) {
              res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
            }
          }
          res.removeHeader('content-length');
          res.removeHeader('transfer-encoding');
          if (acceptsGzip && body.length >= 1024) {
            const gz = gzipSync(body, { level: 4 });
            res.setHeader('Content-Encoding', 'gzip');
            res.setHeader('Vary', 'Accept-Encoding');
            res.setHeader('Content-Length', String(gz.length));
            restore();
            if (pendingHead) origWriteHead(pendingHead.statusCode, pendingHead.statusMessage as never);
            return origEnd(gz, callback as never);
          }
          res.setHeader('Content-Length', String(body.length));
          restore();
          if (pendingHead) origWriteHead(pendingHead.statusCode, pendingHead.statusMessage as never);
          return origEnd(body, callback as never);
        }) as typeof res.end;

        next();
      });
    },
  };
}

function remoteNoPwaStub(): Plugin {
  const virtualId = 'virtual:pwa-register/react';
  const resolvedVirtualId = '\0' + virtualId;
  return {
    name: 'olw-remote-no-pwa-stub',
    resolveId(id) {
      if (id === virtualId) return resolvedVirtualId;
      return null;
    },
    load(id) {
      if (id === resolvedVirtualId) {
        return 'export function useRegisterSW() { return { offlineReady: [false, () => {}], needRefresh: [false, () => {}], updateServiceWorker: async () => {} }; }';
      }
      return null;
    },
  };
}

function approvedPublicAssets(privateBuild: boolean, existingPrivateAudio: readonly string[], hasBondingArt: boolean): Plugin {
  const extraFiles = privateBuild ? [...privateArtFiles, ...existingPrivateAudio,
    ...(hasBondingArt ? [privateBondingFile] : [])] : [];
  return {
    name: 'olw-approved-public-assets',
    apply: 'build',
    generateBundle() {
      for (const fileName of [...productionPublicFiles, ...extraFiles]) {
        this.emitFile({
          type: 'asset',
          fileName,
          source: readFileSync(resolve('public', fileName)),
        });
      }
    },
  };
}

export default defineConfig(({ command, mode }) => {
  const privateBuild = mode === 'private-art';
  const remoteCoupleBuild = command === 'build' && mode === 'remote-couple';
  const physicalInventory = process.env.OLW_DEV_LAN_PHYSICAL_INVENTORY !== '0';
  const forcePrivateArt =
    process.env.VITE_OLW_PRIVATE_ART === '1' || process.env.VITE_OLW_PRIVATE_ART === 'true';
  const forceExtendedWorld =
    process.env.VITE_OLW_EXTENDED_WORLD === '1' || process.env.VITE_OLW_EXTENDED_WORLD === 'true';
  const forceDonorEconomy =
    process.env.VITE_OLW_DONOR_ECONOMY === '1' || process.env.VITE_OLW_DONOR_ECONOMY === 'true';
  const localAtlasReady = privateArtFiles.every((file) => existsSync(resolve('public', file)));
  const existingPrivateAudio = privateAudioFiles.filter((file) => existsSync(resolve('public', file)));
  const privateAudioActive = (privateBuild || remoteCoupleBuild || command === 'serve') && existingPrivateAudio.length > 0;
  const privatePreviewActive = privateBuild || forcePrivateArt || ((command === 'serve' || remoteCoupleBuild) && localAtlasReady);
  const hasBondingArt = (privateBuild || remoteCoupleBuild || command === 'serve') &&
    privatePreviewActive && existsSync(resolve('public', privateBondingFile));
  if ((privateBuild || forcePrivateArt) && !localAtlasReady) {
    throw new Error('Thiếu atlas riêng. Chạy npm run assets:atlas:private trước hoặc copy owner handoff zip.');
  }

  return {
  define: {
    ...(remoteCoupleBuild ? { 'import.meta.env.DEV': 'true' } : {}),
    'import.meta.env.VITE_OLW_PHYSICAL_INVENTORY': JSON.stringify(
      (command === 'serve' || remoteCoupleBuild) && physicalInventory ? '1' : '0',
    ),
    'import.meta.env.VITE_OLW_PRIVATE_ART': JSON.stringify(privatePreviewActive),
    'import.meta.env.VITE_OLW_BONDING_ART': JSON.stringify(hasBondingArt),
    'import.meta.env.VITE_OLW_PRIVATE_AUDIO': JSON.stringify(privateAudioActive),
    'import.meta.env.VITE_OLW_EXTENDED_WORLD': JSON.stringify(
      forceExtendedWorld || privatePreviewActive || true,
    ),
    'import.meta.env.VITE_OLW_DONOR_ECONOMY': JSON.stringify(
      forceDonorEconomy || privatePreviewActive,
    ),
  },
  build: remoteCoupleBuild
    ? { outDir: '.olw-remote-dist', copyPublicDir: false, emptyOutDir: true }
    : { copyPublicDir: false },
  plugins: [
    react(),
    devMobileTransportOptimize(),
    ...(remoteCoupleBuild
      ? [remoteNoPwaStub()]
      : [approvedPublicAssets(privateBuild, existingPrivateAudio, hasBondingArt)]),
    devLanServerPlugin({
      physicalInventory,
      stateFilePath: process.env.OLW_DEV_LAN_STATE_FILE || undefined,
    }),
    ...(remoteCoupleBuild
      ? []
      : [
          VitePWA({
      registerType: 'prompt',
      // Chỉ thêm file không nằm trong workbox.globPatterns (json/png/svg/webmanifest).
      // Trùng includeAssets + glob gây duplicate URL/revision → add-to-cache-list-conflicting-entries.
      includeAssets: ['assets/unified/CREDITS.md'],
      manifest: {
        name: 'Our Little World',
        short_name: 'Little World',
        description: 'Ngôi nhà nhỏ pixel art riêng tư cho hai người',
        lang: 'vi',
        start_url: '/',
        scope: '/',
        display: 'standalone',
        orientation: 'any',
        theme_color: '#2d2226',
        background_color: '#2d2226',
        icons: [
          {
            src: '/icons/pwa-192x192.png',
            sizes: '192x192',
            type: 'image/png',
          },
          {
            src: '/icons/pwa-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'any maskable',
          },
        ],
      },
      workbox: {
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
        globPatterns: ['**/*.{js,css,html,png,json,svg,webmanifest}'],
        globIgnores: [
          'spike/**',
          'assets/private-unified/**',
          'assets/private-audio/**',
          'assets/farm-{spring,fall,winter}-*.png',
          'assets/seasonal-decorations-*.png',
          'assets/farming/m3g-fishing.*',
          // manifest.webmanifest + PWA icons được inject riêng; glob trùng gây conflicting-entries
          'manifest.webmanifest',
          'icons/pwa-192x192.png',
          'icons/pwa-512x512.png',
        ],
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/spike\//, /^\/api\//],
        runtimeCaching: [],
        cleanupOutdatedCaches: true,
      },
      devOptions: {
        enabled: false,
      },
    }),
        ]),
  ],
  server: {
    port: 5173,
    host: true,
    allowedHosts: ['.trycloudflare.com', '.lhr.life', 'localhost', '127.0.0.1'],
  },
  preview: {
    port: 4173,
    host: true,
  },
  };
});
