import { CAT_PALETTES, GRID_SIZE } from './constants';
import type { Grid } from '../types/game';

// One pair of stages per portrait. The same formation returns with a collection goal.
const PATTERNS = [
  [0b11000011, 0b11100111],
  [0b10000001, 0b11000011, 0b01100110],
  [0b00111100, 0b01000010, 0b11011011],
  [0b10000001, 0b10100101, 0b00111100, 0b11100111],
  [0b01000010, 0b11100111, 0b10011001, 0b01111110],
];

export const LEVEL_COUNT = PATTERNS.length * 2;

export function levelGoal(level: number) {
  const pair = Math.floor((level - 1) / 2);
  const cat = level % 2 === 0 ? pair : null;
  return { level, cat, target: cat === null ? 120 + pair * 90 : 6 + pair * 3, progress: 0 };
}

export function startLevel(grid: Grid, level: number) {
  const pair = Math.floor((level - 1) / 2);
  const pattern = PATTERNS[pair];
  pattern.forEach((mask, i) => {
    const row = grid[GRID_SIZE - pattern.length + i];
    for (let c = 0; c < GRID_SIZE; c++) {
      if (mask & (1 << c)) row[c] = (pair + i + c) % CAT_PALETTES.length;
    }
  });
  return levelGoal(level);
}
