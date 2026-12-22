import type { Grid, ShapeDef, ShapeMatrix, TrayPiece } from '../types/game';
import { GRID_SIZE, SHAPES } from './constants';
import {
  applyMatrixToGrid,
  canFitAnywhere,
  canPlace,
  cloneGrid,
  getBoardOccupancy,
  getShapeSize,
} from './rules';

interface FitCandidate {
  row: number;
  col: number;
  cleared: number;
  adj: number;
  score: number;
}

function pickWeightedShape(score: number, occupancy: number): ShapeDef {
  const pool = SHAPES.filter((s) => score >= s.minScore);
  const weights = pool.map((s) => {
    const sz = getShapeSize(s.matrix);
    if (occupancy >= 0.55) {
      if (sz >= 5) return s.weight * 0.6;
      if (sz <= 4) return s.weight * 1.25;
    }
    return s.weight;
  });
  const totalWeight = weights.reduce((sum, w) => sum + w, 0);
  let roll = Math.random() * totalWeight;
  for (let i = 0; i < pool.length; i++) {
    roll -= weights[i];
    if (roll <= 0) return pool[i];
  }
  return pool[pool.length - 1];
}

function findSmartFits(matrix: ShapeMatrix, targetGrid: Grid, limit = 6): FitCandidate[] {
  const rows = matrix.length;
  const cols = matrix[0].length;
  const candidates: FitCandidate[] = [];
  for (let r = 0; r <= GRID_SIZE - rows; r++) {
    for (let c = 0; c <= GRID_SIZE - cols; c++) {
      if (!canPlace(matrix, r, c, targetGrid)) continue;
      const sim = cloneGrid(targetGrid);
      const cleared = applyMatrixToGrid(sim, matrix, r, c, 0);
      let adj = 0;
      for (let pr = 0; pr < rows; pr++) {
        for (let pc = 0; pc < cols; pc++) {
          if (!matrix[pr][pc]) continue;
          const gr = r + pr;
          const gc = c + pc;
          if (gr === 0 || targetGrid[gr - 1][gc] !== null) adj++;
          if (gr === GRID_SIZE - 1 || targetGrid[gr + 1][gc] !== null) adj++;
          if (gc === 0 || targetGrid[gr][gc - 1] !== null) adj++;
          if (gc === GRID_SIZE - 1 || targetGrid[gr][gc + 1] !== null) adj++;
        }
      }
      candidates.push({ row: r, col: c, cleared, adj, score: cleared * 100 + adj });
    }
  }
  candidates.sort((a, b) => b.score - a.score);
  if (candidates.length <= limit) return candidates;
  const picked = candidates.slice(0, Math.max(1, limit - 2));
  picked.push(candidates[Math.floor(candidates.length / 2)]);
  picked.push(candidates[candidates.length - 1]);
  return picked;
}

function evaluateHandSolvability(pieces: readonly TrayPiece[], targetGrid: Grid, preferClear: boolean): { solvable: boolean; clears: boolean } {
  const perms: ReadonlyArray<readonly [number, number, number]> = [
    [0, 1, 2], [0, 2, 1],
    [1, 0, 2], [1, 2, 0],
    [2, 0, 1], [2, 1, 0],
  ];
  let solvable = false;
  for (const perm of perms) {
    const fits0 = findSmartFits(pieces[perm[0]].matrix, targetGrid, 5);
    for (const f0 of fits0) {
      const sim1 = cloneGrid(targetGrid);
      const c0 = applyMatrixToGrid(sim1, pieces[perm[0]].matrix, f0.row, f0.col, pieces[perm[0]].color);
      const fits1 = findSmartFits(pieces[perm[1]].matrix, sim1, 4);
      for (const f1 of fits1) {
        const sim2 = cloneGrid(sim1);
        const c1 = applyMatrixToGrid(sim2, pieces[perm[1]].matrix, f1.row, f1.col, pieces[perm[1]].color);
        const last = pieces[perm[2]].matrix;
        // On sparse boards the first complete solution is enough.
        if (!preferClear || c0 > 0 || c1 > 0) {
          if (canFitAnywhere(last, sim2)) return { solvable: true, clears: c0 + c1 > 0 };
          continue;
        }
        const f2 = findSmartFits(last, sim2, 1)[0];
        if (!f2) continue;
        if (f2.cleared > 0) return { solvable: true, clears: true };
        solvable = true;
      }
    }
  }
  return { solvable, clears: false };
}

function shuffledCatColors(): number[] {
  const colors = [0, 1, 2, 3, 4];
  for (let i = colors.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [colors[i], colors[j]] = [colors[j], colors[i]];
  }
  return colors.slice(0, 3);
}

export function generateBalancedTray({
  grid,
  score,
  makePieceId,
}: {
  grid: Grid;
  score: number;
  makePieceId: () => number;
}): TrayPiece[] {
  const makePiece = (shape: ShapeDef, color: number): TrayPiece => ({
    id: makePieceId(),
    matrix: shape.matrix,
    color,
    rows: shape.matrix.length,
    cols: shape.matrix[0].length,
  });

  const occupancy = getBoardOccupancy(grid);
  const preferClear = occupancy >= 0.4;
  let bestSolvable: TrayPiece[] | null = null;
  let bestPartial: TrayPiece[] | null = null;

  for (let attempt = 0; attempt < 32; attempt++) {
    const shapes: ShapeDef[] = [];
    for (let i = 0; i < 3; i++) {
      let pick = pickWeightedShape(score, occupancy);
      let guard = 0;
      while (shapes.includes(pick) && guard < 6) {
        pick = pickWeightedShape(score, occupancy);
        guard++;
      }
      shapes.push(pick);
    }
    const colors = shuffledCatColors();
    const hand = shapes.map((s, i) => makePiece(s, colors[i]));

    const check = evaluateHandSolvability(hand, grid, preferClear);
    if (check.solvable) {
      if (!preferClear || check.clears) return hand;
      if (!bestSolvable) bestSolvable = hand;
    } else if (!bestPartial && hand.some((p) => canFitAnywhere(p.matrix, grid))) {
      bestPartial = hand;
    }
  }

  if (bestSolvable) return bestSolvable;

  // Rescue fallback on crowded boards: prefer fitting shapes while keeping genuine game-overs possible
  const fittingPool = SHAPES.filter((s) => score >= s.minScore && canFitAnywhere(s.matrix, grid));
  if (fittingPool.length > 0 && occupancy >= 0.5) {
    const colors = shuffledCatColors();
    const chosen: ShapeDef[] = [];
    for (let i = 0; i < 3; i++) {
      const uniquePool = fittingPool.filter((s) => !chosen.includes(s));
      const src = uniquePool.length > 0 ? uniquePool : fittingPool;
      chosen.push(src[Math.floor(Math.random() * src.length)]);
    }
    const rescue = chosen.map((s, i) => makePiece(s, colors[i]));
    if (rescue.some((p) => canFitAnywhere(p.matrix, grid))) return rescue;
  }

  if (bestPartial) return bestPartial;
  const colors = shuffledCatColors();
  return [0, 1, 2].map((i) => makePiece(pickWeightedShape(score, occupancy), colors[i]));
}
