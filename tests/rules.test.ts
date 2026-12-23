import { describe, expect, it } from 'vitest';
import {
  applyMatrixToGrid,
  calculateMoveScoring,
  canFitAnywhere,
  canPlace,
  computeClearGroups,
  createEmptyGrid,
  findTapPlacement,
  getFullLines,
  resolveCelebration,
} from '../src/core/rules';
import { ALL_CLEAR_BONUS, GRID_SIZE, SHAPES } from '../src/core/constants';

describe('rules', () => {
  it('covers all 39 shapes at every origin, including internal gaps and the last row/column', () => {
    expect(new Set(SHAPES.map(s => JSON.stringify(s.matrix))).size).toBe(39);
    const grid = createEmptyGrid();
    for (const { matrix } of SHAPES) {
      for (let r = -1; r <= GRID_SIZE; r++) for (let c = -1; c <= GRID_SIZE; c++) {
        const inside = r >= 0 && c >= 0 && r + matrix.length <= GRID_SIZE && c + matrix[0].length <= GRID_SIZE;
        expect(canPlace(matrix, r, c, grid)).toBe(inside);
        if (!inside) continue;
        matrix.forEach((row, dr) => row.forEach((filled, dc) => {
          grid[r + dr][c + dc] = 0;
          expect(canPlace(matrix, r, c, grid)).toBe(!filled);
          grid[r + dr][c + dc] = null;
        }));
      }
    }
  });

  it('validates piece bounds and overlap', () => {
    const grid = createEmptyGrid();
    const sq = [[1, 1], [1, 1]];
    expect(canPlace(sq, 0, 0, grid)).toBe(true);
    expect(canPlace(sq, GRID_SIZE - 1, 0, grid)).toBe(false);
    grid[0][0] = 2;
    expect(canPlace(sq, 0, 0, grid)).toBe(false);
    expect(canPlace(sq, 0, 1, grid)).toBe(true);
  });

  it('rejects occupied taps even when the piece could fit next to the cell or around it', () => {
    const grid = createEmptyGrid();
    grid[3][3] = 0;
    expect(findTapPlacement([[1]], grid, 3, 3)).toBeNull();
    expect(findTapPlacement([[1, 0], [1, 1]], grid, 3.2, 2.8)).toBeNull();
  });

  it('only accepts placements covering the tapped cell, including edges and shape gaps', () => {
    const grid = createEmptyGrid();
    const corner = [[0, 1], [1, 1]];
    expect(findTapPlacement(corner, grid, 0, 0)).toBeNull();
    expect(findTapPlacement(corner, grid, 7, 7)).toEqual({ r: 6, c: 6 });
    expect(findTapPlacement([[1, 1]], grid, 2, 3.2)).toEqual({ r: 2, c: 3 });
    grid[2][4] = 1;
    expect(findTapPlacement([[1, 1]], grid, 2, 3.2)).toEqual({ r: 2, c: 2 });
    grid[2][2] = 2;
    expect(findTapPlacement([[1, 1]], grid, 2, 3.2)).toBeNull();
  });

  it('detects full row, column, and cross clear groups', () => {
    const grid = createEmptyGrid();
    for (let c = 0; c < GRID_SIZE; c++) grid[2][c] = 1;
    for (let r = 0; r < GRID_SIZE; r++) grid[r][5] = 3;
    const full = getFullLines(grid);
    expect(full.rows).toEqual([2]);
    expect(full.cols).toEqual([5]);

    const groups = computeClearGroups(full.rows, full.cols);
    expect(groups).toHaveLength(1);
    expect(groups[0].centerR).toBe(2);
    expect(groups[0].centerC).toBe(5);
    expect(groups[0].cells).toHaveLength(GRID_SIZE * 2 - 1);
  });

  it('computes separate groups for non-adjacent rows', () => {
    const groups = computeClearGroups([0, 6], []);
    expect(groups).toHaveLength(2);
    expect(groups[0].centerR).toBe(0);
    expect(groups[1].centerR).toBe(6);
  });

  it('scores placements, multi-clears, combos, and all-clears accurately', () => {
    expect(calculateMoveScoring({ placedCount: 4, linesCleared: 0, combo: 3 }).totalDelta).toBe(4);
    const doubleCombo = calculateMoveScoring({ placedCount: 3, linesCleared: 2, combo: 2 });
    expect(doubleCombo.lineBonus).toBe(80);
    expect(doubleCombo.totalDelta).toBe(83);
    const allClear = calculateMoveScoring({ placedCount: 1, linesCleared: 1, combo: 1, isAllClear: true });
    expect(allClear.allClearBonus).toBe(ALL_CLEAR_BONUS);
    expect(allClear.totalDelta).toBe(1 + 10 + ALL_CLEAR_BONUS);
  });

  it('resolves celebratory banners for lines and combos', () => {
    expect(resolveCelebration({ linesCleared: 1, combo: 1, singleWordIdx: 0 }).banner).toBeNull();
    expect(resolveCelebration({ linesCleared: 2, combo: 1 }).banner?.title).toBe('Круто!');
    expect(resolveCelebration({ linesCleared: 1, combo: 2 }).banner?.title).toBe('Мурр-классно!');
    expect(resolveCelebration({ linesCleared: 3, combo: 1 }).banner?.title).toBe('Мяутильно!');
    expect(resolveCelebration({ linesCleared: 4, combo: 1 }).banner?.title).toBe('Мяувосхитительно!');
    expect(resolveCelebration({ linesCleared: 1, combo: 8 }).banner?.title).toBe('Котолегенда!');
  });

  it('applies matrix and clears completed line', () => {
    const grid = createEmptyGrid();
    for (let c = 0; c < GRID_SIZE - 1; c++) grid[0][c] = 0;
    expect(canFitAnywhere([[1]], grid)).toBe(true);
    const cleared = applyMatrixToGrid(grid, [[1]], 0, GRID_SIZE - 1, 4);
    expect(cleared).toBe(1);
    expect(grid[0].every((v) => v === null)).toBe(true);
  });
});
