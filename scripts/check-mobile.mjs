import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync, symlinkSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const tmp = mkdtempSync(join(tmpdir(), 'kotikoty-mobile-'));
const cap = resolve('node_modules/@capacitor/cli/bin/capacitor');
function run(...args) {
  execFileSync(process.execPath, [cap, ...args], { cwd: tmp, stdio: 'inherit' });
}

try {
  for (const file of ['dist', 'package.json', 'capacitor.config.ts']) {
    cpSync(file, join(tmp, file), { recursive: true });
  }
  symlinkSync(resolve('node_modules'), join(tmp, 'node_modules'), 'junction');
  const projects = { android: 'android/app/src/main/assets', ios: 'ios/App/App' };
  for (const platform of Object.keys(projects)) run('add', platform);
  run('sync');
  // Exercise the same CommonJS/XML API used by Capacitor's Swift tooling.
  const plist = createRequire(cap)('plist');
  const info = plist.parse(readFileSync(join(tmp, 'ios/App/App/Info.plist'), 'utf8'));
  assert.ok(info.CFBundleIdentifier);
  assert.deepEqual(plist.parse(plist.build(info)), info);
  for (const dir of Object.values(projects)) {
    const native = join(tmp, dir);
    const config = JSON.parse(readFileSync(join(native, 'capacitor.config.json'), 'utf8'));
    assert.equal(config.appId, 'app.kotikoty.game');
    for (const file of ['index.html', 'version.json']) {
      assert.deepEqual(readFileSync(join(native, 'public', file)), readFileSync(join('dist', file)));
    }
  }
  console.log('Android and iOS contain the current web build.');
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
