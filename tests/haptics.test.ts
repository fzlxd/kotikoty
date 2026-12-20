import { describe, expect, it, vi, afterEach } from 'vitest';
import { ImpactStyle } from '@capacitor/haptics';
import {
  createNativeBridge,
  getHapticTier,
  resolveImpactStyle,
  scaleHapticPattern,
} from '../src/platform/nativeBridge';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('haptics & nativeBridge', () => {
  it('classifies strength tiers accurately', () => {
    expect(getHapticTier(false, 0.8)).toBe('off');
    expect(getHapticTier(true, 0)).toBe('off');
    expect(getHapticTier(true, 0.25)).toBe('light');
    expect(getHapticTier(true, 0.7)).toBe('medium');
    expect(getHapticTier(true, 1)).toBe('strong');
  });

  it('scales vibration durations while keeping pause gaps intact', () => {
    expect(scaleHapticPattern([20, 40, 20], 0)).toEqual([]);
    const low = scaleHapticPattern([20, 40, 20], 0.25);
    const mid = scaleHapticPattern([20, 40, 20], 0.7);
    const high = scaleHapticPattern([20, 40, 20], 1);

    expect(low[1]).toBe(40);
    expect(mid[1]).toBe(40);
    expect(high[1]).toBe(40);
    expect(low[0]).toBeLessThan(mid[0]);
    expect(mid[0]).toBeLessThan(high[0]);
    expect(low[0]).toBeGreaterThanOrEqual(4);
  });

  it('maps intensity onto Capacitor ImpactStyle levels', () => {
    expect(resolveImpactStyle('medium', 0.2)).toBe(ImpactStyle.Light);
    expect(resolveImpactStyle('heavy', 0.2)).toBe(ImpactStyle.Medium);
    expect(resolveImpactStyle('medium', 0.7)).toBe(ImpactStyle.Medium);
    expect(resolveImpactStyle('light', 0.9)).toBe(ImpactStyle.Medium);
    expect(resolveImpactStyle('medium', 0.9)).toBe(ImpactStyle.Heavy);
  });

  it('suppresses navigator.vibrate completely when disabled or intensity is 0', () => {
    const vibrateMock = vi.fn();
    vi.stubGlobal('navigator', { vibrate: vibrateMock });

    const offBridge = createNativeBridge({ getHapticsSettings: () => ({ enabled: false, intensity: 0.9 }) });
    offBridge.hapticPlace();
    offBridge.hapticClear(2, 2);
    offBridge.hapticAllClear();
    offBridge.hapticInvalid();
    expect(vibrateMock).not.toHaveBeenCalled();

    const zeroBridge = createNativeBridge({ getHapticsSettings: () => ({ enabled: true, intensity: 0 }) });
    zeroBridge.hapticPlace();
    expect(vibrateMock).not.toHaveBeenCalled();

    const onBridge = createNativeBridge({ getHapticsSettings: () => ({ enabled: true, intensity: 1 }) });
    onBridge.hapticPlace();
    onBridge.hapticInvalid();
    expect(vibrateMock).toHaveBeenCalledTimes(2);
    expect(vibrateMock.mock.calls[0][0]).toBe(18);
    expect(Array.isArray(vibrateMock.mock.calls[1][0])).toBe(true);
  });
});
