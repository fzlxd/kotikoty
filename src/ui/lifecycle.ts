import type { AudioManager } from '../engine/audio';
import type { FxManager } from '../engine/fx';
import type { GameTimers } from '../engine/gameTimers';
import { pauseDialog } from './elements';

const resumeBtn = document.getElementById('resume-btn')!;

export function bindLifecycle(
  audio: AudioManager, fx: FxManager, gameTimers: GameTimers,
  cancelInput: () => void, syncScore: () => void,
) {
  let splashReady = false;

  // Block Safari pinch zoom, multi-touch zoom, and double-tap zoom across non-input surfaces
  const preventZoomGesture = (e: Event): void => {
    e.preventDefault();
  };
  document.addEventListener('gesturestart', preventZoomGesture, { passive: false });
  document.addEventListener('gesturechange', preventZoomGesture, { passive: false });
  document.addEventListener('gestureend', preventZoomGesture, { passive: false });
  document.addEventListener('touchstart', (e: TouchEvent) => {
    if (e.touches.length > 1) {
      e.preventDefault();
      cancelInput();
    }
  }, { passive: false });
  document.addEventListener('touchmove', (e: TouchEvent) => {
    if (e.touches.length > 1) e.preventDefault();
  }, { passive: false });
  let lastNonInteractiveTouchEnd = 0;
  document.addEventListener('touchend', (e: TouchEvent) => {
    const target = e.target as Element | null;
    if (target && target.closest('button, input, label, a, [role="switch"], [role="radio"], .cell, .tray-piece')) {
      lastNonInteractiveTouchEnd = 0;
      return;
    }
    const now = performance.now();
    if (now - lastNonInteractiveTouchEnd <= 320) {
      e.preventDefault();
      lastNonInteractiveTouchEnd = 0;
      return;
    }
    lastNonInteractiveTouchEnd = now;
  }, { passive: false });
  document.addEventListener('dblclick', (e: MouseEvent) => {
    if (!(e.target instanceof HTMLInputElement)) e.preventDefault();
  }, { passive: false });

  function pauseForBackground(): void {
    audio.suspendForBackground();
    cancelInput();
    fx.clearTrails();
    if (!splashReady || pauseDialog.open) return;
    gameTimers.pause();
    fx.setPaused(true);
    syncScore();
    document.body.classList.add('is-paused');
    pauseDialog.showModal();
  }

  function onForeground(): void {
    if (document.hidden) return;
    if (!splashReady) audio.clearBackgroundState();
    if (pauseDialog.open) resumeBtn.focus({ preventScroll: true });
  }

  window.addEventListener('blur', pauseForBackground);
  window.addEventListener('pagehide', pauseForBackground);
  document.addEventListener('freeze', pauseForBackground);
  window.addEventListener('focus', onForeground);
  window.addEventListener('pageshow', onForeground);
  document.addEventListener('resume', onForeground);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) pauseForBackground();
    else onForeground();
  });

  pauseDialog.addEventListener('cancel', (event) => event.preventDefault());
  resumeBtn.addEventListener('click', () => {
    if (!pauseDialog.open || document.hidden) return;
    pauseDialog.close();
    document.body.classList.remove('is-paused');
    audio.resumeFromBackground({ fromGesture: true });
    fx.setPaused(false);
    gameTimers.resume();
  });

  return function startFromGesture() {
    splashReady = true;
    audio.unlockFromGesture();
  };
}
