import { describe, expect, it } from 'vitest';
import { SHAPES } from '../src/core/constants';
import { LEVEL_COUNT } from '../src/core/journey';
import { createMatch } from '../src/core/match';
import { createEmptyGrid, getFullLines } from '../src/core/rules';
import { dropFamilies, slideFamily } from '../src/core/shelves';

function bars() {
  const { matrix } = SHAPES.find(s => s.matrix.length === 1 && s.matrix[0].length === 4)!;
  return createMatch(({ makePieceId }) => [0, 1, 2].map(color => ({
    id: makePieceId(), matrix, color, rows: 1, cols: 4,
  })));
}

describe('checkpoint isolation', () => {
  it('restores a settled goal, combo and hand only for the matching level', () => {
    const m = bars();
    m.reset('journey', 2);
    m.settle(m.place(0, 0, 0)!);
    const move = m.place(1, 0, 4)!;
    expect(m.checkpoint(0, true)).toBeNull();
    m.settle(move);
    const saved = m.checkpoint(0, true)!;
    expect(saved).toMatchObject({ progress: 4, combo: 1, grace: 3, stats: { totalScore: 18 } });
    m.reset('journey', 2, saved);
    expect(m.checkpoint(0, true)).toEqual(saved);
    expect(m.rankedCombo).toBe(0);
    m.reset('journey', 1, saved);
    expect(m.started).toBe(false);
    m.reset('classic', 0, saved);
    expect(m.stats.totalScore).toBe(0);
    expect(m.grid).toEqual(createEmptyGrid());
    m.settle(m.place(0, 0, 0)!);
    expect(m.checkpoint(0, false)).toBeNull();
  });

  it('rejects invalid colours, incomplete grids, invalid hands and expired clocks', () => {
    const m = bars();
    m.reset('sprint');
    m.settle(m.place(1, 1, 1)!);
    const saved = m.checkpoint(145680, false)!;
    for (const patch of [{ hand: [[777, 0], null, null] }, { hand: [null, null, null] },
      { grid: [] }, { grid: saved.grid.map(row => row.map(() => -1)) }, { stats: null },
      { remaining: 0 }, { remaining: 300001 }, { grace: 7 }, { combo: 100 }]) {
      m.reset('sprint', 0, JSON.parse(JSON.stringify({ ...saved, ...patch })));
      expect(m.started).toBe(false);
      expect(m.tray).toHaveLength(3);
    }
    m.reset('sprint', 0, saved);
    expect(m.checkpoint(145680, false)).toEqual(saved);
    m.expire();
    expect(m.checkpoint(0, false)).toBeNull();
  });

  it('saves the next shelf even after a zero-point slide, never during a fall', () => {
    const m = bars();
    m.reset('shelves');
    expect(m.slide(7, 2, 1)).toBe(true);
    expect(m.checkpoint(0, false)).toBeNull();
    while (m.advanceShelf()) { /* drain falls */ }
    const saved = m.checkpoint(0, false)!;
    expect(saved.stats.totalScore).toBe(0);
    m.reset('shelves', 0, saved);
    expect(m.started).toBe(true);
    expect(m.checkpoint(0, false)).toEqual(saved);
  });
});

describe('sprint', () => {
  it('settles the last legal move before showing the result, once only', () => {
    const m = bars();
    m.reset('sprint');
    m.settle(m.place(0, 0, 0)!);
    const move = m.place(1, 0, 4)!;
    m.expire();
    expect(m.gameOver).toBe(false);
    expect(m.canPlay).toBe(false);
    expect(m.settle(move)?.allClear).toBe(true);
    expect(m.gameOver).toBe(true);
    expect(m.stats.totalScore).toBe(378);
    expect(m.rankedCombo).toBe(0);
    expect(m.settle(move)).toBeNull();
    m.reset();
    m.expire();
    expect(m.expired).toBe(false);
    expect(m.canPlay).toBe(true);
  });

  it('stops input on expiry and discards a pending placement on a mode change', () => {
    const m = bars();
    m.reset('sprint');
    m.expire();
    expect(m.place(0, 0, 0)).toBeNull();
    m.reset('journey');
    const move = m.place(0, 0, 0)!;
    m.reset('shelves');
    expect(m.settle(move)).toBeNull();
    expect(m.goal).toBeNull();
    expect(m.tray).toHaveLength(0);
  });
});

describe('journey', () => {
  it('can finish all ten goals by valid moves and replay the starting formations', () => {
    const m = bars();
    for (let level = 1; level <= LEVEL_COUNT; level++) {
      m.reset('journey', level);
      const start = structuredClone(m.grid);
      expect(getFullLines(start)).toEqual({ rows: [], cols: [] });
      const { target, cat } = m.goal!;
      for (let i = 0; i < 50 && !m.gameOver; i++) {
        if (cat !== null && i % 3 === 0) expect(m.tray.some(p => p?.color === cat)).toBe(true);
        const move = m.place(i % 3, 0, i % 2 ? 4 : 0)!;
        m.settle(move);
        if (!i && cat !== null) expect(m.goal!.progress).toBe(0);
      }
      expect(m.won()).toBe(true);
      expect(m.goal!.progress).toBe(target);
      expect(m.rankedCombo).toBe(0);
      m.reset('journey', level);
      expect(m.grid).toEqual(start);
    }
  });

  it('counts the intersection once and only after the matching clear', () => {
    const m = bars();
    m.reset('journey', 2);
    m.grid[0].fill(1, 4);
    for (const row of m.grid.slice(1)) row[0] = 1;
    const move = m.place(0, 0, 0)!;
    expect(move.lines).toBe(2);
    expect(m.goal!.progress).toBe(0);
    m.settle(move);
    m.settle(move);
    expect(m.goal!.progress).toBe(4);
  });
});

describe('shelves', () => {
  it('moves a family as one, does not jump obstacles or fall through partial supports', () => {
    const grid = createEmptyGrid();
    grid[3] = [null, 1, 1, null, null, 2, null, null];
    grid[7][4] = 3;
    expect(slideFamily(grid, 3, 1, 5)).toBe(false);
    expect(slideFamily(grid, 3, 2, -2)).toBe(false);
    expect(slideFamily(grid, 3, 2, 2)).toBe(true);
    dropFamilies(grid);
    expect(grid[6].slice(3, 5)).toEqual([1, 1]);
    expect(grid[7].slice(3, 6)).toEqual([null, 3, 2]);
  });

  it('keeps the forecast on a clear and prevents extra slides during animation', () => {
    const m = bars();
    m.reset('shelves');
    const forecast = m.forecast;
    expect(m.slide(6, 3, 1)).toBe(true);
    expect(m.slide(6, 0, 1)).toBe(false);
    expect(m.advanceShelf()?.falls).toBeDefined();
    const move = m.advanceShelf()!.clear!;
    expect(m.advanceShelf()).toBeNull();
    expect(m.settle(move)?.refilled).toBe(false);
    expect(m.advanceShelf()?.falls).toBeDefined();
    expect(m.advanceShelf()).toBeNull();
    expect(m.forecast).toBe(forecast);
    expect(m.stats.totalScore).toBe(10);
    expect(m.canPlay).toBe(true);
    expect(m.slide(7, 0, 2)).toBe(true);
    expect(m.advanceShelf()?.falls).toBeDefined();
    expect(m.advanceShelf()?.rise).toBe(true);
    expect(m.grid[7]).toBe(forecast);
    expect(m.forecast).not.toBe(forecast);
  });

  it('chains two clears after losing support, refilling an empty field only once', () => {
    const m = bars();
    m.reset('shelves');
    m.grid[7] = [1, 2, 1, 2, 1, 2, 1, null];
    m.grid[6] = [2, 1, 2, 1, null, 1, 3, 3];
    m.grid[5] = [null, null, null, 2, null, null, null, 4];
    expect(m.slide(5, 3, 1)).toBe(true);
    for (let i = 1; i <= 2; i++) {
      expect(m.advanceShelf()?.falls).toBeDefined();
      const clear = m.advanceShelf()!.clear!;
      expect(clear.lines).toBe(1);
      expect(clear.points).toBe(10 * i);
      m.settle(clear);
    }
    expect(m.advanceShelf()?.rise).toBe(true);
    expect(m.advanceShelf()).toBeNull();
    expect(m.stats.maxCombo).toBe(2);
    expect(m.stats.linesCleared).toBe(2);
    expect(m.stats.allClears).toBe(1);
    expect(m.grid.flat().filter(c => c !== null)).toHaveLength(6);
  });

  it('loses on overflow without shifting away an occupied top row', () => {
    const m = bars();
    m.reset('shelves');
    for (const row of m.grid) row[0] = 1;
    expect(m.slide(7, 2, 1)).toBe(true);
    while (m.advanceShelf()) { /* drain falls */ }
    expect(m.gameOver).toBe(true);
    expect(m.grid[0][0]).toBe(1);
  });
});
