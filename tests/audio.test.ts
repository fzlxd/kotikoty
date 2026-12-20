import { describe, expect, it } from 'vitest';
import { sliderToGain } from '../src/engine/audio';

const toDb = (gain: number) => (gain <= 0 ? -Infinity : 20 * Math.log10(gain));

describe('audio volume curve', () => {
  it('matches min (0%), low (1%), mid (50%), and max (100%) identically', () => {
    expect(sliderToGain(0)).toBe(0);
    expect(toDb(sliderToGain(0))).toBe(-Infinity);

    expect(toDb(sliderToGain(0.01))).toBeCloseTo(-60, 2);
    expect(toDb(sliderToGain(0.5))).toBeCloseTo(-9.03, 2);

    expect(sliderToGain(1)).toBe(1);
    expect(toDb(sliderToGain(1))).toBeCloseTo(0, 5);
  });

  it('clamps out-of-range and non-finite inputs safely', () => {
    expect(sliderToGain(-1)).toBe(0);
    expect(sliderToGain(2)).toBe(1);
    expect(sliderToGain(Number.NaN)).toBe(0);
    expect(sliderToGain(Number.POSITIVE_INFINITY)).toBe(0);
  });
});
