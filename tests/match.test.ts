import { describe, expect, it } from 'vitest';
import { createMatch } from '../src/core/match';
import { ALL_CLEAR_BONUS, COMBO_GRACE_MOVES } from '../src/core/constants';
import type { ShapeMatrix } from '../src/types/game';

function fixedMatch(matrix: ShapeMatrix = [[1, 1, 1, 1]]) {
  return createMatch(({ makePieceId }) => [0, 1, 2].map((color) => ({
    id: makePieceId(), matrix, color, rows: matrix.length, cols: matrix[0].length,
  })));
}

describe('match transitions', () => {
  it('only spends grace on accepted moves and ends a streak on the third miss', () => {
    const m = fixedMatch();
    for (let i = 0; i < 4; i++) m.settle(m.place(i % 3, 0, (i % 2) * 4)!);
    expect(m.combo).toBe(2);
    for (let i = 0; i < 3; i++) {
      const slot = (i + 1) % 3;
      const stats = m.stats;
      expect(m.place(slot, 0, i ? 0 : -1)).toBeNull();
      expect(m.stats).toEqual(stats);
      expect(m.comboGrace).toBe(3 - i);
      expect(m.combo).toBe(2);
      m.settle(m.place(slot, i, 0)!);
    }
    expect(m.comboGrace).toBe(0);
    expect(m.combo).toBe(0);
  });

  it('distinguishes a first accepted slide from a rejected one even at zero points', () => {
    const m = fixedMatch();
    m.reset('shelves');
    expect(m.slide(7, 0, 1)).toBe(false);
    expect(m.started).toBe(false);
    expect(m.slide(7, 2, 1)).toBe(true);
    expect(m.started).toBe(true);
    expect(m.stats.totalScore).toBe(0);
    m.reset();
    expect(m.started).toBe(false);
  });

  it('rejects invalid coordinates, overlaps and repeat input without changing the score', () => {
    const m = fixedMatch();
    for (const n of [NaN, Infinity, -1, 0.5, 9]) {
      expect(m.place(0, n, 0)).toBeNull();
      expect(m.place(0, 0, n)).toBeNull();
      expect(m.place(n, 0, 0)).toBeNull();
    }
    const move = m.place(0, 0, 0)!;
    expect(m.place(1, 0, 4)).toBeNull();
    m.settle(move);
    expect(m.place(1, 0, 0)).toBeNull();
    expect(m.place(0, 1, 0)).toBeNull();
    expect(m.stats.totalScore).toBe(4);
  });

  it('settles each clear once and carries combo across a refill', () => {
    const m = fixedMatch();
    m.settle(m.place(0, 0, 0)!);
    const clear = m.place(1, 0, 4)!;
    expect(m.canPlay).toBe(false);
    expect(m.grid[0].every((v) => v !== null)).toBe(true);
    const score = m.stats.totalScore;
    expect(m.settle(clear)?.allClear).toBe(true);
    expect(m.settle(clear)).toBeNull();
    expect(m.stats.totalScore).toBe(score + ALL_CLEAR_BONUS);
    expect(m.settle(m.place(2, 1, 0)!)?.refilled).toBe(true);
    expect(m.comboGrace).toBe(COMBO_GRACE_MOVES - 1);
    m.settle(m.place(0, 1, 4)!);
    expect(m.stats).toMatchObject({ maxCombo: 2, allClears: 2, linesCleared: 2 });
  });

  it('ignores a stale animation after restart even during a new pending move', () => {
    const m = fixedMatch();
    m.settle(m.place(0, 0, 0)!);
    const old = m.place(1, 0, 4)!;
    m.reset();
    const next = m.place(0, 0, 0)!;
    expect(m.settle(old)).toBeNull();
    expect(m.grid[0][0]).toBe(0);
    expect(m.canPlay).toBe(false);
    expect(m.settle(next)?.allClear).toBe(false);
    expect(m.stats.totalScore).toBe(4);
  });

  it('ends when none of the remaining pieces fits and can start again', () => {
    const m = fixedMatch(Array.from({ length: 3 }, () => [1, 1, 1]));
    for (const [slot, r, c] of [[0, 0, 0], [1, 5, 5], [2, 5, 0], [0, 0, 5]]) {
      expect(m.canPlay).toBe(true);
      m.settle(m.place(slot, r, c)!);
    }
    expect(m.gameOver).toBe(true);
    expect(m.stats.totalScore).toBe(36);
    m.reset();
    expect(m.canPlay).toBe(true);
    expect(m.stats.totalScore).toBe(0);
    expect(m.grid.flat().every((v) => v === null)).toBe(true);
  });
});
