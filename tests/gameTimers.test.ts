import { afterEach, expect, it, vi } from 'vitest';
import { GameTimers } from '../src/engine/gameTimers';

afterEach(() => { vi.useRealTimers(); });

it('keeps clear and refill delays across repeated background events', () => {
  vi.useFakeTimers();
  const timers = new GameTimers();
  const calls: string[] = [];
  timers.schedule(() => calls.push('points'), 205);
  timers.schedule(() => {
    calls.push('clear');
    timers.schedule(() => calls.push('refill'), 65);
  }, 480);
  vi.advanceTimersByTime(180);
  timers.pause();
  vi.advanceTimersByTime(1000);
  timers.pause();
  vi.advanceTimersByTime(60000);
  expect(calls).toEqual([]);
  timers.resume();
  timers.resume();
  vi.advanceTimersByTime(25);
  expect(calls).toEqual(['points']);
  vi.advanceTimersByTime(274);
  expect(calls).toEqual(['points']);
  vi.advanceTimersByTime(66);
  expect(calls).toEqual(['points', 'clear', 'refill']);
});

it('cancels the old match on restart, including work queued while paused', () => {
  vi.useFakeTimers();
  const timers = new GameTimers();
  const callback = vi.fn();
  timers.schedule(callback, 260);
  timers.pause();
  timers.schedule(callback, 100);
  timers.clear();
  timers.resume();
  vi.runAllTimers();
  expect(callback).not.toHaveBeenCalled();
});

it('only advances the sprint clock after both the modal and background holds are lifted', () => {
  vi.useFakeTimers();
  const timers = new GameTimers();
  const start = timers.now();
  const callback = vi.fn();
  timers.schedule(callback, 1000);
  vi.advanceTimersByTime(900);
  timers.pause('modal');
  vi.advanceTimersByTime(20_000);
  timers.pause();
  timers.resume();
  vi.advanceTimersByTime(30_000);
  expect(timers.now() - start).toBe(900);
  timers.resume('modal');
  vi.advanceTimersByTime(100);
  expect(callback).toHaveBeenCalledOnce();
  expect(timers.now() - start).toBe(1000);
});
