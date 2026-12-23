import type { Match } from '../../core/match';
import { family } from '../../core/shelves';
import type { AudioManager } from '../../engine/audio';
import type { NativeBridge } from '../../platform/nativeBridge';
import { boardEl } from '../elements';
import { createCatTileElement } from '../renderer';
import type { BoardView } from './view';

type Phase = NonNullable<ReturnType<Match['advanceShelf']>>;

export function bindShelves(match: Match, board: BoardView, audio: AudioManager, native: NativeBridge, advance: () => void) {
  const forecast = document.getElementById('forecast')!;
  const note = document.getElementById('shelf-note')!;
  type Selection = { r: number; c: number; cells: HTMLElement[] };
  let selected: Selection | null = null;
  let drag: Selection & { id: number; x: number; y: number; step: number; min: number; max: number; toggle: boolean } | null = null;

  function render(phase?: Phase) {
    board.reset();
    const danger = match.grid[0].some(v => v !== null);
    note.textContent = danger ? 'Последний шанс собрать ряд' : 'Следующий ряд';
    note.classList.toggle('danger', danger);
    board.cellEls.forEach((row, r) => row.forEach((cell, c) => {
      const color = match.grid[r][c];
      if (color === null) return;
      if (color === match.grid[r][c + 1]) cell.classList.add('joined');
      const distance = phase?.rise ? -1 : phase?.falls?.find(f => f.r === r && c >= f.left && c <= f.right)?.distance;
      if (distance) {
        cell.style.setProperty('--drop', String(-distance));
        cell.classList.add('falling');
      }
    }));
    if (!phase || phase.rise) {
      forecast.replaceChildren(...match.forecast.map(color =>
        color === null ? document.createElement('span') : createCatTileElement(color, { includeShine: false })));
    }
  }

  function cancel() {
    const selection = selected ?? drag;
    if (!selection) return;
    for (const cell of selection.cells) {
      cell.classList.remove('sliding');
      cell.style.removeProperty('transform');
    }
    selected = null;
    if (!drag) return;
    const { id } = drag;
    drag = null;
    if (boardEl.hasPointerCapture(id)) boardEl.releasePointerCapture(id);
  }

  function commit({ r, c, cells }: Selection, delta: number) {
    cancel();
    if (match.slide(r, c, delta)) {
      render();
      audio.sfx.place();
      native.hapticPlace();
      advance();
    } else {
      for (const cell of cells) cell.classList.add('blocked');
      audio.sfx.invalid();
      native.hapticInvalid();
    }
  }

  boardEl.addEventListener('animationend', e => {
    if (e.target instanceof HTMLElement) e.target.classList.remove('blocked');
  });

  boardEl.addEventListener('click', e => {
    if (!selected || !match.canPlay) return;
    const dest = (e.target as Element).closest<HTMLElement>('.cell:not(.filled)');
    if (!dest) return;
    const r = Number(dest.dataset.row), c = Number(dest.dataset.col);
    if (selected.r !== r) return cancel();
    const { left, right } = family(match.grid[r], selected.c);
    commit(selected, c < left ? c - left : c - right);
  });

  boardEl.addEventListener('pointerdown', e => {
    if (match.mode !== 'shelves' || !match.canPlay || drag || e.button !== 0 || !e.isPrimary) return;
    const cell = (e.target as Element).closest<HTMLElement>('.cell');
    if (!cell) return;
    const r = Number(cell.dataset.row), c = Number(cell.dataset.col);
    if (match.grid[r][c] === null) return;
    e.preventDefault();
    const toggle = Boolean(selected?.cells.includes(cell));
    cancel();
    const { left, right, min, max } = family(match.grid[r], c);
    const cells = board.cellEls[r].slice(left, right + 1);
    try { boardEl.setPointerCapture(e.pointerId); } catch { return; }
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, toggle, step: board.getBoardMetrics().stepX, r, c, cells, min, max };
    for (const tile of cells) {
      tile.classList.remove('blocked');
      tile.classList.add('sliding');
    }
    audio.ensureAudio();
    audio.sfx.pick();
    native.hapticPick();
  });

  function offset(x: number) {
    if (!drag) return 0;
    const { min, max } = drag;
    return Math.max(min, Math.min(max, (x - drag.x) / drag.step));
  }

  boardEl.addEventListener('pointermove', e => {
    if (!drag || drag.id !== e.pointerId) return;
    if (e.pointerType === 'mouse' && e.buttons === 0) return cancel();
    const dx = offset(e.clientX) * drag.step;
    for (const cell of drag.cells) cell.style.transform = `translateX(${dx}px)`;
  });
  boardEl.addEventListener('pointerup', e => {
    if (!drag || drag.id !== e.pointerId) return;
    if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 6 && (drag.min || drag.max)) {
      if (drag.toggle) return cancel();
      selected = drag;
      drag = null;
      for (const cell of selected.cells) cell.style.removeProperty('transform');
      return;
    }
    commit(drag, Math.round(offset(e.clientX)));
  });
  for (const event of ['pointercancel', 'lostpointercapture'] as const) {
    boardEl.addEventListener(event, e => {
      if (drag?.id === e.pointerId) cancel();
    });
  }
  return { render, cancel, get dragging() { return Boolean(drag); } };
}
