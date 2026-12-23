import type { ClearGroup, Grid, GridCoord, RunStats, TrayPiece } from '../types/game';
import { generateBalancedTray } from './balance';
import { CAT_PALETTES, COMBO_GRACE_MOVES, GRID_SIZE, SHAPES } from './constants';
import { LEVEL_COUNT, startLevel } from './journey';
import { dropFamilies, nextShelf, slideFamily } from './shelves';
import { createRunLedger, isValidScoreNumber } from './integrity';
import { canFitAnywhere, canPlace, computeClearGroups, createEmptyGrid, getFullLines } from './rules';

export type Mode = 'classic' | 'journey' | 'sprint' | 'shelves';

export interface Checkpoint {
  mode: Exclude<Mode, 'classic'>;
  level: number;
  grid: Grid;
  hand: ([number, number] | null)[];
  forecast: Grid[number];
  stats: RunStats;
  progress: number;
  combo: number;
  grace: number;
  remaining: number;
  beatBest: boolean;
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
  let expired = false;
  let sliding = false;
  let canRise = false;
  let forecast: typeof grid[number] = [];

  function won() {
    return goal !== null && goal.progress >= goal.target;
  }

  function refill(): void {
    const pieces = deal({ grid, score: ledger.getStats().totalScore, makePieceId: () => nextId++ });
    if (goal?.cat != null && !pieces.some(piece => piece.color === goal?.cat)) {
      pieces[0].color = goal.cat;
    }
    tray.splice(0, tray.length, ...pieces);
  }

  function checkpoint(remaining: number, beatBest: boolean): Checkpoint | null {
    if (mode === 'classic' || !started || gameOver || pending || sliding) return null;
    return {
      mode, level: goal?.level ?? 0, grid: grid.map(row => row.slice()), stats: ledger.getStats(),
      hand: tray.map(p => p && [SHAPES.findIndex(s => s.matrix === p.matrix), p.color]),
      forecast: forecast.slice(), progress: goal?.progress ?? 0, combo, grace, remaining, beatBest,
    };
  }

  function restore(save: Checkpoint): boolean {
    if (mode === 'classic' || save.mode !== mode || save.level !== (goal?.level ?? 0)) return false;
    const { grid: cells, stats, hand } = save;
    const validColor = (v: number) => Number.isInteger(v) && !!CAT_PALETTES[v];
    const validRow = (row: Grid[number]) => Array.isArray(row) && row.length === GRID_SIZE
      && row.every(v => v === null || validColor(v));
    if (!Array.isArray(cells) || cells.length !== GRID_SIZE || !cells.every(validRow)
      || !stats || ![stats.totalScore, stats.placedCells, stats.linesCleared, stats.allClears, stats.maxCombo,
        save.combo, save.grace, save.progress, save.remaining].every(isValidScoreNumber)
      || save.grace > COMBO_GRACE_MOVES || save.combo > stats.maxCombo || (goal && save.progress >= goal.target)
      || !Array.isArray(hand) || typeof save.beatBest !== 'boolean'
      || (mode === 'sprint' && (!save.remaining || save.remaining > 300_000))) return false;
    if (mode === 'shelves') {
      if (hand.length || !validRow(save.forecast) || !save.forecast.includes(null)) return false;
      forecast = save.forecast.slice();
    } else {
      if (hand.length !== 3 || !hand.every(p => p === null || (Array.isArray(p) && Number.isInteger(p[0])
        && SHAPES[p[0]] && validColor(p[1]))) || !hand.some(p => p && canFitAnywhere(SHAPES[p[0]].matrix, cells))) return false;
      for (const piece of hand) {
        if (!piece) { tray.push(null); continue; }
        const { matrix } = SHAPES[piece[0]];
        tray.push({ id: nextId++, matrix, color: piece[1], rows: matrix.length, cols: matrix[0].length });
      }
    }
    cells.forEach((row, i) => { grid[i] = row.slice(); });
    ledger.reset(stats);
    if (goal) goal.progress = save.progress;
    combo = save.combo;
    grace = save.grace;
    started = true;
    return true;
  }

  function reset(nextMode: Mode = 'classic', level = 1, save?: Checkpoint | null): void {
    for (const row of grid) row.fill(null);
    ledger.reset();
    combo = grace = 0;
    started = gameOver = expired = sliding = canRise = false;
    pending = null;
    mode = nextMode;
    tray.length = 0;
    forecast = [];
    goal = mode === 'journey' ? startLevel(grid, Number.isInteger(level) && level > 0 && level <= LEVEL_COUNT ? level : 1) : null;
    if (save && restore(save)) return;
    if (mode === 'shelves') {
      grid[7] = [1, 1, 2, null, null, 3, 4, 4];
      grid[6] = [0, null, 4, 4, null, null, 1, 1];
      grid[5][0] = 3;
      forecast = nextShelf();
    } else refill();
  }

  function place(slot: number, row: number, col: number): Placement | null {
    if (mode === 'shelves' || pending || gameOver || !Number.isInteger(slot)) return null;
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
        if (goal && goal.cat !== null && goal.cat === grid[r][c]) goal.progress++;
        grid[r][c] = null;
      }
    }
    const allClear = move.lines > 0 && grid.every((row) => row.every((cell) => cell === null));
    if (allClear) ledger.recordAllClear();
    if (goal) goal.progress = Math.min(goal.target, goal.cat === null ? ledger.getStats().totalScore : goal.progress);
    gameOver = expired || won();
    const refilled = !gameOver && !sliding && tray.every((piece) => piece === null);
    if (refilled) refill();
    if (!sliding && !tray.some((piece) => piece && canFitAnywhere(piece.matrix, grid))) gameOver = true;
    pending = null;
    return { allClear, refilled };
  }

  function slide(row: number, col: number, delta: number) {
    if (mode !== 'shelves' || sliding || gameOver || !slideFamily(grid, row, col, delta)) return false;
    started = sliding = canRise = true;
    combo = grace = 0;
    return true;
  }

  // Advance one visible phase at a time. Only an unproductive slide consumes the forecast.
  function advanceShelf() {
    if (!sliding || pending) return null;
    const falls = dropFamilies(grid);
    if (falls.length) return { falls };
    const { rows } = getFullLines(grid);
    if (rows.length) {
      canRise = false;
      const points = ledger.recordClear(rows.length, ++combo);
      pending = { slot: -1, cells: [], lines: rows.length, groups: computeClearGroups(rows, []), points };
      return { clear: pending };
    }
    if (canRise || grid.every(row => row.every(v => v === null))) {
      canRise = false;
      if (grid[0].some(v => v !== null)) gameOver = true;
      else {
        grid.shift();
        grid.push(forecast);
        forecast = nextShelf();
        return { rise: true };
      }
    }
    sliding = false;
    return null;
  }

  reset();
  return {
    grid, tray, reset, checkpoint, place, settle, slide, advanceShelf, won,
    expire() {
      if (mode !== 'sprint' || gameOver) return;
      expired = true;
      if (!pending) gameOver = true;
    },
    get expired() { return expired; },
    get goal() { return goal; },
    get mode() { return mode; },
    get forecast() { return forecast; },
    get rankedCombo() { return mode === 'classic' ? ledger.getStats().maxCombo : 0; },
    get stats() { return ledger.getStats(); },
    get combo() { return combo; },
    get comboGrace() { return grace; },
    get gameOver() { return gameOver; },
    get started() { return started; },
    get canPlay() { return !gameOver && !pending && !sliding; },
  };
}

export type Match = ReturnType<typeof createMatch>;
