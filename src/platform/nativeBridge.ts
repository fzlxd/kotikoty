import { Capacitor } from '@capacitor/core';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
import { SplashScreen } from '@capacitor/splash-screen';
import { StatusBar, Style } from '@capacitor/status-bar';

export interface NativeBridge {
  readonly isNative: boolean;
  initNativeChrome(): Promise<void>;
  hideNativeSplash(): Promise<void>;
  hapticLight(): void;
  hapticMedium(): void;
  hapticSuccess(): void;
  hapticWarning(): void;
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

export function createNativeBridge(): NativeBridge {
  const isNative = Capacitor.isNativePlatform();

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
    hapticLight(): void {
      if (isNative) {
        void Haptics.impact({ style: ImpactStyle.Light }).catch(() => {});
      } else {
        webVibrate(8);
      }
    },
    hapticMedium(): void {
      if (isNative) {
        void Haptics.impact({ style: ImpactStyle.Medium }).catch(() => {});
      } else {
        webVibrate(14);
      }
    },
    hapticSuccess(): void {
      if (isNative) {
        void Haptics.notification({ type: NotificationType.Success }).catch(() => {});
      } else {
        webVibrate([12, 30, 18]);
      }
    },
    hapticWarning(): void {
      if (isNative) {
        void Haptics.notification({ type: NotificationType.Warning }).catch(() => {});
      } else {
        webVibrate([20, 40, 20]);
      }
    },
  };
}
