import { MAX_BUBBLES } from '../core/constants';

// Reduce decoration only after sustained missed frames. Hysteresis prevents
// brief navigation/GC stalls from permanently lowering the effect density.
export function createEffectBudget(cores: number) {
  const ceiling = cores <= 4 ? Math.min(MAX_BUBBLES, 80) : MAX_BUBBLES;
  let pressure = 0;
  let reduced = false;
  return {
    observe(ms: number) {
      if (ms <= 0 || ms > 250) return;
      pressure = Math.max(0, Math.min(60, pressure + (ms > 25 ? 8 : -1)));
      if (pressure >= 48) reduced = true;
      if (pressure === 0) reduced = false;
    },
    get limit() { return reduced ? Math.min(40, ceiling) : ceiling; },
    get trailSpacing() { return reduced ? 2 : 1; },
  };
}

// Cap backing-store memory for full-window decoration on HiDPI monitors.
// The board, text, touch coordinates and cat sprites stay at native resolution.
export function effectScale(width: number, height: number, dpr: number, cores: number): number {
  const pixels = cores <= 4 ? 1_000_000 : 2_500_000;
  return Math.min(dpr, cores <= 4 ? 1.5 : 2, Math.sqrt(pixels / (width * height)));
}
