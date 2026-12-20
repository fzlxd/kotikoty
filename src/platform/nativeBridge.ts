import { Capacitor } from '@capacitor/core';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
import { SplashScreen } from '@capacitor/splash-screen';
import { StatusBar, Style } from '@capacitor/status-bar';
import { DEFAULT_HAPTICS_ENABLED } from '../core/constants';

export interface NativeBridgeOptions {
  getHapticsEnabled?: () => boolean;
}

export interface NativeBridge {
  readonly isNative: boolean;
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

function webVibrate(pattern: number | number[]): void {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(pattern);
    }
  } catch {
    // Ignore blocked or unsupported vibration API (e.g., iOS Safari / desktop)
  }
}

export function createNativeBridge(options: NativeBridgeOptions = {}): NativeBridge {
  const isNative = Capacitor.isNativePlatform();
  const getEnabled = options.getHapticsEnabled ?? (() => DEFAULT_HAPTICS_ENABLED);

  let lastMinorTickAt = -Infinity;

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
    if (isNative) {
      void Haptics.impact({ style }).catch(() => {});
    } else {
      webVibrate(webPattern);
    }
  }

  function fireSelection(webPattern: number, critical = false): void {
    if (!isEnabled()) return;
    if (!critical && !allowMinorTick()) return;
    if (isNative) {
      void Haptics.selectionChanged().catch(() => {});
    } else {
      webVibrate(webPattern);
    }
  }

  function fireNotification(type: NotificationType, webPattern: number | number[]): void {
    if (!isEnabled()) return;
    if (isNative) {
      void Haptics.notification({ type }).catch(() => {});
    } else {
      webVibrate(webPattern);
    }
  }

  return {
    isNative,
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
      fireSelection(8, false);
    },
    hapticPlace(): void {
      fireImpact(ImpactStyle.Medium, 18, true);
    },
    hapticClear(lines: number, combo: number): void {
      if (!isEnabled()) return;
      if (lines >= 3 || combo >= 4) {
        if (isNative) {
          void Haptics.impact({ style: ImpactStyle.Heavy }).catch(() => {});
          window.setTimeout(() => fireImpact(ImpactStyle.Medium, 20, true), 70);
          window.setTimeout(() => fireNotification(NotificationType.Success, 34), 205);
        } else {
          webVibrate([26, 42, 20, 48, 34]);
        }
      } else if (lines >= 2 || combo >= 2) {
        if (isNative) {
          void Haptics.impact({ style: ImpactStyle.Medium }).catch(() => {});
          window.setTimeout(() => fireNotification(NotificationType.Success, 24), 205);
        } else {
          webVibrate([20, 50, 24]);
        }
      } else {
        if (isNative) {
          void Haptics.impact({ style: ImpactStyle.Medium }).catch(() => {});
          window.setTimeout(() => fireImpact(ImpactStyle.Light, 12, true), 205);
        } else {
          webVibrate([16, 180, 12]);
        }
      }
    },
    hapticAllClear(): void {
      if (!isEnabled()) return;
      if (isNative) {
        void Haptics.impact({ style: ImpactStyle.Heavy }).catch(() => {});
        window.setTimeout(() => fireNotification(NotificationType.Success, 40), 120);
      } else {
        webVibrate([28, 40, 22, 40, 40]);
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
      fireImpact(ImpactStyle.Medium, 18, true);
    },
  };
}
