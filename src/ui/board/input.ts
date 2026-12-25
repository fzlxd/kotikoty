import type { Match } from '../../core/match';
import { canFitAnywhere, canPlace, findTapPlacement } from '../../core/rules';
import type { BoardMetrics, GridCoord, TrayPiece } from '../../types/game';
import type { AudioManager } from '../../engine/audio';
import type { NativeBridge } from '../../platform/nativeBridge';
import { createPieceGrid } from '../renderer';
import { createPreview } from './preview';
import { createTrayView } from './tray';
import type { BoardView } from './view';
import { boardFrameEl, boardEl, traySlotEls } from '../elements';

const dragLayerEl = document.getElementById('drag-layer')!;

interface DragState {
  slotIndex: number;
  piece: TrayPiece;
  pieceEl: HTMLDivElement;
  floatingEl: HTMLDivElement | null;
  metrics: BoardMetrics;
  touchLimit: number | null;
  startX: number;
  startY: number;
  dragThreshold: number;
  moved: boolean;
  pointerId: number;
  captureEl: HTMLElement | null;
  row: number | null;
  col: number | null;
}

export function bindBoardInput(
  match: Match, board: BoardView, audio: AudioManager, nativeBridge: NativeBridge,
  placePiece: (slot: number, row: number, col: number) => void,
) {
  const { grid, tray } = match;
  const { getBoardMetrics } = board;
  let dragState: DragState | null = null;
  let selectedSlot: number | null = null;
  let returningSlotIndex: number | null = null;
  const { showPreview, clearPreview } = createPreview(grid, board, nativeBridge, () => dragState?.floatingEl ?? null);
  const drawTray = createTrayView(match);

  function renderTray(): void {
    drawTray(selectedSlot, returningSlotIndex);
    returningSlotIndex = null;
  }

  function cancel(): void {
    cancelDrag();
    clearPreview();
  }

  function deselect(): void {
    cancel();
    selectedSlot = null;
    syncTraySelection();
  }

  // Drag-and-Drop (1:1 board scale) + Click-to-Select fallback
  function computeDropCoords({ piece, metrics, touchLimit }: DragState, clientX: number, clientY: number) {
    const pieceW = piece.cols * metrics.cellW + (piece.cols - 1) * metrics.gapX;
    const pieceH = piece.rows * metrics.cellH + (piece.rows - 1) * metrics.gapY;
    const topLeftX = clientX - pieceW / 2;
    // Keep the entire piece above the fingertip. Ease the gap down near the
    // tray so the bottom row remains reachable, even for a five-cell column.
    let topLeftY = clientY - 14 - pieceH / 2;
    if (touchLimit !== null) {
      const edgeGap = touchLimit - metrics.boardRect.bottom - 0.75 * metrics.stepY;
      const clearance = Math.min(104, Math.max(0, edgeGap) + 0.55 * Math.max(0, touchLimit - clientY));
      topLeftY = clientY - clearance - pieceH;
    }
    const exactCol = (topLeftX - metrics.originX) / metrics.stepX;
    const exactRow = (topLeftY - metrics.originY) / metrics.stepY;
    const col = Math.round(exactCol);
    const row = Math.round(exactRow);
    return { row, col, exactRow, exactCol, topLeftX, topLeftY };
  }

  function computeClickCoords(piece: TrayPiece, e: MouseEvent): GridCoord | null {
    const { originX, originY, cellW, cellH, stepX, stepY } = getBoardMetrics();
    return findTapPlacement(piece.matrix, grid,
      (e.clientY - originY - cellH / 2) / stepY,
      (e.clientX - originX - cellW / 2) / stepX,
    );
  }

  function syncTraySelection(): void {
    traySlotEls.forEach((slotEl, idx) => {
      const pieceEl = slotEl.querySelector<HTMLElement>('.tray-piece');
      if (pieceEl) {
        pieceEl.classList.toggle('selected', selectedSlot === idx);
      }
    });
  }

  function positionDrag(clientX: number, clientY: number): void {
    if (!dragState || !dragState.floatingEl) return;
    const { piece, floatingEl } = dragState;
    const { row, col, exactRow, exactCol, topLeftX, topLeftY } = computeDropCoords(dragState, clientX, clientY);
    floatingEl.style.transform = `translate3d(${topLeftX}px, ${topLeftY}px, 0)`;

    let snapRow: number | null = null;
    let snapCol: number | null = null;
    if (canPlace(piece.matrix, row, col, grid)) {
      snapRow = row;
      snapCol = col;
    } else {
      // Forgiving magnetic snap across the 4 immediate surrounding cells for shaky/imprecise releases
      const rFloor = Math.floor(exactRow);
      const rCeil = Math.ceil(exactRow);
      const cFloor = Math.floor(exactCol);
      const cCeil = Math.ceil(exactCol);
      const candidates: ReadonlyArray<readonly [number, number]> = [
        [rFloor, cFloor],
        [rFloor, cCeil],
        [rCeil, cFloor],
        [rCeil, cCeil],
      ];
      let bestDist = 0.65;
      for (const [cr, cc] of candidates) {
        if (!canPlace(piece.matrix, cr, cc, grid)) continue;
        const dist = Math.hypot(cr - exactRow, cc - exactCol);
        if (dist <= bestDist) {
          bestDist = dist;
          snapRow = cr;
          snapCol = cc;
        }
      }
    }

    floatingEl.classList.toggle('invalid', snapRow === null);
    if (snapRow !== null && snapCol !== null) {
      dragState.row = snapRow;
      dragState.col = snapCol;
      showPreview(piece, snapRow, snapCol);
    } else {
      dragState.row = null;
      dragState.col = null;
      clearPreview();
    }
  }

  function activateDrag(clientX: number, clientY: number): void {
    if (!dragState || dragState.moved) return;
    dragState.moved = true;
    if (selectedSlot !== null) {
      selectedSlot = null;
      syncTraySelection();
    }
    nativeBridge.hapticPick();
    dragState.pieceEl.classList.remove('pressing', 'tray-return', 'tray-spawn');
    dragState.pieceEl.classList.add('dragging');
    const floatingEl = createPieceGrid(dragState.piece, 'drag-piece', dragState.metrics);
    dragLayerEl.replaceChildren(floatingEl);
    dragState.floatingEl = floatingEl;
    positionDrag(clientX, clientY);
  }

  function onGlobalPointerMove(e: PointerEvent): void {
    if (!dragState || e.pointerId !== dragState.pointerId) return;
    if (e.pointerType === 'mouse' && e.buttons === 0) {
      onGlobalPointerCancel(e);
      return;
    }
    e.preventDefault();
    if (!dragState.moved) {
      if (Math.hypot(e.clientX - dragState.startX, e.clientY - dragState.startY) < dragState.dragThreshold) {
        return;
      }
      activateDrag(e.clientX, e.clientY);
      return;
    }
    positionDrag(e.clientX, e.clientY);
  }

  function cleanupDragListeners(): void {
    if (dragState && dragState.captureEl) {
      dragState.captureEl.removeEventListener('lostpointercapture', onGlobalPointerCancel);
      try {
        if (dragState.captureEl.hasPointerCapture?.(dragState.pointerId)) {
          dragState.captureEl.releasePointerCapture(dragState.pointerId);
        }
      } catch {
        // Safe no-op if pointer capture was already released
      }
    }
    window.removeEventListener('pointermove', onGlobalPointerMove);
    window.removeEventListener('pointerup', onGlobalPointerUp);
    window.removeEventListener('pointercancel', onGlobalPointerCancel);
  }

  function cancelDrag(): void {
    cleanupDragListeners();
    dragLayerEl.replaceChildren();
    if (dragState && dragState.pieceEl) {
      dragState.pieceEl.classList.remove('dragging', 'pressing');
    }
    dragState = null;
  }

  function onGlobalPointerUp(e: PointerEvent): void {
    if (!dragState || e.pointerId !== dragState.pointerId) return;
    const state = dragState;
    // A coalesced gesture can arrive as down/up with no move at all.
    if (e.clientX < 0 || e.clientY < 0 || e.clientX >= innerWidth || e.clientY >= innerHeight) {
      return onGlobalPointerCancel(e);
    }
    if (state.moved) positionDrag(e.clientX, e.clientY);
    else if (Math.hypot(e.clientX - state.startX, e.clientY - state.startY) >= state.dragThreshold) {
      activateDrag(e.clientX, e.clientY);
    }
    cleanupDragListeners();
    dragLayerEl.replaceChildren();
    state.pieceEl.classList.remove('pressing');
    dragState = null;

    if (!state.moved) {
      selectedSlot = selectedSlot === state.slotIndex ? null : state.slotIndex;
      audio.sfx.uiClick();
      nativeBridge.hapticUiTap();
      clearPreview();
      syncTraySelection();
      return;
    }

    if (state.row !== null && state.col !== null && canPlace(state.piece.matrix, state.row, state.col, grid)) {
      placePiece(state.slotIndex, state.row, state.col);
    } else {
      rejectPlacement(state.slotIndex);
      returningSlotIndex = state.slotIndex;
      renderTray();
    }
  }

  function onGlobalPointerCancel(e: PointerEvent): void {
    if (!dragState || e.pointerId !== dragState.pointerId) return;
    const wasDragging = dragState.moved;
    if (wasDragging) returningSlotIndex = dragState.slotIndex;
    cancelDrag();
    clearPreview();
    if (wasDragging) renderTray();
  }

  function rejectPlacement(slot: number): void {
    clearPreview();
    traySlotEls[slot].classList.add('rejected');
    nativeBridge.hapticInvalid();
  }

  function onPiecePointerDown(e: PointerEvent, slotIndex: number, pieceEl: HTMLDivElement, captureEl: HTMLElement | null = null): void {
    if (!match.canPlay || dragState) return;
    if (e.button !== 0 || (e.pointerType === 'touch' && !e.isPrimary)) return;
    const piece = tray[slotIndex];
    if (!piece) return;
    if (!canFitAnywhere(piece.matrix, grid)) {
      rejectPlacement(slotIndex);
      return;
    }

    e.preventDefault();
    clearPreview();
    audio.ensureAudio();

    const metrics = getBoardMetrics();
    // In landscape the tray sits beside the board. Cache the boundary once per gesture.
    const trayTop = traySlotEls[0].getBoundingClientRect().top;
    const touchLimit = e.pointerType === 'touch'
      ? (trayTop > metrics.boardRect.bottom ? trayTop : innerHeight)
      : null;

    // Defer drag sprite creation & lift until movement crosses touch-slop threshold so taps never jitter
    dragState = {
      slotIndex,
      piece,
      pieceEl,
      floatingEl: null,
      metrics,
      touchLimit,
      startX: e.clientX,
      startY: e.clientY,
      dragThreshold: e.pointerType === 'mouse' ? 6 : 8,
      moved: false,
      pointerId: e.pointerId,
      captureEl,
      row: null,
      col: null,
    };

    try {
      captureEl?.setPointerCapture?.(e.pointerId);
    } catch {
      // Safe no-op on browsers or synthetic events without pointer capture
    }

    pieceEl.classList.add('pressing');

    captureEl?.addEventListener('lostpointercapture', onGlobalPointerCancel);
    window.addEventListener('pointermove', onGlobalPointerMove, { passive: false });
    window.addEventListener('pointerup', onGlobalPointerUp);
    window.addEventListener('pointercancel', onGlobalPointerCancel);
  }

  // Whole-slot forgiving touch targets bound once on permanent tray slot containers
  const trayEl = document.getElementById('tray');
  traySlotEls.forEach((slotEl, idx) => {
    slotEl.addEventListener('animationend', (event) => {
      if (event.target === slotEl) slotEl.classList.remove('rejected');
    });
    slotEl.addEventListener('pointerdown', (e) => {
      const pieceEl = slotEl.querySelector<HTMLDivElement>('.tray-piece');
      if (pieceEl) onPiecePointerDown(e, idx, pieceEl, slotEl);
    });
  });

  // Prevent browser long-press / right-click menus on interactive game surfaces
  const preventContextMenu = (e: Event): void => {
    e.preventDefault();
  };
  if (boardFrameEl) boardFrameEl.addEventListener('contextmenu', preventContextMenu);
  if (trayEl) trayEl.addEventListener('contextmenu', preventContextMenu);
  function handleViewportChange(): void {
    board.invalidateMetrics();
    cancelDrag();
    clearPreview();
    renderTray();
  }

  // Event Listeners
  window.addEventListener('resize', handleViewportChange);
  window.addEventListener('orientationchange', handleViewportChange);
  window.visualViewport?.addEventListener('resize', handleViewportChange);
  window.addEventListener('touchcancel', () => {
    if (dragState) {
      returningSlotIndex = dragState.slotIndex;
      cancelDrag();
      clearPreview();
      renderTray();
    }
  });
  boardEl.addEventListener('pointermove', (e: PointerEvent) => {
    if (dragState || selectedSlot === null || !match.canPlay) return;
    const piece = tray[selectedSlot];
    if (!piece) return;
    const target = computeClickCoords(piece, e);
    if (target) showPreview(piece, target.r, target.c);
    else clearPreview();
  });

  boardEl.addEventListener('pointerleave', () => {
    if (!dragState) clearPreview();
  });

  boardEl.addEventListener('click', (e: MouseEvent) => {
    if (dragState || selectedSlot === null || !match.canPlay) return;
    const piece = tray[selectedSlot];
    if (!piece) return;
    const target = computeClickCoords(piece, e);
    if (target) {
      placePiece(selectedSlot, target.r, target.c);
    } else {
      rejectPlacement(selectedSlot);
    }
  });

  return {
    renderTray, cancel, deselect,
    get busy() { return Boolean(dragState || selectedSlot !== null); },
    escape() {
      if (dragState?.moved) returningSlotIndex = dragState.slotIndex;
      deselect();
      if (returningSlotIndex !== null) renderTray();
    },
  };
}
