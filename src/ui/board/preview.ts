import { GRID_SIZE } from '../../core/constants';
import { canPlace, getPreviewClears } from '../../core/rules';
import type { Grid, GridCoord, TrayPiece } from '../../types/game';
import type { NativeBridge } from '../../platform/nativeBridge';
import { createCatTileElement } from '../renderer';
import type { BoardView } from './view';

export function createPreview(
  grid: Grid, { cellEls }: BoardView, nativeBridge: NativeBridge,
  getFloatingPiece: () => HTMLElement | null,
) {
  let previewPieceId = -1;
  const tiles: HTMLDivElement[] = [];
  let previewCells: GridCoord[] = [];
  let previewClearCells: GridCoord[] = [];
  let lastPreviewKey = '';
  let lastPreviewHadClears = false;

  function clearPreview(): void {
    const floating = getFloatingPiece();
    if (floating && lastPreviewHadClears) {
      floating.querySelectorAll<HTMLElement>('.cat-tile').forEach((tile) => {
        tile.classList.remove('will-clear');
        tile.style.removeProperty('--shine-delay');
      });
    }
    if (!lastPreviewKey && previewCells.length === 0 && previewClearCells.length === 0) return;
    for (const { r, c } of previewCells) {
      const cell = cellEls[r][c];
      cell.classList.remove('ghost');
      if (grid[r][c] === null) cell.replaceChildren();
    }
    for (const { r, c } of previewClearCells) {
      const cell = cellEls[r][c];
      cell.classList.remove('will-clear');
      cell.style.removeProperty('--shine-delay');
    }
    previewCells = [];
    previewClearCells = [];
    lastPreviewKey = '';
    lastPreviewHadClears = false;
  }

  function showPreview(piece: TrayPiece, startRow: number, startCol: number): void {
    if (!piece || !canPlace(piece.matrix, startRow, startCol, grid)) {
      clearPreview();
      return;
    }
    const key = `${piece.id}:${startRow}:${startCol}`;
    if (key === lastPreviewKey) return;

    const prevHadClears = lastPreviewHadClears;
    clearPreview();
    lastPreviewKey = key;
    if (previewPieceId !== piece.id) {
      previewPieceId = piece.id;
      tiles.length = 0;
    }

    const clears = getPreviewClears(grid, piece.matrix, startRow, startCol);
    const hasClears = clears.rows.length > 0 || clears.cols.length > 0;
    lastPreviewHadClears = hasClears;
    if (hasClears && !prevHadClears) {
      nativeBridge.hapticSnapPreview();
    }
    const clearSet = new Set<number>();
    clears.rows.forEach((r) => {
      for (let c = 0; c < GRID_SIZE; c++) clearSet.add(r * GRID_SIZE + c);
    });
    clears.cols.forEach((c) => {
      for (let r = 0; r < GRID_SIZE; r++) clearSet.add(r * GRID_SIZE + c);
    });

    for (let r = 0; r < piece.rows; r++) {
      for (let c = 0; c < piece.cols; c++) {
        if (!piece.matrix[r][c]) continue;
        const gr = startRow + r;
        const gc = startCol + c;
        const cell = cellEls[gr][gc];
        cell.classList.add('ghost');
        const tile = tiles[previewCells.length] ??= createCatTileElement(piece.color);
        cell.replaceChildren(tile);
        previewCells.push({ r: gr, c: gc });
      }
    }

    clearSet.forEach((cellKey) => {
      const r = Math.floor(cellKey / GRID_SIZE);
      const c = cellKey % GRID_SIZE;
      const cell = cellEls[r][c];
      cell.style.setProperty('--shine-delay', `${-((14 - (r + c)) * 65)}ms`);
      cell.classList.add('will-clear');
      previewClearCells.push({ r, c });
    });

    // Strict per-tile shine on the dragged piece: ONLY squares inside a clearable row/column gleam
    const floating = getFloatingPiece();
    if (floating && hasClears) {
      const blocks = floating.children;
      let idx = 0;
      for (let r = 0; r < piece.rows; r++) {
        for (let c = 0; c < piece.cols; c++) {
          const block = blocks[idx++] as HTMLElement | undefined;
          if (!piece.matrix[r][c] || !block) continue;
          const gr = startRow + r;
          const gc = startCol + c;
          const inClearLine = clearSet.has(gr * GRID_SIZE + gc);
          block.classList.toggle('will-clear', inClearLine);
          if (inClearLine) {
            block.style.setProperty('--shine-delay', `${-((14 - (gr + gc)) * 65)}ms`);
          } else {
            block.style.removeProperty('--shine-delay');
          }
        }
      }
    }
  }

  return { showPreview, clearPreview };
}
