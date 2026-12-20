import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  compareSemver,
  createAppUpdater,
  isNativeCompatible,
  isValidReleaseManifest,
  isVersionNewer,
  parseSemver,
} from '../src/platform/updater';

function createMemorySessionStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() { return map.size; },
    clear() { map.clear(); },
    getItem(k: string) { return map.has(k) ? map.get(k)! : null; },
    key(i: number) { return Array.from(map.keys())[i] ?? null; },
    removeItem(k: string) { map.delete(k); },
    setItem(k: string, v: string) { map.set(k, String(v)); },
  };
}

function setupSwEnv(manifestVersion: string | null) {
  const swListeners = new Map<string, Array<() => void>>();
  const reload = vi.fn();
  const postMessage = vi.fn();
  const session = createMemorySessionStorage();

  const waitingWorker = {
    state: 'installed',
    postMessage,
    addEventListener: vi.fn(),
  };
  const fakeReg = {
    waiting: waitingWorker,
    installing: null,
    update: vi.fn().mockResolvedValue(undefined),
    addEventListener: vi.fn(),
  };
  const fakeSw = {
    controller: {} as unknown,
    register: vi.fn().mockResolvedValue(fakeReg),
    addEventListener: vi.fn((event: string, cb: () => void) => {
      const list = swListeners.get(event) || [];
      list.push(cb);
      swListeners.set(event, list);
    }),
  };

  vi.stubGlobal('sessionStorage', session);
  vi.stubGlobal('navigator', { serviceWorker: fakeSw });
  vi.stubGlobal('document', { visibilityState: 'visible', addEventListener: vi.fn() });
  vi.stubGlobal('window', {
    location: { reload },
    addEventListener: vi.fn(),
    setInterval: vi.fn(() => 1),
    clearInterval: vi.fn(),
    setTimeout: vi.fn(() => 1),
  });
  vi.stubGlobal(
    'fetch',
    vi.fn().mockResolvedValue(
      manifestVersion
        ? {
            ok: true,
            json: async () => ({
              version: manifestVersion,
              buildId: `${manifestVersion}-abcd1234`,
              minNativeVersion: '1.0.0',
              builtAt: '2026-12-20T14:00:00.000Z',
            }),
          }
        : { ok: false },
    ),
  );

  return { swListeners, reload, postMessage, session, fakeSw };
}

async function flushMicrotasks(rounds = 8): Promise<void> {
  for (let i = 0; i < rounds; i++) {
    await Promise.resolve();
  }
}

describe('seamless update semver & manifest helpers', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('parses valid semver strings and rejects malformed values', () => {
    expect(parseSemver('1.2.0')).toEqual([1, 2, 0]);
    expect(parseSemver('v2.10.4')).toEqual([2, 10, 4]);
    expect(parseSemver('1.2')).toBeNull();
    expect(parseSemver('latest')).toBeNull();
    expect(parseSemver('')).toBeNull();
  });

  it('compares versions accurately', () => {
    expect(compareSemver('1.1.2', '1.2.0')).toBe(-1);
    expect(compareSemver('1.2.0', '1.2.0')).toBe(0);
    expect(compareSemver('1.10.0', '1.2.9')).toBe(1);
    expect(isVersionNewer('1.2.0', '1.1.1')).toBe(true);
    expect(isVersionNewer('1.2.0', '1.2.0')).toBe(false);
    expect(isVersionNewer('1.1.9', '1.2.0')).toBe(false);
    expect(isVersionNewer('bad', '1.2.0')).toBe(false);
  });

  it('enforces native binary compatibility gate for OTA updates', () => {
    expect(isNativeCompatible('1.0.0', '1.0.0')).toBe(true);
    expect(isNativeCompatible('1.2.0', '1.0.0')).toBe(true);
    expect(isNativeCompatible('1.0.0', '1.2.0')).toBe(false);
    expect(isNativeCompatible('invalid', '1.0.0')).toBe(false);
  });

  it('validates release manifest structure', () => {
    expect(
      isValidReleaseManifest({
        version: '1.2.0',
        buildId: '1.2.0-ab12cd34',
        minNativeVersion: '1.0.0',
        builtAt: '2026-12-20T01:55:00.000Z',
      }),
    ).toBe(true);

    expect(isValidReleaseManifest(null)).toBe(false);
    expect(isValidReleaseManifest({ version: 'not-semver', buildId: 'x', minNativeVersion: '1.0.0', builtAt: 'now' })).toBe(false);
    expect(isValidReleaseManifest({ version: '1.2.0', buildId: '', minNativeVersion: '1.0.0', builtAt: 'now' })).toBe(false);
  });

  it('silently activates same-version waiting SW with zero reload and zero UI notification', async () => {
    const { swListeners, reload, postMessage } = setupSwEnv('1.4.3');
    const onUpdateReady = vi.fn();

    const updater = createAppUpdater({
      currentVersion: '1.4.3',
      isNative: false,
      canAutoApply: () => true,
      onUpdateReady,
    });
    updater.start();
    await flushMicrotasks();

    expect(postMessage).toHaveBeenCalledWith({ type: 'APPLY_UPDATE' });
    expect(onUpdateReady).not.toHaveBeenCalled();
    for (const cb of swListeners.get('controllerchange') || []) cb();
    expect(reload).not.toHaveBeenCalled();
  });

  it('auto-applies newer version when safe/idle and guards against reload loops', async () => {
    const { swListeners, reload, postMessage, session } = setupSwEnv('1.5.0');
    const onUpdateReady = vi.fn();

    const updater1 = createAppUpdater({
      currentVersion: '1.4.3',
      isNative: false,
      canAutoApply: () => true,
      onUpdateReady,
    });
    updater1.start();
    await flushMicrotasks();

    expect(session.getItem('kotikoty_auto_updated_to')).toBe('1.5.0');
    expect(postMessage).toHaveBeenCalledWith({ type: 'APPLY_UPDATE' });
    expect(onUpdateReady).not.toHaveBeenCalled();
    for (const cb of swListeners.get('controllerchange') || []) cb();
    expect(reload).toHaveBeenCalledTimes(1);

    // If the same version appears again after already auto-reloading once, fall back to manual button instead of looping
    reload.mockClear();
    const updater2 = createAppUpdater({
      currentVersion: '1.4.3',
      isNative: false,
      canAutoApply: () => true,
      onUpdateReady,
    });
    updater2.start();
    await flushMicrotasks();

    expect(onUpdateReady).toHaveBeenCalledWith('1.5.0');
    expect(reload).not.toHaveBeenCalled();
  });

  it('defers update mid-match, notifies Settings UI, and reloads only after applyUpdate()', async () => {
    const { swListeners, reload, postMessage } = setupSwEnv('1.5.0');
    const onUpdateReady = vi.fn();

    const updater = createAppUpdater({
      currentVersion: '1.4.3',
      isNative: false,
      canAutoApply: () => false,
      onUpdateReady,
    });
    updater.start();
    await flushMicrotasks();

    expect(onUpdateReady).toHaveBeenCalledWith('1.5.0');
    expect(updater.isUpdateReady()).toBe(true);
    expect(updater.getPendingVersion()).toBe('1.5.0');
    expect(postMessage).not.toHaveBeenCalled();

    // Unsolicited controllerchange does not disrupt the active match
    for (const cb of swListeners.get('controllerchange') || []) cb();
    expect(reload).not.toHaveBeenCalled();

    await updater.applyUpdate();
    expect(postMessage).toHaveBeenCalledWith({ type: 'APPLY_UPDATE' });
    for (const cb of swListeners.get('controllerchange') || []) cb();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('ignores unsolicited controllerchange on first install when no manifest is available', async () => {
    const { swListeners, reload, fakeSw } = setupSwEnv(null);
    fakeSw.controller = null;

    const updater = createAppUpdater({
      currentVersion: '1.4.3',
      isNative: false,
      onUpdateReady: vi.fn(),
    });
    updater.start();
    await flushMicrotasks();

    for (const cb of swListeners.get('controllerchange') || []) cb();
    expect(reload).not.toHaveBeenCalled();
  });
});
