import { GRID_SIZE } from '../../core/constants';
import type { Match } from '../../core/match';
import type { BoardMetrics } from '../../types/game';
import { createTile } from '../renderer';
import { boardEl } from '../elements';

export function createBoardView({ grid }: Match) {
  // Build 8x8 board cells once
  const cellEls: HTMLDivElement[][] = [];
  for (let r = 0; r < GRID_SIZE; r++) {
    const rowArr: HTMLDivElement[] = [];
    for (let c = 0; c < GRID_SIZE; c++) {
      const cell = document.createElement('div');
      cell.className = 'cell';
      cell.dataset.row = String(r);
      cell.dataset.col = String(c);
      cell.setAttribute('role', 'gridcell');
      boardEl.appendChild(cell);
      rowArr.push(cell);
    }
    cellEls.push(rowArr);
  }

  let cachedBoardMetrics: BoardMetrics | null = null;
  // Geometry helpers
  function getBoardMetrics(): BoardMetrics {
    if (cachedBoardMetrics) return cachedBoardMetrics;
    const first = cellEls[0][0].getBoundingClientRect();
    const last = cellEls[GRID_SIZE - 1][GRID_SIZE - 1].getBoundingClientRect();
    const cellW = first.width;
    const cellH = first.height;
    const stepX = (last.left - first.left) / (GRID_SIZE - 1);
    const stepY = (last.top - first.top) / (GRID_SIZE - 1);
    cachedBoardMetrics = {
      originX: first.left,
      originY: first.top,
      cellW,
      cellH,
      stepX,
      stepY,
      gapX: Math.max(0, stepX - cellW),
      gapY: Math.max(0, stepY - cellH),
      boardRect: boardEl.getBoundingClientRect(),
    };
    return cachedBoardMetrics;
  }

  // Rendering helpers
  function renderCell(r: number, c: number): void {
    const cell = cellEls[r][c];
    const val = grid[r][c];
    if (val === null) {
      cell.classList.remove('filled', 'just-placed');
      cell.replaceChildren();
    } else {
      cell.classList.add('filled');
      const expectedClass = `tile type-${val}`;
      const existing = cell.firstElementChild;
      if (!existing || existing.className !== expectedClass) {
        cell.replaceChildren(createTile(val));
      }
    }
  }

  function reset(): void {
    cachedBoardMetrics = null;
    cellEls.forEach((row, r) => row.forEach((cell, c) => {
      cell.classList.remove('clearing', 'will-clear', 'just-placed');
      renderCell(r, c);
    }));
  }

  return {
    cellEls, getBoardMetrics, renderCell, reset,
    invalidateMetrics() { cachedBoardMetrics = null; },
    finishClear(r: number, c: number) {
      const cell = cellEls[r][c];
      cell.classList.remove('clearing');
      renderCell(r, c);
    },
  };
}

export type BoardView = ReturnType<typeof createBoardView>;
