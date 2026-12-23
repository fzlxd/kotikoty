import { describe, expect, it } from 'vitest';
import { SHAPES } from '../src/core/constants';
import { LEVEL_COUNT } from '../src/core/journey';
import { createMatch } from '../src/core/match';
import { createEmptyGrid, getFullLines } from '../src/core/rules';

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
    expect(m.checkpoint()).toBeNull();
    m.settle(move);
    const saved = m.checkpoint()!;
    expect(saved).toMatchObject({ progress: [4, 4], combo: 1, grace: 3, stats: { totalScore: 18 } });
    m.reset('journey', 2, saved);
    expect(m.checkpoint()).toEqual(saved);
    expect(m.rankedCombo).toBe(0);
    m.reset('journey', 1, saved);
    expect(m.started).toBe(false);
    m.reset('classic', 0, saved);
    expect(m.stats.totalScore).toBe(0);
    expect(m.grid).toEqual(createEmptyGrid());
    m.settle(m.place(0, 0, 0)!);
    expect(m.checkpoint()).toBeNull();
  });

  it('rejects invalid colours, incomplete grids, invalid hands and inconsistent progress', () => {
    const m = bars();
    m.reset('journey', 2);
    m.settle(m.place(1, 1, 1)!);
    const saved = m.checkpoint()!;
    for (const patch of [{ hand: [[777, 0], null, null] }, { hand: [null, null, null] },
      { grid: [] }, { grid: saved.grid.map(row => row.map(() => -1)) }, { stats: null },
      { progress: 5 }, { progress: [5] }, { progress: [5, 4] }, { progress: [6, 0] },
      { progress: [-1, 2] }, { grace: 7 }, { combo: 100 }]) {
      m.reset('journey', 2, JSON.parse(JSON.stringify({ ...saved, ...patch })));
      expect(m.started).toBe(false);
      expect(m.tray).toHaveLength(3);
    }
  });
});

describe('journey', () => {
  it('can finish all ten levels, keeps colours distinct and offers each unfinished target', () => {
    const m = bars();
    for (let level = 1; level <= LEVEL_COUNT; level++) {
      m.reset('journey', level);
      const start = structuredClone(m.grid);
      expect(getFullLines(start)).toEqual({ rows: [], cols: [] });
      const { goals } = m.goal!;
      for (let i = 0; i < 50 && !m.gameOver; i++) {
        if (i % 3 === 0) {
          const colors = new Set(m.tray.map(p => p!.color));
          expect(colors.size).toBe(3);
          for (const g of goals) if (g.progress < g.target) expect(colors.has(g.color)).toBe(true);
        }
        m.settle(m.place(i % 3, 0, i % 2 ? 4 : 0)!);
        if (!i) expect(goals.every(g => g.progress === 0)).toBe(true);
      }
      expect(m.won()).toBe(true);
      expect(goals.every(g => g.progress === g.target)).toBe(true);
      expect(m.rankedCombo).toBe(0);
      m.reset('journey', level);
      expect(m.grid).toEqual(start);
    }
  });

  it('counts intersections once, caps each goal and requires all targets', () => {
    const m = bars();
    m.reset('journey', 2);
    m.grid[0].fill(1, 4);
    for (const row of m.grid.slice(1)) row[0] = 1;
    const move = m.place(0, 0, 0)!;
    expect(move.lines).toBe(2);
    const progress = () => m.goal!.goals.map(g => g.progress);
    expect(progress()).toEqual([0, 0]);
    m.settle(move);
    expect(m.settle(move)).toBeNull();
    expect(progress()).toEqual([4, 4]);
    expect(m.won()).toBe(false);
    m.grid[0].fill(0, 4);
    m.settle(m.place(1, 0, 0)!);
    expect(m.won()).toBe(true);
    expect(m.checkpoint()).toBeNull();
  });
});
