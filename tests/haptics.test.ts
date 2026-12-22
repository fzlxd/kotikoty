import { afterEach, describe, expect, it, vi } from 'vitest';
import { createNativeBridge } from '../src/platform/nativeBridge';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('haptics & nativeBridge (ON/OFF switch)', () => {
  it('suppresses navigator.vibrate completely when disabled', () => {
    const vibrateMock = vi.fn();
    vi.stubGlobal('navigator', { vibrate: vibrateMock });

    const offBridge = createNativeBridge({ getHapticsEnabled: () => false });
    expect(offBridge.hapticsMode).toBe('web-vibrate');
    offBridge.hapticUiTap();
    offBridge.hapticPick();
    offBridge.hapticSnapPreview();
    offBridge.hapticPlace();
    offBridge.hapticClear(3, 4);
    offBridge.hapticAllClear();
    offBridge.hapticInvalid();
    offBridge.hapticGameOver();
    expect(vibrateMock).not.toHaveBeenCalled();
  });

  it('fires crisp Android/web vibration patterns when enabled', () => {
    const vibrateMock = vi.fn();
    vi.stubGlobal('navigator', { vibrate: vibrateMock });

    const onBridge = createNativeBridge({ getHapticsEnabled: () => true });
    expect(onBridge.hapticsMode).toBe('web-vibrate');
    onBridge.hapticPlace();
    onBridge.hapticClear(2, 2);
    onBridge.hapticInvalid();
    onBridge.hapticGameOver();

    expect(vibrateMock).toHaveBeenCalledTimes(4);
    expect(vibrateMock.mock.calls[0][0]).toBe(20);
    expect(vibrateMock.mock.calls[1][0]).toEqual([20, 50, 24]);
    expect(vibrateMock.mock.calls[2][0]).toEqual([22, 35, 22]);
    expect(vibrateMock.mock.calls[3][0]).toEqual([32, 65, 48]);
  });

  it('throttles rapid non-critical ticks to prevent vibrator fatigue', () => {
    vi.useFakeTimers();
    const vibrateMock = vi.fn();
    vi.stubGlobal('navigator', { vibrate: vibrateMock });

    const bridge = createNativeBridge({ getHapticsEnabled: () => true });
    bridge.hapticUiTap();
    vi.advanceTimersByTime(10);
    bridge.hapticUiTap();
    expect(vibrateMock).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(30);
    bridge.hapticUiTap();
    expect(vibrateMock).toHaveBeenCalledTimes(2);
  });

  it.each(['iPhone', 'MacIntel'])('does not simulate clicks without vibration on %s', (platform) => {
    vi.stubGlobal('navigator', { userAgent: platform, platform });
    const bridge = createNativeBridge({ getHapticsEnabled: () => true });
    expect(bridge.hapticsMode).toBe('unsupported');
    expect(() => {
      bridge.hapticUiTap();
      bridge.hapticPlace();
      bridge.hapticClear(2, 2);
      bridge.hapticGameOver();
    }).not.toThrow();
  });
});
