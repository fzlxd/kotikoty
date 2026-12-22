/// <reference types="vitest/config" />
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';

const pkg = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')) as { version: string };
const MIN_NATIVE_VERSION = '1.7.0';

function collectDistFiles(dir: string, rootDir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    if (entry === '.DS_Store') continue;
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) {
      collectDistFiles(full, rootDir, out);
    } else {
      const rel = relative(rootDir, full).split(sep).join('/');
      if (rel === 'sw.js' || rel === 'version.json') continue;
      out.push(rel);
    }
  }
  return out;
}

function kotikotyReleaseManifestPlugin(version: string): Plugin {
  const outDir = fileURLToPath(new URL('./dist', import.meta.url));
  return {
    name: 'kotikoty-release-manifest',
    apply: 'build',
    closeBundle() {
      const files = collectDistFiles(outDir, outDir).sort();
      const hash = createHash('sha256');
      hash.update(version);
      for (const rel of files) {
        hash.update('\n' + rel + '\n');
        hash.update(readFileSync(join(outDir, rel)));
      }
      const shortHash = hash.digest('hex').slice(0, 8);
      const buildId = `${version}-${shortHash}`;

      const manifest = {
        version,
        buildId,
        minNativeVersion: MIN_NATIVE_VERSION,
        builtAt: new Date().toISOString(),
      };
      writeFileSync(join(outDir, 'version.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf8');

      const precacheUrls = ['./', ...files.map((rel) => `./${rel}`)];
      const swSource = `/* kotikoty Service Worker — generated at build time (${buildId}) */
const BUILD_ID = ${JSON.stringify(buildId)};
const CACHE_NAME = 'kotikoty-v' + BUILD_ID;
const PRECACHE_URLS = ${JSON.stringify(precacheUrls, null, 2)};
const STATIC_URLS = new Set(PRECACHE_URLS.map((path) => new URL(path, self.location.href).href));

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    try {
      await cache.addAll(PRECACHE_URLS.map((url) => new Request(url, { cache: 'reload' })));
    } catch {
      await Promise.allSettled(
        PRECACHE_URLS.map(async (url) => {
          try {
            const res = await fetch(url, { cache: 'reload' });
            if (res.ok) await cache.put(url, res);
          } catch {
            // Skip individual optional precache failure cleanly
          }
        }),
      );
    }
    // Only activate immediately on first install; keep waiting on updates so active games stay uninterrupted.
    if (!self.registration.active) {
      await self.skipWaiting();
    }
  })());
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'APPLY_UPDATE') {
    self.skipWaiting();
  }
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(
      keys
        .filter((key) => key.startsWith('kotikoty-v') && key !== CACHE_NAME)
        .map((key) => caches.delete(key)),
    );
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/')) return;
  if (req.headers.has('range')) return;

  if (url.pathname.endsWith('/version.json') || url.pathname.endsWith('/sw.js')) {
    event.respondWith(fetch(req, { cache: 'no-store' }));
    return;
  }

  if (req.mode === 'navigate') {
    event.respondWith((async () => {
      try {
        const res = await fetch(req);
        if (res && res.ok) {
          const cache = await caches.open(CACHE_NAME);
          cache.put('./index.html', res.clone());
        }
        return res;
      } catch {
        const cache = await caches.open(CACHE_NAME);
        return (await cache.match('./index.html')) || (await cache.match('./')) || Response.error();
      }
    })());
    return;
  }

  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    // A module request can send Origin even when precaching did not (Vary: Origin).
    // Only the fixed, public build assets have identical bytes for every caller.
    const cached = await cache.match(req, { ignoreVary: STATIC_URLS.has(req.url) });
    if (cached) return cached;
    const res = await fetch(req);
    if (res && res.ok && res.status === 200) {
      cache.put(req, res.clone());
    }
    return res;
  })());
});
`;
      writeFileSync(join(outDir, 'sw.js'), swSource, 'utf8');
    },
  };
}

export default defineConfig({
  base: './',
  define: {
    __APP_VERSION__: JSON.stringify(pkg.version),
  },
  plugins: [kotikotyReleaseManifestPlugin(pkg.version)],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    assetsDir: 'assets',
    target: 'es2022',
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
});
