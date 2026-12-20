import { describe, expect, it } from 'vitest';
import { generateBalancedTray } from '../src/core/balance';
import { canFitAnywhere, createEmptyGrid } from '../src/core/rules';
import { GRID_SIZE } from '../src/core/constants';

describe('balance', () => {
  it('generates 3 distinct-color pieces on an empty board', () => {
    let id = 1;
    const hand = generateBalancedTray({
      grid: createEmptyGrid(),
      score: 0,
      makePieceId: () => id++,
    });
    expect(hand).toHaveLength(3);
    const colors = new Set(hand.map((p) => p.color));
    expect(colors.size).toBe(3);
    expect(hand.every((p) => canFitAnywhere(p.matrix, createEmptyGrid()))).toBe(true);
  });

  it('rescues crowded boards with at least one placeable piece when possible', () => {
    const grid = createEmptyGrid();
    for (let r = 0; r < GRID_SIZE; r++) {
      for (let c = 0; c < GRID_SIZE; c++) {
        grid[r][c] = (r + c) % 5;
      }
    }
    // Leave exactly two isolated empty cells
    grid[0][0] = null;
    grid[7][7] = null;
    let id = 10;
    const hand = generateBalancedTray({
      grid,
      score: 200,
      makePieceId: () => id++,
    });
    expect(hand).toHaveLength(3);
    expect(hand.some((p) => canFitAnywhere(p.matrix, grid))).toBe(true);
  });
});
