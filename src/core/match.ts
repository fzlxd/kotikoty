import type { ClearGroup, GridCoord, TrayPiece } from '../types/game';
import { generateBalancedTray } from './balance';
import { COMBO_GRACE_MOVES } from './constants';
import { createRunLedger } from './integrity';
import { canFitAnywhere, canPlace, computeClearGroups, createEmptyGrid, getFullLines } from './rules';

export interface Placement {
  readonly slot: number;
  readonly cells: GridCoord[];
  readonly groups: ClearGroup[];
  readonly lines: number;
  readonly points: number;
}

// A move has two steps. The UI can animate occupied cells before settling
// the clear. Only the matching placement can advance the board or award a bonus.
export function createMatch(deal = generateBalancedTray) {
  const ledger = createRunLedger();
  const grid = createEmptyGrid();
  const tray: (TrayPiece | null)[] = [];
  let nextId = 1;
  let combo = 0;
  let grace = 0;
  let pending: Placement | null = null;
  let gameOver = false;

  function refill(): void {
    const pieces = deal({ grid, score: ledger.getStats().totalScore, makePieceId: () => nextId++ });
    tray.splice(0, tray.length, ...pieces);
  }

  function reset(): void {
    for (const row of grid) row.fill(null);
    ledger.reset();
    combo = grace = 0;
    gameOver = false;
    pending = null;
    refill();
  }

  function place(slot: number, row: number, col: number): Placement | null {
    if (pending || gameOver || !Number.isInteger(slot)) return null;
    const piece = tray[slot];
    if (!piece || !canPlace(piece.matrix, row, col, grid)) return null;

    const cells: GridCoord[] = [];
    piece.matrix.forEach((line, dr) => line.forEach((filled, dc) => {
      if (!filled) return;
      grid[row + dr][col + dc] = piece.color;
      cells.push({ r: row + dr, c: col + dc });
    }));
    tray[slot] = null;
    ledger.recordPlace(cells.length);
    const { rows, cols } = getFullLines(grid);
    const lines = rows.length + cols.length;
    let points = cells.length;
    if (lines > 0) {
      combo++;
      grace = COMBO_GRACE_MOVES;
      points += ledger.recordClear(lines, combo);
    } else if (grace > 0) {
      grace--;
      if (grace === 0) combo = 0;
    }
    pending = { slot, cells, groups: computeClearGroups(rows, cols), lines, points };
    return pending;
  }

  function settle(move: Placement) {
    if (move !== pending) return null;
    for (const group of move.groups) {
      for (const { r, c } of group.cells) grid[r][c] = null;
    }
    const allClear = move.lines > 0 && grid.every((row) => row.every((cell) => cell === null));
    if (allClear) ledger.recordAllClear();
    const refilled = tray.every((piece) => piece === null);
    if (refilled) refill();
    gameOver = !tray.some((piece) => piece && canFitAnywhere(piece.matrix, grid));
    pending = null;
    return { allClear, refilled };
  }

  reset();
  return {
    grid, tray, reset, place, settle,
    get stats() { return ledger.getStats(); },
    get combo() { return combo; },
    get comboGrace() { return grace; },
    get gameOver() { return gameOver; },
    get canPlay() { return !gameOver && !pending; },
  };
}

export type Match = ReturnType<typeof createMatch>;
