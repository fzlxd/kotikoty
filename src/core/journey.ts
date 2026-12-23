import { TILE_NAMES, GRID_SIZE } from './constants.js';
import type { Grid } from '../types/game.js';

// Each pair shares a starting footprint. Columns are circle, triangle, square, diamond, star.
const PATTERNS = [
  [0b11000011, 0b10000001],
  [0b10000001, 0b11000011, 0b01100110],
  [0b11000011, 0b10000001, 0b00111100],
  [0b10000001, 0b01100110, 0b11000011, 0b11100111],
  [0b01000010, 0b11000011, 0b10011001, 0b01111110],
];
const TARGETS = [
  [4, 0, 0, 0, 0],
  [5, 4, 0, 0, 0],
  [0, 6, 5, 0, 0],
  [0, 0, 6, 6, 0],
  [0, 0, 0, 7, 6],
  [5, 5, 0, 0, 5],
  [6, 0, 6, 5, 0],
  [0, 6, 7, 0, 6],
  [7, 0, 0, 7, 7],
  [0, 8, 8, 0, 8],
];

export const LEVEL_COUNT = TARGETS.length;

export function startLevel(grid: Grid, level: number) {
  const pattern = PATTERNS[Math.floor((level - 1) / 2)];
  const goals = TARGETS[level - 1].flatMap((target, color) => target ? [{ color, target, progress: 0 }] : []);
  pattern.forEach((mask, i) => {
    const row = grid[GRID_SIZE - pattern.length + i];
    for (let c = 0; c < GRID_SIZE; c++) {
      if (mask & (1 << c)) row[c] = (level - 1 + i + c) % TILE_NAMES.length;
    }
  });
  return { level, goals };
}
