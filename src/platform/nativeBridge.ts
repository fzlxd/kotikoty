import { Capacitor } from '@capacitor/core';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
import { SplashScreen } from '@capacitor/splash-screen';
import { StatusBar, Style } from '@capacitor/status-bar';
import { DEFAULT_HAPTICS_ENABLED } from '../core/constants';

export type HapticsMode = 'native' | 'web-vibrate' | 'ios-switch' | 'unsupported';

export interface NativeBridgeOptions {
  getHapticsEnabled?: () => boolean;
}

export interface NativeBridge {
  readonly isNative: boolean;
  readonly hapticsMode: HapticsMode;
  initNativeChrome(): Promise<void>;
  hideNativeSplash(): Promise<void>;
  hapticUiTap(): void;
  hapticPick(): void;
  hapticSnapPreview(): void;
  hapticPlace(): void;
  hapticClear(lines: number, combo: number): void;
  hapticAllClear(): void;
  hapticNewRecord(): void;
  hapticTrayRefill(): void;
  hapticInvalid(): void;
  hapticGameOver(): void;
  hapticPreview(): void;
}

function isIosTouchWebKit(): boolean {
  if (typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  if (/iPhone|iPad|iPod/i.test(ua)) return true;
  return navigator.platform === 'MacIntel' && (navigator.maxTouchPoints || 0) > 1;
}

function detectHapticsMode(isNative: boolean): HapticsMode {
  if (isNative) return 'native';
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    return 'web-vibrate';
  }
  if (isIosTouchWebKit()) {
    return 'ios-switch';
  }
  return 'unsupported';
}

function webVibrate(pattern: number | number[]): void {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(pattern);
    }
  } catch {
    // Ignore blocked or unsupported vibration API
  }
}

export function createNativeBridge(options: NativeBridgeOptions = {}): NativeBridge {
  const isNative = Capacitor.isNativePlatform();
  const hapticsMode = detectHapticsMode(isNative);
  const getEnabled = options.getHapticsEnabled ?? (() => DEFAULT_HAPTICS_ENABLED);

  let lastMinorTickAt = -Infinity;
  let iosSwitchLabel: HTMLLabelElement | null = null;

  function ensureIosSwitchLabel(): HTMLLabelElement | null {
    if (typeof document === 'undefined' || !document.body) return null;
    if (iosSwitchLabel && document.body.contains(iosSwitchLabel)) return iosSwitchLabel;

    const existing = document.querySelector<HTMLLabelElement>('label[for="kotikoty-haptic-switch"]');
    if (existing) {
      iosSwitchLabel = existing;
      return existing;
    }

    const wrapper = document.createElement('span');
    wrapper.className = 'sr-haptic-proxy';
    wrapper.setAttribute('aria-hidden', 'true');
    wrapper.addEventListener('click', (e) => e.stopPropagation());
    wrapper.addEventListener('change', (e) => e.stopPropagation());

    const input = document.createElement('input');
    input.type = 'checkbox';
    input.id = 'kotikoty-haptic-switch';
    input.className = 'sr-haptic-proxy-input';
    input.tabIndex = -1;
    input.setAttribute('aria-hidden', 'true');
    input.setAttribute('switch', '');

    const label = document.createElement('label');
    label.htmlFor = 'kotikoty-haptic-switch';
    label.className = 'sr-haptic-proxy';
    label.setAttribute('aria-hidden', 'true');

    wrapper.append(input, label);
    document.body.appendChild(wrapper);
    iosSwitchLabel = label;
    return label;
  }

  function fireIosSwitchHaptic(): void {
    try {
      const label = ensureIosSwitchLabel();
      if (label) label.click();
    } catch {
      // Safe no-op on older iOS versions without <input switch> haptics
    }
  }

  function isEnabled(): boolean {
    return Boolean(getEnabled());
  }

  function allowMinorTick(): boolean {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (now - lastMinorTickAt < 28) return false;
    lastMinorTickAt = now;
    return true;
  }

  function fireImpact(style: ImpactStyle, webPattern: number | number[], critical = true): void {
    if (!isEnabled()) return;
    if (!critical && !allowMinorTick()) return;
    if (hapticsMode === 'native') {
      void Haptics.impact({ style }).catch(() => {});
    } else if (hapticsMode === 'web-vibrate') {
      webVibrate(webPattern);
    } else if (hapticsMode === 'ios-switch') {
      fireIosSwitchHaptic();
    }
  }

  function fireSelection(webPattern: number, critical = false): void {
    if (!isEnabled()) return;
    if (!critical && !allowMinorTick()) return;
    if (hapticsMode === 'native') {
      void Haptics.selectionChanged().catch(() => {});
    } else if (hapticsMode === 'web-vibrate') {
      webVibrate(webPattern);
    } else if (hapticsMode === 'ios-switch') {
      fireIosSwitchHaptic();
    }
  }

  function fireNotification(type: NotificationType, webPattern: number | number[]): void {
    if (!isEnabled()) return;
    if (hapticsMode === 'native') {
      void Haptics.notification({ type }).catch(() => {});
    } else if (hapticsMode === 'web-vibrate') {
      webVibrate(webPattern);
    } else if (hapticsMode === 'ios-switch') {
      fireIosSwitchHaptic();
    }
  }

  return {
    isNative,
    hapticsMode,
    async initNativeChrome(): Promise<void> {
      if (!isNative) return;
      try {
        await StatusBar.setOverlaysWebView({ overlay: true });
        await StatusBar.setStyle({ style: Style.Light });
      } catch {
        // Ignore on platforms where StatusBar API is unavailable
      }
    },
    async hideNativeSplash(): Promise<void> {
      if (!isNative) return;
      try {
        await SplashScreen.hide();
      } catch {
        // Ignore if native splash is already hidden
      }
    },
    hapticUiTap(): void {
      fireSelection(10, false);
    },
    hapticPick(): void {
      fireImpact(ImpactStyle.Light, 12, false);
    },
    hapticSnapPreview(): void {
      fireSelection(10, false);
    },
    hapticPlace(): void {
      fireImpact(ImpactStyle.Medium, 20, true);
    },
    hapticClear(lines: number, combo: number): void {
      if (!isEnabled()) return;
      if (lines >= 3 || combo >= 4) {
        if (hapticsMode === 'native') {
          void Haptics.impact({ style: ImpactStyle.Heavy }).catch(() => {});
          window.setTimeout(() => fireImpact(ImpactStyle.Medium, 20, true), 70);
          window.setTimeout(() => fireNotification(NotificationType.Success, 34), 205);
        } else if (hapticsMode === 'web-vibrate') {
          webVibrate([26, 42, 20, 48, 34]);
        } else if (hapticsMode === 'ios-switch') {
          fireIosSwitchHaptic();
        }
      } else if (lines >= 2 || combo >= 2) {
        if (hapticsMode === 'native') {
          void Haptics.impact({ style: ImpactStyle.Medium }).catch(() => {});
          window.setTimeout(() => fireNotification(NotificationType.Success, 24), 205);
        } else if (hapticsMode === 'web-vibrate') {
          webVibrate([20, 50, 24]);
        } else if (hapticsMode === 'ios-switch') {
          fireIosSwitchHaptic();
        }
      } else {
        if (hapticsMode === 'native') {
          void Haptics.impact({ style: ImpactStyle.Medium }).catch(() => {});
          window.setTimeout(() => fireImpact(ImpactStyle.Light, 12, true), 205);
        } else if (hapticsMode === 'web-vibrate') {
          webVibrate([16, 180, 12]);
        } else if (hapticsMode === 'ios-switch') {
          fireIosSwitchHaptic();
        }
      }
    },
    hapticAllClear(): void {
      if (!isEnabled()) return;
      if (hapticsMode === 'native') {
        void Haptics.impact({ style: ImpactStyle.Heavy }).catch(() => {});
        window.setTimeout(() => fireNotification(NotificationType.Success, 40), 120);
      } else if (hapticsMode === 'web-vibrate') {
        webVibrate([28, 40, 22, 40, 40]);
      } else if (hapticsMode === 'ios-switch') {
        fireIosSwitchHaptic();
      }
    },
    hapticNewRecord(): void {
      fireNotification(NotificationType.Success, [18, 42, 28]);
    },
    hapticTrayRefill(): void {
      fireImpact(ImpactStyle.Light, [10, 42, 10, 42, 12], true);
    },
    hapticInvalid(): void {
      fireNotification(NotificationType.Warning, [22, 35, 22]);
    },
    hapticGameOver(): void {
      fireNotification(NotificationType.Error, [32, 65, 48]);
    },
    hapticPreview(): void {
      fireImpact(ImpactStyle.Medium, 20, true);
    },
  };
}
