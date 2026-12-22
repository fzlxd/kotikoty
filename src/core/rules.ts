import type {
  CelebrationBanner,
  CelebrationResult,
  ClearGroup,
  FullLines,
  Grid,
  GridCoord,
  MoveScoring,
  ShapeMatrix,
} from '../types/game';
import { ALL_CLEAR_BONUS, GRID_SIZE, SINGLE_CLEAR_WORDS, TOP_BANNERS } from './constants';

export function createEmptyGrid(): Grid {
  return Array.from({ length: GRID_SIZE }, () => Array<number | null>(GRID_SIZE).fill(null));
}

export function cloneGrid(src: Grid): Grid {
  return src.map((row) => row.slice());
}

export function canPlace(matrix: ShapeMatrix, startRow: number, startCol: number, targetGrid: Grid): boolean {
  if (!Number.isInteger(startRow) || !Number.isInteger(startCol)) return false;
  for (let r = 0; r < matrix.length; r++) {
    for (let c = 0; c < matrix[r].length; c++) {
      if (!matrix[r][c]) continue;
      const gr = startRow + r;
      const gc = startCol + c;
      if (gr < 0 || gr >= GRID_SIZE || gc < 0 || gc >= GRID_SIZE) return false;
      if (targetGrid[gr][gc] !== null) return false;
    }
  }
  return true;
}

// Coordinates are measured in cells, with (0, 0) at the first cell's center.
export function findTapPlacement(matrix: ShapeMatrix, grid: Grid, row: number, col: number): GridCoord | null {
  const targetR = Math.round(row);
  const targetC = Math.round(col);
  if (grid[targetR]?.[targetC] !== null) return null;

  const idealR = row - (matrix.length - 1) / 2;
  const idealC = col - (matrix[0].length - 1) / 2;
  let best: GridCoord | null = null;
  let bestDistance = Infinity;
  for (let pr = 0; pr < matrix.length; pr++) {
    for (let pc = 0; pc < matrix[pr].length; pc++) {
      if (!matrix[pr][pc]) continue;
      const r = targetR - pr;
      const c = targetC - pc;
      const distance = (r - idealR) ** 2 + (c - idealC) ** 2;
      if (distance < bestDistance && canPlace(matrix, r, c, grid)) {
        best = { r, c };
        bestDistance = distance;
      }
    }
  }
  return best;
}

function findFirstFit(matrix: ShapeMatrix, targetGrid: Grid): { row: number; col: number } | null {
  const rows = matrix.length;
  const cols = matrix[0].length;
  for (let r = 0; r <= GRID_SIZE - rows; r++) {
    for (let c = 0; c <= GRID_SIZE - cols; c++) {
      if (canPlace(matrix, r, c, targetGrid)) return { row: r, col: c };
    }
  }
  return null;
}

export function canFitAnywhere(matrix: ShapeMatrix, targetGrid: Grid): boolean {
  return findFirstFit(matrix, targetGrid) !== null;
}

export function getFullLines(targetGrid: Grid): FullLines {
  const rows: number[] = [];
  const cols: number[] = [];
  for (let r = 0; r < GRID_SIZE; r++) {
    let full = true;
    for (let c = 0; c < GRID_SIZE; c++) {
      if (targetGrid[r][c] === null) {
        full = false;
        break;
      }
    }
    if (full) rows.push(r);
  }
  for (let c = 0; c < GRID_SIZE; c++) {
    let full = true;
    for (let r = 0; r < GRID_SIZE; r++) {
      if (targetGrid[r][c] === null) {
        full = false;
        break;
      }
    }
    if (full) cols.push(c);
  }
  return { rows, cols };
}

export function getPreviewClears(grid: Grid, matrix: ShapeMatrix, startRow: number, startCol: number): FullLines {
  const sim = cloneGrid(grid);
  for (let r = 0; r < matrix.length; r++) {
    for (let c = 0; c < matrix[r].length; c++) {
      if (matrix[r][c]) sim[startRow + r][startCol + c] = 0;
    }
  }
  return getFullLines(sim);
}

export function getShapeSize(matrix: ShapeMatrix): number {
  let count = 0;
  for (let r = 0; r < matrix.length; r++) {
    for (let c = 0; c < matrix[r].length; c++) {
      if (matrix[r][c]) count++;
    }
  }
  return count;
}

export function getBoardOccupancy(targetGrid: Grid): number {
  let filled = 0;
  for (let r = 0; r < GRID_SIZE; r++) {
    for (let c = 0; c < GRID_SIZE; c++) {
      if (targetGrid[r][c] !== null) filled++;
    }
  }
  return filled / (GRID_SIZE * GRID_SIZE);
}

export function applyMatrixToGrid(
  targetGrid: Grid,
  matrix: ShapeMatrix,
  startRow: number,
  startCol: number,
  color: number,
): number {
  for (let r = 0; r < matrix.length; r++) {
    for (let c = 0; c < matrix[r].length; c++) {
      if (matrix[r][c]) targetGrid[startRow + r][startCol + c] = color;
    }
  }
  const { rows, cols } = getFullLines(targetGrid);
  rows.forEach((r) => targetGrid[r].fill(null));
  cols.forEach((c) => {
    for (let r = 0; r < GRID_SIZE; r++) targetGrid[r][c] = null;
  });
  return rows.length + cols.length;
}

export function computeClearGroups(rows: readonly number[], cols: readonly number[]): ClearGroup[] {
  const groups: ClearGroup[] = [];
  if (rows.length > 0 && cols.length > 0) {
    const cellMap = new Map<string, GridCoord>();
    rows.forEach((r) => {
      for (let c = 0; c < GRID_SIZE; c++) cellMap.set(`${r},${c}`, { r, c });
    });
    cols.forEach((c) => {
      for (let r = 0; r < GRID_SIZE; r++) cellMap.set(`${r},${c}`, { r, c });
    });
    const centerR = rows.reduce((s, v) => s + v, 0) / rows.length;
    const centerC = cols.reduce((s, v) => s + v, 0) / cols.length;
    groups.push({ cells: Array.from(cellMap.values()), centerR, centerC });
    return groups;
  }

  if (rows.length > 0) {
    const sorted = rows.slice().sort((a, b) => a - b);
    const clusters: number[][] = [[sorted[0]]];
    for (let i = 1; i < sorted.length; i++) {
      const last = clusters[clusters.length - 1];
      if (sorted[i] === last[last.length - 1] + 1) last.push(sorted[i]);
      else clusters.push([sorted[i]]);
    }
    for (const cluster of clusters) {
      const cells: GridCoord[] = [];
      cluster.forEach((r) => {
        for (let c = 0; c < GRID_SIZE; c++) cells.push({ r, c });
      });
      const centerR = cluster.reduce((s, v) => s + v, 0) / cluster.length;
      groups.push({ cells, centerR, centerC: (GRID_SIZE - 1) / 2 });
    }
    return groups;
  }

  if (cols.length > 0) {
    const sorted = cols.slice().sort((a, b) => a - b);
    const clusters: number[][] = [[sorted[0]]];
    for (let i = 1; i < sorted.length; i++) {
      const last = clusters[clusters.length - 1];
      if (sorted[i] === last[last.length - 1] + 1) last.push(sorted[i]);
      else clusters.push([sorted[i]]);
    }
    for (const cluster of clusters) {
      const cells: GridCoord[] = [];
      cluster.forEach((c) => {
        for (let r = 0; r < GRID_SIZE; r++) cells.push({ r, c });
      });
      const centerC = cluster.reduce((s, v) => s + v, 0) / cluster.length;
      groups.push({ cells, centerR: (GRID_SIZE - 1) / 2, centerC });
    }
  }
  return groups;
}

export function calculateMoveScoring({
  placedCount,
  linesCleared,
  combo,
  isAllClear = false,
}: {
  placedCount: number;
  linesCleared: number;
  combo: number;
  isAllClear?: boolean;
}): MoveScoring {
  const safePlaced = Math.max(0, Math.round(placedCount));
  const safeLines = Math.max(0, Math.round(linesCleared));
  const safeCombo = safeLines > 0 ? Math.max(1, Math.round(combo)) : 0;
  const lineBonus = safeLines > 0 ? 10 * safeLines * safeLines * safeCombo : 0;
  const allClearBonus = isAllClear ? ALL_CLEAR_BONUS : 0;
  return {
    placedPoints: safePlaced,
    lineBonus,
    allClearBonus,
    totalDelta: safePlaced + lineBonus + allClearBonus,
  };
}

export function resolveCelebration({
  linesCleared,
  combo,
  singleWordIdx = 0,
}: {
  linesCleared: number;
  combo: number;
  singleWordIdx?: number;
}): CelebrationResult {
  const lineDescriptor = linesCleared === 2 ? 'Двойная линия'
    : linesCleared === 3 ? 'Тройная линия'
      : linesCleared === 4 ? '4 линии разом'
        : linesCleared >= 5 ? `${linesCleared} линий разом`
          : '';

  const smallLabel = linesCleared === 1 && combo <= 1
    ? SINGLE_CLEAR_WORDS[singleWordIdx % SINGLE_CLEAR_WORDS.length]
    : linesCleared === 2 && combo <= 1
      ? 'Двойной!'
      : linesCleared === 3 && combo <= 1
        ? 'Тройной!'
        : linesCleared >= 4 && combo <= 1
          ? 'Мега!'
          : combo >= 2
            ? `Комбо ×${combo}`
            : '';

  const smallTier: CelebrationResult['smallTier'] = (linesCleared >= 4 || combo >= 5) ? 'mega'
    : (linesCleared === 3 || combo >= 3) ? '3'
      : (linesCleared === 2 || combo === 2) ? '2'
        : '1';

  let banner: CelebrationBanner | null = null;
  if (linesCleared >= 5) {
    banner = {
      title: TOP_BANNERS.ULTRA.title,
      kicker: combo >= 2 ? `Комбо ×${combo} • ${lineDescriptor}` : TOP_BANNERS.ULTRA.kicker,
      tier: TOP_BANNERS.ULTRA.tier,
    };
  } else if (linesCleared === 4) {
    banner = {
      title: TOP_BANNERS.MEGA.title,
      kicker: combo >= 2 ? `Комбо ×${combo} • ${lineDescriptor}` : TOP_BANNERS.MEGA.kicker,
      tier: TOP_BANNERS.MEGA.tier,
    };
  } else if (combo >= 8) {
    banner = {
      title: 'Котолегенда!',
      kicker: lineDescriptor ? `Комбо ×${combo} • ${lineDescriptor}` : `Комбо ×${combo}`,
      tier: 'mega',
    };
  } else if (combo >= 6) {
    banner = {
      title: TOP_BANNERS.COMBO_6.title,
      kicker: lineDescriptor ? `Комбо ×${combo} • ${lineDescriptor}` : `Комбо ×${combo}`,
      tier: TOP_BANNERS.COMBO_6.tier,
    };
  } else if (combo === 5) {
    banner = {
      title: TOP_BANNERS.COMBO_5.title,
      kicker: lineDescriptor ? `Комбо ×5 • ${lineDescriptor}` : TOP_BANNERS.COMBO_5.kicker,
      tier: TOP_BANNERS.COMBO_5.tier,
    };
  } else if (combo === 4) {
    banner = {
      title: TOP_BANNERS.COMBO_4.title,
      kicker: lineDescriptor ? `Комбо ×4 • ${lineDescriptor}` : TOP_BANNERS.COMBO_4.kicker,
      tier: TOP_BANNERS.COMBO_4.tier,
    };
  } else if (linesCleared === 3) {
    banner = {
      title: TOP_BANNERS.TRIPLE.title,
      kicker: combo >= 2 ? `Комбо ×${combo} • ${lineDescriptor}` : TOP_BANNERS.TRIPLE.kicker,
      tier: TOP_BANNERS.TRIPLE.tier,
    };
  } else if (combo === 3) {
    banner = {
      title: TOP_BANNERS.COMBO_3.title,
      kicker: lineDescriptor ? `Комбо ×3 • ${lineDescriptor}` : TOP_BANNERS.COMBO_3.kicker,
      tier: TOP_BANNERS.COMBO_3.tier,
    };
  } else if (linesCleared === 2) {
    banner = {
      title: TOP_BANNERS.DOUBLE.title,
      kicker: combo >= 2 ? `Комбо ×${combo} • ${lineDescriptor}` : TOP_BANNERS.DOUBLE.kicker,
      tier: TOP_BANNERS.DOUBLE.tier,
    };
  } else if (combo === 2) {
    banner = {
      title: TOP_BANNERS.COMBO_2.title,
      kicker: TOP_BANNERS.COMBO_2.kicker,
      tier: TOP_BANNERS.COMBO_2.tier,
    };
  }

  return { smallLabel, smallTier, banner };
}
