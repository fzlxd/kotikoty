import { CAT_PALETTES, GRID_SIZE } from './constants';
import type { Grid } from '../types/game';

// Neighbouring cats of the same colour travel together, even over a partial gap.
export function family(row: Grid[number], col: number) {
  const color = row[col];
  let left = col, right = col;
  while (left > 0 && row[left - 1] === color) left--;
  while (right < GRID_SIZE - 1 && row[right + 1] === color) right++;
  let min = left, max = right;
  while (row[min - 1] === null) min--;
  while (row[max + 1] === null) max++;
  return { left, right, min: min - left, max: max - right, color };
}

export function slideFamily(grid: Grid, r: number, c: number, delta: number): boolean {
  const row = grid[r];
  if (row?.[c] == null || !Number.isInteger(delta) || !delta) return false;
  const { left, right, min, max, color } = family(row, c);
  if (delta < min || delta > max) return false;
  row.fill(null, left, right + 1);
  row.fill(color, left + delta, right + delta + 1);
  return true;
}

export function dropFamilies(grid: Grid) {
  const falls = [];
  for (let r = GRID_SIZE - 2; r >= 0; r--) {
    for (let c = 0; c < GRID_SIZE; c++) {
      if (grid[r][c] === null) continue;
      const { right, color } = family(grid[r], c);
      let dest = r;
      while (grid[dest + 1]?.slice(c, right + 1).every(v => v === null)) dest++;
      if (dest !== r) {
        grid[r].fill(null, c, right + 1);
        grid[dest].fill(color, c, right + 1);
        falls.push({ r: dest, left: c, right, distance: dest - r });
      }
      c = right;
    }
  }
  return falls;
}

export function nextShelf(): Grid[number] {
  const gap = Math.floor(Math.random() * GRID_SIZE);
  const start = Math.floor(Math.random() * CAT_PALETTES.length);
  return Array.from({ length: GRID_SIZE }, (_, c) =>
    c === gap || c === (gap + 3) % GRID_SIZE ? null : (start + Math.floor(c / 2)) % CAT_PALETTES.length);
}
