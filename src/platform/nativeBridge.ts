import { Capacitor } from '@capacitor/core';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
import { SplashScreen } from '@capacitor/splash-screen';
import { StatusBar, Style } from '@capacitor/status-bar';
import type { HapticsSettings, HapticStrengthTier } from '../types/game';
import { DEFAULT_HAPTICS_ENABLED, DEFAULT_HAPTICS_INTENSITY } from '../core/constants';
import { clamp01 } from './storage';

export interface NativeBridgeOptions {
  getHapticsSettings?: () => HapticsSettings;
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

export function getHapticTier(enabled: boolean, intensity: number): HapticStrengthTier {
  const clamped = clamp01(intensity);
  if (!enabled || clamped <= 0) return 'off';
  if (clamped <= 0.35) return 'light';
  if (clamped <= 0.7) return 'medium';
  return 'strong';
}

// Scales vibrate pulse durations (even indices) while keeping pause gaps (odd indices) intact
export function scaleHapticPattern(pattern: readonly number[], intensity: number): number[] {
  const clamped = clamp01(intensity);
  if (clamped <= 0) return [];
  const factor = 0.45 + 0.85 * clamped;
  return pattern.map((ms, idx) => (idx % 2 === 0 ? Math.max(4, Math.round(ms * factor)) : Math.max(0, Math.round(ms))));
}

export function resolveImpactStyle(base: 'light' | 'medium' | 'heavy', intensity: number): ImpactStyle {
  const clamped = clamp01(intensity);
  if (clamped <= 0.35) {
    if (base === 'heavy') return ImpactStyle.Medium;
    return ImpactStyle.Light;
  }
  if (clamped > 0.7) {
    if (base === 'light') return ImpactStyle.Medium;
    return ImpactStyle.Heavy;
  }
  if (base === 'heavy') return ImpactStyle.Heavy;
  if (base === 'medium') return ImpactStyle.Medium;
  return ImpactStyle.Light;
}

function webVibrate(pattern: number[]): void {
  if (pattern.length === 0) return;
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(pattern.length === 1 ? pattern[0] : pattern);
    }
  } catch {
    // Ignore blocked or unsupported vibration API
  }
}

export function createNativeBridge(options: NativeBridgeOptions = {}): NativeBridge {
  const isNative = Capacitor.isNativePlatform();
  const getSettings = options.getHapticsSettings
    ?? (() => ({ enabled: DEFAULT_HAPTICS_ENABLED, intensity: DEFAULT_HAPTICS_INTENSITY }));

  let lastMinorTickAt = 0;

  function activeIntensity(): number {
    const s = getSettings();
    const clamped = clamp01(s.intensity);
    return s.enabled && clamped > 0 ? clamped : 0;
  }

  function allowMinorTick(): boolean {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (now - lastMinorTickAt < 28) return false;
    lastMinorTickAt = now;
    return true;
  }

  function fireImpact(base: 'light' | 'medium' | 'heavy', webPattern: readonly number[], critical = true): void {
    const intensity = activeIntensity();
    if (intensity <= 0) return;
    if (!critical && !allowMinorTick()) return;
    if (isNative) {
      void Haptics.impact({ style: resolveImpactStyle(base, intensity) }).catch(() => {});
    } else {
      webVibrate(scaleHapticPattern(webPattern, intensity));
    }
  }

  function fireSelection(webPattern: readonly number[], critical = false): void {
    const intensity = activeIntensity();
    if (intensity <= 0) return;
    if (!critical && !allowMinorTick()) return;
    if (isNative) {
      if (intensity > 0.7) {
        void Haptics.impact({ style: ImpactStyle.Light }).catch(() => {});
      } else {
        void Haptics.selectionChanged().catch(() => {});
      }
    } else {
      webVibrate(scaleHapticPattern(webPattern, intensity));
    }
  }

  function fireNotification(type: NotificationType, webPattern: readonly number[]): void {
    const intensity = activeIntensity();
    if (intensity <= 0) return;
    if (isNative) {
      void Haptics.notification({ type }).catch(() => {});
    } else {
      webVibrate(scaleHapticPattern(webPattern, intensity));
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
      fireSelection([6], false);
    },
    hapticPick(): void {
      fireImpact('light', [8], false);
    },
    hapticSnapPreview(): void {
      fireSelection([5], false);
    },
    hapticPlace(): void {
      fireImpact('medium', [14], true);
    },
    hapticClear(lines: number, combo: number): void {
      const intensity = activeIntensity();
      if (intensity <= 0) return;
      if (lines >= 3 || combo >= 4) {
        if (isNative) {
          void Haptics.impact({ style: resolveImpactStyle('heavy', intensity) }).catch(() => {});
          window.setTimeout(() => fireImpact('medium', [18], true), 70);
          window.setTimeout(() => fireNotification(NotificationType.Success, [32]), 205);
        } else {
          webVibrate(scaleHapticPattern([24, 45, 18, 50, 32], intensity));
        }
      } else if (lines >= 2 || combo >= 2) {
        if (isNative) {
          void Haptics.impact({ style: resolveImpactStyle('medium', intensity) }).catch(() => {});
          window.setTimeout(() => fireNotification(NotificationType.Success, [22]), 205);
        } else {
          webVibrate(scaleHapticPattern([18, 55, 22], intensity));
        }
      } else {
        if (isNative) {
          void Haptics.impact({ style: resolveImpactStyle('medium', intensity) }).catch(() => {});
          window.setTimeout(() => fireImpact('light', [10], true), 205);
        } else {
          webVibrate(scaleHapticPattern([14, 185, 10], intensity));
        }
      }
    },
    hapticAllClear(): void {
      const intensity = activeIntensity();
      if (intensity <= 0) return;
      if (isNative) {
        void Haptics.impact({ style: resolveImpactStyle('heavy', intensity) }).catch(() => {});
        window.setTimeout(() => fireNotification(NotificationType.Success, [38]), 120);
      } else {
        webVibrate(scaleHapticPattern([25, 40, 20, 40, 38], intensity));
      }
    },
    hapticNewRecord(): void {
      fireNotification(NotificationType.Success, [16, 45, 26]);
    },
    hapticTrayRefill(): void {
      fireImpact('light', [6, 45, 6, 45, 8], true);
    },
    hapticInvalid(): void {
      fireNotification(NotificationType.Warning, [20, 35, 20]);
    },
    hapticGameOver(): void {
      fireNotification(NotificationType.Error, [30, 70, 45]);
    },
    hapticPreview(): void {
      fireImpact('medium', [14], true);
    },
  };
}
