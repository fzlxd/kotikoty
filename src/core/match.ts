import type { ClearGroup, Grid, GridCoord, RunStats, TrayPiece } from '../types/game';
import { generateBalancedTray } from './balance';
import { TILE_NAMES, COMBO_GRACE_MOVES, GRID_SIZE, SHAPES } from './constants';
import { LEVEL_COUNT, startLevel } from './journey';
import { createRunLedger, isValidScoreNumber } from './integrity';
import { canFitAnywhere, canPlace, computeClearGroups, createEmptyGrid, getFullLines } from './rules';

export type Mode = 'classic' | 'journey';

export interface Checkpoint {
  mode: Exclude<Mode, 'classic'>;
  level: number;
  grid: Grid;
  hand: ([number, number] | null)[];
  stats: RunStats;
  progress: number[];
  combo: number;
  grace: number;
}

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
  let started = false;
  let mode: Mode = 'classic';
  let goal: ReturnType<typeof startLevel> | null = null;

  function won() {
    return !!goal && goal.goals.every(item => item.progress === item.target);
  }

  function refill(): void {
    const pieces = deal({ grid, score: ledger.getStats().totalScore, makePieceId: () => nextId++ });
    // Preserve the shape balance and distinct colours while offering every unfinished target.
    const needed = goal?.goals.filter(g => g.progress < g.target).map(g => g.color) ?? [];
    for (const color of needed) {
      if (pieces.some(p => p.color === color)) continue;
      const spare = pieces.find(p => !needed.includes(p.color));
      if (spare) spare.color = color;
    }
    tray.splice(0, tray.length, ...pieces);
  }

  function checkpoint(): Checkpoint | null {
    if (!goal || !started || gameOver || pending) return null;
    return {
      mode: 'journey', level: goal.level, grid: grid.map(row => row.slice()), stats: ledger.getStats(),
      hand: tray.map(p => p && [SHAPES.findIndex(s => s.matrix === p.matrix), p.color]),
      progress: goal.goals.map(g => g.progress), combo, grace,
    };
  }

  function restore(save: Checkpoint): boolean {
    if (!goal || save.mode !== mode || save.level !== goal.level) return false;
    const { grid: cells, stats, hand, progress } = save;
    const validColor = (v: number) => Number.isInteger(v) && !!TILE_NAMES[v];
    const validRow = (row: Grid[number]) => Array.isArray(row) && row.length === GRID_SIZE
      && row.every(v => v === null || validColor(v));
    if (!Array.isArray(cells) || cells.length !== GRID_SIZE || !cells.every(validRow)
      || !stats || ![stats.totalScore, stats.placedCells, stats.linesCleared, stats.allClears, stats.maxCombo,
        save.combo, save.grace].every(isValidScoreNumber)
      || save.grace > COMBO_GRACE_MOVES || save.combo > stats.maxCombo
      || !Array.isArray(progress) || progress.length !== goal.goals.length
      || goal.goals.some((g, i) => !isValidScoreNumber(progress[i]) || progress[i] > g.target)
      || goal.goals.every((g, i) => progress[i] === g.target)
      || !Array.isArray(hand) || hand.length !== 3
      || !hand.every(p => p === null || (Array.isArray(p) && Number.isInteger(p[0])
        && SHAPES[p[0]] && validColor(p[1]))) || !hand.some(p => p && canFitAnywhere(SHAPES[p[0]].matrix, cells))) return false;
    for (const piece of hand) {
      if (!piece) { tray.push(null); continue; }
      const { matrix } = SHAPES[piece[0]];
      tray.push({ id: nextId++, matrix, color: piece[1], rows: matrix.length, cols: matrix[0].length });
    }
    cells.forEach((row, i) => { grid[i] = row.slice(); });
    ledger.reset(stats);
    goal.goals.forEach((g, i) => { g.progress = progress[i]; });
    combo = save.combo;
    grace = save.grace;
    started = true;
    return true;
  }

  function reset(nextMode: Mode = 'classic', level = 1, save?: Checkpoint | null): void {
    for (const row of grid) row.fill(null);
    ledger.reset();
    combo = grace = 0;
    started = gameOver = false;
    pending = null;
    mode = nextMode;
    tray.length = 0;
    goal = mode === 'journey' ? startLevel(grid, Number.isInteger(level) && level > 0 && level <= LEVEL_COUNT ? level : 1) : null;
    if (!save || !restore(save)) refill();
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
    started = true;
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
      for (const { r, c } of group.cells) {
        const item = goal?.goals.find(g => g.color === grid[r][c]);
        if (item && item.progress < item.target) item.progress++;
        grid[r][c] = null;
      }
    }
    const allClear = move.lines > 0 && grid.every((row) => row.every((cell) => cell === null));
    if (allClear) ledger.recordAllClear();
    gameOver = won();
    const refilled = !gameOver && tray.every((piece) => piece === null);
    if (refilled) refill();
    if (!tray.some((piece) => piece && canFitAnywhere(piece.matrix, grid))) gameOver = true;
    pending = null;
    return { allClear, refilled };
  }

  reset();
  return {
    grid, tray, reset, checkpoint, place, settle, won,
    get goal() { return goal; },
    get mode() { return mode; },
    get rankedCombo() { return mode === 'classic' ? ledger.getStats().maxCombo : 0; },
    get stats() { return ledger.getStats(); },
    get combo() { return combo; },
    get comboGrace() { return grace; },
    get gameOver() { return gameOver; },
    get started() { return started; },
    get canPlay() { return !gameOver && !pending; },
  };
}

export type Match = ReturnType<typeof createMatch>;
