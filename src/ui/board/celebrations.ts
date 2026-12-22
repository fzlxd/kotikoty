import { ALL_CLEAR_BONUS, GRID_SIZE, TOP_BANNERS } from '../../core/constants';
import type { Placement } from '../../core/match';
import type { CelebrationResult } from '../../types/game';
import type { FxManager } from '../../engine/fx';
import type { GameTimers } from '../../engine/gameTimers';
import { showCenterCallout, showTopBanner, triggerElementAnim } from '../renderer';
import type { BoardView } from './view';
import { boardFrameEl, boardEl } from '../elements';

const bannerLayerEl = document.getElementById('banner-layer');
const calloutsLayerEl = document.getElementById('callouts-layer')!;

export function createCelebrations(board: BoardView, fx: FxManager, gameTimers: GameTimers) {
  const { cellEls, getBoardMetrics } = board;
  boardFrameEl?.addEventListener('animationend', (event) => {
    if (event.target === boardFrameEl) boardFrameEl?.classList.remove('board-pop', 'board-mega');
  });

  function newRecord(suppressNewRecordBanner: boolean): void {
    const bRect = boardEl.getBoundingClientRect();
    fx.spawnSoapBubbles(bRect.left + bRect.width / 2, bRect.top + 36, 14, {
      spread: 42, minR: 5, maxR: 15, speedMin: 35, speedMax: 120, lift: 52, maxLifeMin: 0.75, maxLifeMax: 1.25,
    });
    if (suppressNewRecordBanner) {
      gameTimers.schedule(() => {
        showTopBanner(bannerLayerEl, TOP_BANNERS.NEW_RECORD);
      }, 1520);
    } else {
      showTopBanner(bannerLayerEl, TOP_BANNERS.NEW_RECORD);
    }
  }

  function clear(move: Placement, combo: number, celebration: CelebrationResult): void {
    const { groups: clearGroups, lines: linesCleared } = move;
    if (celebration.banner) showTopBanner(bannerLayerEl, celebration.banner);
    const metrics = getBoardMetrics();
    boardFrameEl?.classList.remove('board-pop', 'board-mega');
    if (linesCleared >= 3 || combo >= 4) {
      triggerElementAnim(boardFrameEl, 'board-mega');
    } else if (linesCleared >= 2 || combo >= 2) {
      triggerElementAnim(boardFrameEl, 'board-pop');
    }

    const avgCenterR = clearGroups.reduce((s, g) => s + g.centerR, 0) / clearGroups.length;
    const avgCenterC = clearGroups.reduce((s, g) => s + g.centerC, 0) / clearGroups.length;
    const popupXPercent = ((avgCenterC + 0.5) / GRID_SIZE) * 100;
    const popupYPercent = ((avgCenterR + 0.5) / GRID_SIZE) * 100;

    clearGroups.forEach((group) => {
      const maxDist = Math.max(
        0.5,
        ...group.cells.map(({ r, c }) => Math.hypot(r - group.centerR, c - group.centerC)),
      );
      const centerX = metrics.originX + group.centerC * metrics.stepX + metrics.cellW / 2;
      const centerY = metrics.originY + group.centerR * metrics.stepY + metrics.cellH / 2;

      group.cells.forEach(({ r, c }) => {
        const cell = cellEls[r][c];
        const dx = (group.centerC - c) * metrics.stepX;
        const dy = (group.centerR - r) * metrics.stepY;
        const dist = Math.hypot(r - group.centerR, c - group.centerC);
        const delayMs = Math.round((1 - dist / maxDist) * 150);
        const zBias = Math.round((1 - dist / maxDist) * 4);

        cell.classList.remove('just-placed');
        cell.style.setProperty('--clear-dx', `${dx.toFixed(1)}px`);
        cell.style.setProperty('--clear-dy', `${dy.toFixed(1)}px`);
        cell.style.setProperty('--clear-delay', `${delayMs}ms`);
        cell.style.setProperty('--clear-dur', '310ms');
        cell.style.setProperty('--clear-z', String(zBias));
        cell.classList.add('clearing');
      });

      gameTimers.schedule(() => {
        fx.spawnCenterRing(centerX, centerY, Math.min(metrics.cellW * 1.45, 78));
        fx.spawnSoapBubbles(centerX, centerY, 14 + linesCleared * 4, {
          spread: Math.min(metrics.cellW * 0.55, 28),
          minR: 6,
          maxR: 20,
          speedMin: 45,
          speedMax: 145,
          lift: 55,
          maxLifeMin: 0.75,
          maxLifeMax: 1.3,
        });
      }, 215);

      gameTimers.schedule(() => {
        fx.spawnSoapBubbles(centerX, centerY, 8 + linesCleared * 2, {
          spread: Math.min(metrics.cellW * 0.35, 16),
          minR: 5,
          maxR: 15,
          speedMin: 25,
          speedMax: 95,
          lift: 70,
          maxLifeMin: 0.7,
          maxLifeMax: 1.2,
        });
      }, 345);
    });

    // Points popup appears right at the bubble convergence center synced with the burst
    gameTimers.schedule(() => {
      showCenterCallout(
        calloutsLayerEl,
        `+${move.points}`,
        celebration.smallLabel,
        popupXPercent,
        popupYPercent,
        celebration.smallTier,
      );
    }, 205);
  }

  function allClear(): void {
    triggerElementAnim(boardFrameEl, 'board-mega');
    fx.spawnAllClearCelebration();
    const bRect = boardEl.getBoundingClientRect();
    fx.spawnCenterRing(bRect.left + bRect.width / 2, bRect.top + bRect.height / 2, bRect.width * 0.42);
    fx.spawnSoapBubbles(bRect.left + bRect.width / 2, bRect.top + bRect.height / 2, 28, {
      spread: 36,
      minR: 7,
      maxR: 22,
      speedMin: 55,
      speedMax: 190,
      lift: 62,
      maxLifeMin: 0.9,
      maxLifeMax: 1.5,
    });
    calloutsLayerEl.replaceChildren();
    showCenterCallout(calloutsLayerEl, `+${ALL_CLEAR_BONUS}`, 'Всё поле!', 50, 50, 'mega');
    showTopBanner(bannerLayerEl, TOP_BANNERS.ALL_CLEAR);
  }

  return {
    newRecord, clear, allClear,
    reset() {
      fx.clearBoardFx();
      boardFrameEl?.classList.remove('board-pop', 'board-mega');
      bannerLayerEl?.replaceChildren();
      calloutsLayerEl.replaceChildren();
    },
  };
}
