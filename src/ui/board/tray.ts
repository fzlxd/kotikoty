import type { Match } from '../../core/match';
import { canFitAnywhere } from '../../core/rules';
import type { TrayPiece } from '../../types/game';
import { createPieceGrid } from '../renderer';
import { traySlotEls } from '../elements';

function createPiece(piece: TrayPiece, slot: number): HTMLDivElement {
  const el = createPieceGrid(piece, 'tray-piece tray-spawn');
  el.dataset.slot = String(slot);
  el.style.setProperty('--spawn-delay', `${slot * 65}ms`);
  return el;
}

export function createTrayView({ grid, tray }: Match) {
  const rendered = new Map<number, { id: number; el: HTMLDivElement; size: number }>();
  return function renderTray(selectedSlot: number | null, returningSlotIndex: number | null): void {
    const rect = traySlotEls[0].getBoundingClientRect();
    // Reserve room for the selection ring and 3px padding on each side.
    const maxW = Math.max(20, rect.width - 10);
    const maxH = Math.max(20, rect.height - 10);
    const gap = 2;
    traySlotEls.forEach((slot, idx) => {
      const piece = tray[idx];
      if (!piece) {
        rendered.delete(idx);
        if (slot.firstChild) slot.replaceChildren();
        return;
      }
      let view = rendered.get(idx);
      if (view?.id !== piece.id) {
        view = { id: piece.id, el: createPiece(piece, idx), size: 0 };
        rendered.set(idx, view);
        slot.replaceChildren(view.el);
      }
      const { el } = view;
      const size = Math.floor(Math.min(Math.max(30, rect.width * .25),
        (maxW - (piece.cols - 1) * gap) / piece.cols,
        (maxH - (piece.rows - 1) * gap) / piece.rows));
      if (view.size !== size) {
        view.size = size;
        el.style.gridTemplateColumns = `repeat(${piece.cols}, ${size}px)`;
        el.style.gridTemplateRows = `repeat(${piece.rows}, ${size}px)`;
        el.style.gap = `${gap}px`;
      }
      el.classList.remove('dragging', 'pressing');
      if (returningSlotIndex === idx) {
        el.classList.remove('tray-spawn');
        el.classList.add('tray-return');
      }
      el.classList.toggle('unplaceable', !canFitAnywhere(piece.matrix, grid));
      el.classList.toggle('selected', selectedSlot === idx);
    });
  };
}
