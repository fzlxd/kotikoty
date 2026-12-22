import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, sep } from 'node:path';
import { gzipSync } from 'node:zlib';

const read = (file) => readFileSync(file, 'utf8');
const html = read('dist/index.html');
assert.doesNotMatch(html, /\sstyle\s*=/i);
assert.doesNotMatch(html, /<script(?![^>]*\bsrc=)[^>]*>/i);
const manifest = JSON.parse(read('dist/version.json'));
const pkg = JSON.parse(read('package.json'));
assert.equal(manifest.version, pkg.version);
assert.ok(manifest.buildId.startsWith(pkg.version + '-'));
assert.match(manifest.minNativeVersion, /^\d+\.\d+\.\d+$/);
const sw = read('dist/sw.js');
for (const marker of [manifest.buildId, '/api/', "req.headers.has('range')", "cache: 'reload'"]) {
  assert.ok(sw.includes(marker), 'Missing in service worker: ' + marker);
}

function files(dir) {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => join(entry.parentPath, entry.name).split(sep).join('/'));
}

const fonts = files('dist/assets/fonts').filter(file => file.endsWith('.woff2'));
assert.equal(fonts.length, 3);
for (const font of fonts) {
  const relativePath = font.replace('dist/', './');
  assert.ok(html.includes('href="' + relativePath + '" as="font"'), 'Missing preload: ' + font);
  assert.ok(sw.includes(JSON.stringify(relativePath)), 'Missing cached font: ' + font);
}
for (const font of ['Fredoka', 'Nunito']) {
  assert.match(read('dist/assets/fonts/OFL-' + font + '.txt'), /SIL Open Font License/i);
}

let js = 0;
for (const file of [...files('dist'), ...files('public'), ...files('src'), 'index.html']) {
  if (!/\.(?:html|css|js|ts|json|svg|webmanifest)$/.test(file)) continue;
  const source = read(file);
  assert.doesNotMatch(source, /STARTER_LEADERBOARD|update-toast|haptics-slider/, file);
  if (file.startsWith('src/styles/')) assert.doesNotMatch(source, /^\s*(-webkit-)?backdrop-filter\s*:/m, file);
  if (file.startsWith('dist/assets/') && file.endsWith('.js')) js += gzipSync(source).length;
}
assert.ok(js <= 40 * 1024, 'Review client JS size before raising the 40 KiB gzip budget.');

const layers = ['types', 'core', 'platform', 'engine', 'ui', 'main'];
const layer = (file) => file === 'src/main.ts' ? 'main' : file.split('/')[1];
const graph = new Map();
for (const file of [...files('api'), ...files('src')].filter((f) => f.endsWith('.ts'))) {
  const source = read(file);
  assert.doesNotMatch(source, /isIosWebKit|console\.log|@ts-ignore|@ts-expect-error|\.innerHTML\s*=/, file);
  if (file.startsWith('src/core/')) assert.doesNotMatch(source, /\b(window|document|navigator)\s*\.|@capacitor\//, file);
  const links = [];
  for (const [, path] of source.matchAll(/\b(?:from\s+|import\s*(?:\(\s*)?)['"](\.\.?\/[^'"]+)['"]/g)) {
    if (file.startsWith('api/')) assert.ok(path.endsWith('.js'), 'Node ESM import in ' + file + ': ' + path);
    if (path.endsWith('.css')) continue;
    const target = join(dirname(file), path.replace(/\.[jt]s$/, '') + '.ts').split(sep).join('/');
    if (file.startsWith('src/')) {
      assert.ok(layers.indexOf(layer(target)) <= layers.indexOf(layer(file)), file + ' -> ' + target);
    }
    links.push(target);
  }
  graph.set(file, links);
}

const done = new Set();
const active = new Set();
function visit(file) {
  if (done.has(file)) return;
  assert.ok(!active.has(file), 'Import cycle: ' + [...active, file].join(' -> '));
  active.add(file);
  for (const target of graph.get(file) ?? []) visit(target);
  active.delete(file);
  done.add(file);
}
for (const file of graph.keys()) visit(file);
console.log(manifest.buildId, graph.size, 'modules checked, client gzip bytes', js);
