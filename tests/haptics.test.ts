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

  it('uses hidden iOS 18+ switch label proxy on iPhone Safari without navigator.vibrate', () => {
    const clickSpy = vi.fn();
    const listeners: Record<string, Array<(e: { stopPropagation: () => void }) => void>> = {};
    const makeEl = (tag: string) => ({
      tagName: tag.toUpperCase(),
      className: '',
      type: '',
      id: '',
      tabIndex: 0,
      htmlFor: '',
      attributes: {} as Record<string, string>,
      children: [] as unknown[],
      setAttribute(k: string, v: string) { this.attributes[k] = v; },
      addEventListener(evt: string, cb: (e: { stopPropagation: () => void }) => void) {
        (listeners[evt] ||= []).push(cb);
      },
      append(...nodes: unknown[]) { this.children.push(...nodes); },
      click: clickSpy,
    });

    const created: Array<ReturnType<typeof makeEl>> = [];
    const fakeDoc = {
      body: {
        contains: () => created.length > 0,
        appendChild: (el: ReturnType<typeof makeEl>) => { created.push(el); },
      },
      querySelector: () => null,
      createElement: (tag: string) => makeEl(tag),
    };

    vi.stubGlobal('navigator', {
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_3 like Mac OS X) AppleWebKit/605.1.15',
      platform: 'iPhone',
      maxTouchPoints: 5,
    });
    vi.stubGlobal('document', fakeDoc);

    let enabled = false;
    const bridge = createNativeBridge({ getHapticsEnabled: () => enabled });
    expect(bridge.hapticsMode).toBe('ios-switch');

    bridge.hapticPlace();
    expect(clickSpy).not.toHaveBeenCalled();

    enabled = true;
    bridge.hapticPlace();
    expect(clickSpy).toHaveBeenCalledTimes(1);
    expect(created).toHaveLength(1);
    const [wrapper] = created;
    expect(wrapper.className).toBe('sr-haptic-proxy');
    const [inputEl, labelEl] = wrapper.children as Array<ReturnType<typeof makeEl>>;
    expect(inputEl.type).toBe('checkbox');
    expect(inputEl.className).toBe('sr-haptic-proxy-input');
    expect(inputEl.attributes.switch).toBe('');
    expect(labelEl.className).toBe('sr-haptic-proxy');
    expect(labelEl.htmlFor).toBe('kotikoty-haptic-switch');

    const stopPropagation = vi.fn();
    for (const cb of listeners.click || []) cb({ stopPropagation });
    for (const cb of listeners.change || []) cb({ stopPropagation });
    expect(stopPropagation).toHaveBeenCalledTimes(2);
  });

  it('safely reports unsupported and no-ops on desktop without navigator.vibrate', () => {
    vi.stubGlobal('navigator', { userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X)', platform: 'MacIntel', maxTouchPoints: 0 });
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
