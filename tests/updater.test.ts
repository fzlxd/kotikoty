import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  compareSemver,
  createAppUpdater,
  isNativeCompatible,
  isValidReleaseManifest,
  isVersionNewer,
  parseSemver,
} from '../src/platform/updater';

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

  it('ignores unsolicited controllerchange on first install and reloads only after applyUpdate()', async () => {
    const swListeners = new Map<string, Array<() => void>>();
    const reload = vi.fn();
    const postMessage = vi.fn();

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
      controller: null as unknown,
      register: vi.fn().mockResolvedValue(fakeReg),
      addEventListener: vi.fn((event: string, cb: () => void) => {
        const list = swListeners.get(event) || [];
        list.push(cb);
        swListeners.set(event, list);
      }),
    };

    vi.stubGlobal('navigator', { serviceWorker: fakeSw });
    vi.stubGlobal('document', { visibilityState: 'visible', addEventListener: vi.fn() });
    vi.stubGlobal('window', {
      location: { reload },
      setInterval: vi.fn(() => 1),
      clearInterval: vi.fn(),
    });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false }));

    const updater = createAppUpdater({
      currentVersion: '1.2.1',
      isNative: false,
      onUpdateReady: vi.fn(),
    });
    updater.start();
    await Promise.resolve();
    await Promise.resolve();

    // Unsolicited controllerchange (e.g., first-install clients.claim() or another tab applying an update)
    for (const cb of swListeners.get('controllerchange') || []) cb();
    expect(reload).not.toHaveBeenCalled();

    // User or safe-state boundary explicitly triggers applyUpdate()
    await updater.applyUpdate();
    expect(postMessage).toHaveBeenCalledWith({ type: 'APPLY_UPDATE' });
    for (const cb of swListeners.get('controllerchange') || []) cb();
    expect(reload).toHaveBeenCalledTimes(1);
  });
});
