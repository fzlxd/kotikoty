import { expect, it } from 'vitest';
import { createEffectBudget, effectScale } from '../src/engine/effectBudget';

it('reduces particle density only after sustained pressure and then recovers', () => {
  const budget = createEffectBudget(8);
  const initial = budget.limit;
  budget.observe(5000);
  budget.observe(40);
  expect(budget.limit).toBe(initial);
  for (let i = 0; i < 10; i++) budget.observe(33.3);
  expect(budget.limit).toBeLessThan(initial);
  expect(budget.trailSpacing).toBe(2);
  for (let i = 0; i < 60; i++) budget.observe(16.7);
  expect(budget.limit).toBe(initial);
  expect(budget.trailSpacing).toBe(1);
});

it('bounds fullscreen decoration memory at large sizes and never upscales 1x', () => {
  for (const [cores, limit] of [[4, 1e6], [12, 2.5e6]]) {
    const scale = effectScale(3840, 2160, 3, cores);
    expect(scale ** 2 * 3840 * 2160).toBeCloseTo(limit);
    expect(effectScale(375, 640, 1, cores)).toBe(1);
  }
});
