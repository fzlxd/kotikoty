import { CAT_PALETTES, GRID_SIZE, TOP_BANNERS } from '../../core/constants';
import type { Match, Placement } from '../../core/match';
import type { CelebrationResult } from '../../types/game';
import type { FxManager } from '../../engine/fx';
import type { GameTimers } from '../../engine/gameTimers';
import { showCenterCallout, showTopBanner, triggerElementAnim } from '../renderer';
import type { BoardView } from './view';
import { boardFrameEl, boardEl } from '../elements';

const bannerLayerEl = document.getElementById('banner-layer');
const calloutsLayerEl = document.getElementById('callouts-layer')!;

export function createCelebrations(match: Match, board: BoardView, fx: FxManager, gameTimers: GameTimers) {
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
        if (!bannerLayerEl?.firstChild) showTopBanner(bannerLayerEl, TOP_BANNERS.NEW_RECORD);
      }, 1520);
    } else {
      showTopBanner(bannerLayerEl, TOP_BANNERS.NEW_RECORD);
    }
  }

  function clear(move: Placement, combo: number, celebration: CelebrationResult): number {
    const { groups: clearGroups, lines: linesCleared } = move;
    if (celebration.banner) showTopBanner(bannerLayerEl, celebration.banner);
    const placed = move.cells[0];
    const color = placed ? match.grid[placed.r][placed.c] : null;
    const palette = color === null ? ['#a1f2eb', '#62d8c8', '#ffffff'] : CAT_PALETTES[color].particle;
    boardEl.style.setProperty('--flash-color', palette[1]);
    const metrics = getBoardMetrics();
    const target = match.goal?.cat;
    const badge = target != null && !fx.reduced ? document.querySelector('#goal-label img')?.getBoundingClientRect() : null;
    let flights = 0;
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
        const delayMs = Math.round((1 - dist / maxDist) * 90);
        const zBias = Math.round((1 - dist / maxDist) * 4);

        if (badge && match.grid[r][c] === target && flights < 6) {
          const star = document.createElement('span');
          star.className = 'goal-star';
          star.textContent = '★';
          const x = c * metrics.stepX + metrics.cellW / 2;
          const y = r * metrics.stepY + metrics.cellH / 2;
          star.style.left = `${x}px`;
          star.style.top = `${y}px`;
          star.style.setProperty('--fly-x', `${badge.left + badge.width / 2 - metrics.originX - x}px`);
          star.style.setProperty('--fly-y', `${badge.top + badge.height / 2 - metrics.originY - y}px`);
          star.style.animationDelay = `${flights++ * 14}ms`;
          star.addEventListener('animationend', () => star.remove(), { once: true });
          calloutsLayerEl.append(star);
        }
        cell.classList.remove('just-placed');
        cell.style.setProperty('--clear-dx', `${dx.toFixed(1)}px`);
        cell.style.setProperty('--clear-dy', `${dy.toFixed(1)}px`);
        cell.style.setProperty('--clear-delay', `${delayMs}ms`);
        cell.style.setProperty('--clear-z', String(zBias));
        cell.classList.add('clearing');
      });

      gameTimers.schedule(() => {
        fx.spawnCenterRing(centerX, centerY, Math.min(metrics.cellW * 1.45, 78), palette[1]);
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
      }, 280);
    });

    // One burst per move, including intersections and parallel clears.
    gameTimers.schedule(() => {
      if (linesCleared > 1 || combo > 1) {
        fx.spawnStars(metrics.boardRect.width * popupXPercent / 100, metrics.boardRect.height * popupYPercent / 100,
          Math.min(24, 6 + linesCleared * 4 + combo), palette);
      }
      showCenterCallout(
        calloutsLayerEl,
        `+${move.points - move.cells.length}`,
        celebration.smallLabel,
        popupXPercent,
        popupYPercent,
        celebration.smallTier,
      );
    }, 205);
    return flights ? 480 : 320;
  }

  function allClear(): void {
    triggerElementAnim(boardFrameEl, 'board-mega');
    const bRect = boardEl.getBoundingClientRect();
    fx.spawnStars(bRect.width / 2, bRect.height / 2, 42, ['#C3EAFF', '#DFD0FF', '#FFD3A5', '#FFFFFF', '#F6C868']);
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
