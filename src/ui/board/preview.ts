import { GRID_SIZE } from '../../core/constants';
import { canPlace, getPreviewClears } from '../../core/rules';
import type { Grid, TrayPiece } from '../../types/game';
import type { NativeBridge } from '../../platform/nativeBridge';
import { createPieceGrid } from '../renderer';
import { boardEl } from '../elements';
import type { BoardView } from './view';

export function createPreview(
  grid: Grid, { cellEls, getBoardMetrics }: BoardView, nativeBridge: NativeBridge,
  getFloatingPiece: () => HTMLElement | null,
) {
  let ghost: HTMLElement | null = null;
  let pieceId = -1;
  let lastRow = -1;
  let lastCol = -1;
  const highlights: HTMLElement[] = [];

  function resetShine(): void {
    for (const el of highlights) {
      el.classList.remove('will-clear');
      el.style.removeProperty('--shine-delay');
    }
    highlights.length = 0;
  }

  function clearPreview(): void {
    resetShine();
    ghost?.remove();
    ghost = null;
  }

  function showPreview(piece: TrayPiece, startRow: number, startCol: number): void {
    if (!canPlace(piece.matrix, startRow, startCol, grid)) return clearPreview();
    if (ghost && piece.id === pieceId && startRow === lastRow && startCol === lastCol) return;

    // Keep the 64 cells untouched when moving a preview between ordinary positions.
    const metrics = getBoardMetrics();
    if (!ghost || pieceId !== piece.id) {
      clearPreview();
      pieceId = piece.id;
      ghost = createPieceGrid(piece, 'ghost', metrics);
      ghost.setAttribute('aria-hidden', 'true');
      boardEl.prepend(ghost);
    }
    lastRow = startRow;
    lastCol = startCol;
    ghost.style.transform = `translate3d(${startCol * metrics.stepX}px, ${startRow * metrics.stepY}px, 0)`;

    const hadClears = highlights.length > 0;
    resetShine();
    const { rows, cols } = getPreviewClears(grid, piece.matrix, startRow, startCol);
    if (!rows.length && !cols.length) return;
    if (!hadClears) nativeBridge.hapticSnapPreview();

    const floating = getFloatingPiece();
    for (let r = 0; r < GRID_SIZE; r++) {
      for (let c = 0; c < GRID_SIZE; c++) {
        if (!rows.includes(r) && !cols.includes(c)) continue;
        const delay = `${-((14 - (r + c)) * 65)}ms`;
        const shine = (el: HTMLElement) => {
          el.style.setProperty('--shine-delay', delay);
          el.classList.add('will-clear');
          highlights.push(el);
        };
        shine(cellEls[r][c]);
        if (!piece.matrix[r - startRow]?.[c - startCol]) continue;
        const i = (r - startRow) * piece.cols + c - startCol;
        shine(ghost.children[i] as HTMLElement);
        if (floating) shine(floating.children[i] as HTMLElement);
      }
    }
  }

  return { showPreview, clearPreview };
}
