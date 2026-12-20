import type { OtaAdapter, ReleaseManifest } from '../types/game';

const SEMVER_RE = /^v?(\d+)\.(\d+)\.(\d+)$/;
const CHECK_THROTTLE_MS = 30_000;
const MANUAL_CHECK_THROTTLE_MS = 15_000;
const PERIODIC_CHECK_MS = 3 * 60_000;
const AUTO_UPDATE_GUARD_KEY = 'kotikoty_auto_updated_to';

function hasAutoUpdatedTo(version: string): boolean {
  try {
    return typeof sessionStorage !== 'undefined' && sessionStorage.getItem(AUTO_UPDATE_GUARD_KEY) === version;
  } catch {
    return false;
  }
}

function markAutoUpdatedTo(version: string): void {
  try {
    if (typeof sessionStorage !== 'undefined') {
      sessionStorage.setItem(AUTO_UPDATE_GUARD_KEY, version);
    }
  } catch {
    // Ignore storage errors (private mode, restricted sandbox)
  }
}

export function parseSemver(version: string): [number, number, number] | null {
  const match = SEMVER_RE.exec(String(version || '').trim());
  if (!match) return null;
  const major = Number(match[1]);
  const minor = Number(match[2]);
  const patch = Number(match[3]);
  if (!Number.isSafeInteger(major) || !Number.isSafeInteger(minor) || !Number.isSafeInteger(patch)) {
    return null;
  }
  return [major, minor, patch];
}

export function compareSemver(a: string, b: string): number {
  const pa = parseSemver(a);
  const pb = parseSemver(b);
  if (!pa || !pb) return 0;
  for (let i = 0; i < 3; i++) {
    if (pa[i] !== pb[i]) return pa[i] < pb[i] ? -1 : 1;
  }
  return 0;
}

export function isVersionNewer(candidate: string, current: string): boolean {
  if (!parseSemver(candidate) || !parseSemver(current)) return false;
  return compareSemver(candidate, current) > 0;
}

export function isNativeCompatible(currentNative: string, minNative: string): boolean {
  if (!parseSemver(currentNative) || !parseSemver(minNative)) return false;
  return compareSemver(currentNative, minNative) >= 0;
}

export function isValidReleaseManifest(raw: unknown): raw is ReleaseManifest {
  if (!raw || typeof raw !== 'object') return false;
  const rec = raw as Record<string, unknown>;
  return (
    typeof rec.version === 'string' &&
    parseSemver(rec.version) !== null &&
    typeof rec.buildId === 'string' &&
    rec.buildId.length > 0 &&
    typeof rec.minNativeVersion === 'string' &&
    parseSemver(rec.minNativeVersion) !== null &&
    typeof rec.builtAt === 'string' &&
    rec.builtAt.length > 0
  );
}

export interface AppUpdaterOptions {
  currentVersion: string;
  isNative: boolean;
  otaAdapter?: OtaAdapter;
  canAutoApply?: () => boolean;
  onUpdateReady: (nextVersion: string) => void;
}

export interface AppUpdater {
  start(): void;
  checkNow(): Promise<void>;
  isUpdateReady(): boolean;
  getPendingVersion(): string | null;
  applyUpdate(): Promise<boolean>;
}

export function createAppUpdater({
  currentVersion,
  isNative,
  otaAdapter,
  canAutoApply,
  onUpdateReady,
}: AppUpdaterOptions): AppUpdater {
  let started = false;
  let updateReady = false;
  let notified = false;
  let pendingVersion: string | null = null;
  let registration: ServiceWorkerRegistration | null = null;
  let lastCheckAt = 0;
  let reloadArmed = false;
  let reloading = false;
  let pollTimer: number | null = null;

  const markReady = (versionLabel?: string | null): void => {
    const clean = versionLabel && parseSemver(versionLabel) ? versionLabel.replace(/^v/, '') : pendingVersion;
    pendingVersion = clean || null;
    updateReady = true;
    if (!notified) {
      notified = true;
      onUpdateReady(pendingVersion || 'новая');
    }
  };

  const fetchRemoteManifest = async (): Promise<ReleaseManifest | null> => {
    try {
      const res = await fetch('./version.json', { cache: 'no-store' });
      if (!res.ok) return null;
      const data: unknown = await res.json();
      return isValidReleaseManifest(data) ? data : null;
    } catch {
      return null;
    }
  };

  const activateWaitingSilently = (worker: ServiceWorker): void => {
    // Same app version already loaded in this tab: promote the refreshed SW/caches without reloading or showing update UI.
    worker.postMessage({ type: 'APPLY_UPDATE' });
  };

  const applyUpdate = async (): Promise<boolean> => {
    if (pollTimer !== null) {
      window.clearInterval(pollTimer);
      pollTimer = null;
    }
    if (isNative) {
      if (!otaAdapter) return false;
      try {
        return await otaAdapter.applyPendingUpdate();
      } catch {
        return false;
      }
    }
    if (reloading) return true;
    if (registration && registration.waiting) {
      reloadArmed = true;
      registration.waiting.postMessage({ type: 'APPLY_UPDATE' });
      // Fallback in case controllerchange does not fire on an unusual browser/WebView
      window.setTimeout(() => {
        if (!reloading) {
          reloading = true;
          window.location.reload();
        }
      }, 1500);
      return true;
    }
    reloading = true;
    window.location.reload();
    return true;
  };

  const handleDiscoveredVersion = (nextVersion: string): void => {
    if (reloadArmed || reloading) return;
    if (canAutoApply && canAutoApply() && !hasAutoUpdatedTo(nextVersion)) {
      markAutoUpdatedTo(nextVersion);
      void applyUpdate();
      return;
    }
    markReady(nextVersion);
  };

  const handleUpdateCandidate = async (waitingWorker: ServiceWorker | null): Promise<void> => {
    if (reloadArmed || reloading) return;
    const manifest = await fetchRemoteManifest();
    if (!manifest || reloadArmed || reloading) return;
    if (!isVersionNewer(manifest.version, currentVersion)) {
      if (waitingWorker) activateWaitingSilently(waitingWorker);
      return;
    }
    handleDiscoveredVersion(manifest.version);
  };

  const watchInstallingWorker = (worker: ServiceWorker | null): void => {
    if (!worker) return;
    worker.addEventListener('statechange', () => {
      if (worker.state === 'installed' && navigator.serviceWorker.controller) {
        void handleUpdateCandidate(worker);
      }
    });
  };

  const checkWebUpdate = async (manual = false): Promise<void> => {
    const now = Date.now();
    const minInterval = manual ? MANUAL_CHECK_THROTTLE_MS : CHECK_THROTTLE_MS;
    if (now - lastCheckAt < minInterval) return;
    lastCheckAt = now;

    try {
      if (registration) {
        await registration.update();
        if (registration.waiting) {
          await handleUpdateCandidate(registration.waiting);
          return;
        }
      }
      if (!registration) {
        await handleUpdateCandidate(null);
      }
    } catch {
      // Offline or transient network failure — current game keeps running smoothly
    }
  };

  const checkNativeUpdate = async (manual = false): Promise<void> => {
    if (!otaAdapter) return;
    const now = Date.now();
    const minInterval = manual ? MANUAL_CHECK_THROTTLE_MS : CHECK_THROTTLE_MS;
    if (now - lastCheckAt < minInterval) return;
    lastCheckAt = now;

    try {
      const nextVer = await otaAdapter.checkForUpdate(currentVersion);
      if (nextVer) {
        handleDiscoveredVersion(nextVer);
      }
    } catch {
      // Never interrupt gameplay on OTA check error
    }
  };

  return {
    start(): void {
      if (started) return;
      started = true;

      if (isNative) {
        if (!otaAdapter) return;
        void otaAdapter.notifyAppReady().catch(() => {});
        void checkNativeUpdate(false);
        document.addEventListener('visibilitychange', () => {
          if (document.visibilityState === 'visible') void checkNativeUpdate(false);
        });
        window.addEventListener('online', () => {
          void checkNativeUpdate(false);
        });
        pollTimer = window.setInterval(() => {
          if (document.visibilityState === 'visible') void checkNativeUpdate(false);
        }, PERIODIC_CHECK_MS);
        return;
      }

      if (import.meta.env.MODE === 'development' || typeof navigator === 'undefined' || !('serviceWorker' in navigator)) {
        return;
      }

      navigator.serviceWorker.addEventListener('controllerchange', () => {
        if (!reloadArmed || reloading) return;
        reloading = true;
        window.location.reload();
      });

      void navigator.serviceWorker
        .register('./sw.js', { updateViaCache: 'none' })
        .then((reg) => {
          registration = reg;
          if (reg.waiting && navigator.serviceWorker.controller) {
            void handleUpdateCandidate(reg.waiting);
          } else {
            void checkWebUpdate(false);
          }
          reg.addEventListener('updatefound', () => {
            watchInstallingWorker(reg.installing);
          });
        })
        .catch(() => {
          // Graceful no-op if SW registration is blocked (e.g., restricted browser mode)
        });

      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') void checkWebUpdate(false);
      });
      window.addEventListener('online', () => {
        void checkWebUpdate(false);
      });
      window.addEventListener('pageshow', (e) => {
        if ((e as PageTransitionEvent).persisted) void checkWebUpdate(false);
      });
      pollTimer = window.setInterval(() => {
        if (document.visibilityState === 'visible') void checkWebUpdate(false);
      }, PERIODIC_CHECK_MS);
    },

    async checkNow(): Promise<void> {
      if (isNative) {
        await checkNativeUpdate(true);
      } else {
        await checkWebUpdate(true);
      }
    },

    isUpdateReady(): boolean {
      return updateReady;
    },

    getPendingVersion(): string | null {
      return pendingVersion;
    },

    applyUpdate,
  };
}
