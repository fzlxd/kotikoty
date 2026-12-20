import { describe, expect, it } from 'vitest';
import {
  compareSemver,
  isNativeCompatible,
  isValidReleaseManifest,
  isVersionNewer,
  parseSemver,
} from '../src/platform/updater';

describe('seamless update semver & manifest helpers', () => {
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
});
