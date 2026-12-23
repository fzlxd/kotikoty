import type { BoardMetrics, CelebrationBanner, LeaderboardEntry, TrayPiece } from '../types/game';
import { TOP_LIMIT } from '../core/leaderboard';
import { CAT_PALETTES } from '../core/constants';
import { sanitizePlayerName } from '../platform/storage';

interface CatTileOptions {
  extraClass?: string;
  includeShine?: boolean;
}

interface ScoreAnimator {
  sync(targetScore: number, targetBest: number, instant?: boolean): void;
}

export function createCatTileElement(
  catType: number,
  { extraClass = '', includeShine = true }: CatTileOptions = {},
): HTMLDivElement {
  const cat = CAT_PALETTES[catType] || CAT_PALETTES[4];
  const tile = document.createElement('div');
  tile.className = extraClass ? `cat-tile cat-${catType} ${extraClass}` : `cat-tile cat-${catType}`;

  const img = document.createElement('img');
  img.className = 'cat-photo';
  img.src = cat.src;
  img.alt = '';
  img.draggable = false;
  tile.appendChild(img);

  if (includeShine) {
    const shine = document.createElement('span');
    shine.className = 'cat-shine';
    shine.setAttribute('aria-hidden', 'true');
    tile.appendChild(shine);

    const glint = document.createElement('span');
    glint.className = 'cat-glint';
    glint.setAttribute('aria-hidden', 'true');
    tile.appendChild(glint);
  }
  return tile;
}

export function createPieceGrid(piece: TrayPiece, className: string, metrics?: BoardMetrics): HTMLDivElement {
  const el = document.createElement('div');
  el.className = className;
  if (metrics) {
    el.style.gridTemplateColumns = `repeat(${piece.cols}, ${metrics.cellW}px)`;
    el.style.gridTemplateRows = `repeat(${piece.rows}, ${metrics.cellH}px)`;
    el.style.columnGap = `${metrics.gapX}px`;
    el.style.rowGap = `${metrics.gapY}px`;
  }
  for (const row of piece.matrix) {
    for (const filled of row) {
      if (filled) el.appendChild(createCatTileElement(piece.color, { includeShine: !!metrics }));
      else {
        const gap = document.createElement('div');
        gap.className = 'piece-gap';
        el.appendChild(gap);
      }
    }
  }
  return el;
}

export function triggerElementAnim(el: HTMLElement | null, cls: string): void {
  if (!el) return;
  el.classList.add(cls);
}

interface RenderLeaderboardOptions {
  activePlayerId?: string;
  playerRank?: number | null;
  playerEntry?: LeaderboardEntry | null;
}

// Player names and scores are always inserted as text.
export function renderLeaderboardList(
  listEl: HTMLElement | null,
  leaderboard: readonly LeaderboardEntry[],
  activePlayerName: string,
  options: RenderLeaderboardOptions = {},
): void {
  if (!listEl) return;
  listEl.replaceChildren();
  if (leaderboard.length === 0) {
    const empty = document.createElement('li');
    empty.className = 'lb-empty';
    empty.textContent = 'Пока нет рекордов — сыграй первую партию и стань #1!';
    listEl.appendChild(empty);
    return;
  }

  const activeKey = sanitizePlayerName(activePlayerName).toLowerCase();
  const activeId = options.activePlayerId || '';
  const isEntryMe = (entry: LeaderboardEntry): boolean => {
    if (activeId && entry.id) return entry.id === activeId;
    return Boolean(activeKey) && entry.name.toLowerCase() === activeKey;
  };
  const top = leaderboard.slice(0, TOP_LIMIT);
  const activeIdx = leaderboard.findIndex(isEntryMe);

  const buildRow = (entry: LeaderboardEntry, rankNum: number): HTMLLIElement => {
    const isMe = isEntryMe(entry);
    const li = document.createElement('li');
    li.className = isMe ? 'lb-row is-me' : 'lb-row';

    const rank = document.createElement('span');
    rank.className = rankNum <= 3 ? `lb-rank rank-${rankNum}` : 'lb-rank';
    rank.textContent = String(rankNum);

    const avatar = document.createElement('span');
    avatar.className = 'lb-avatar';
    avatar.setAttribute('aria-hidden', 'true');
    const avatarImg = document.createElement('img');
    avatarImg.src = (CAT_PALETTES[entry.avatar] || CAT_PALETTES[4]).src;
    avatarImg.alt = '';
    avatarImg.draggable = false;
    avatar.appendChild(avatarImg);

    const nameWrap = document.createElement('span');
    nameWrap.className = 'lb-name-wrap';

    const nameLine = document.createElement('span');
    nameLine.className = 'lb-name-line';

    const nameSpan = document.createElement('span');
    nameSpan.className = 'lb-name';
    nameSpan.textContent = entry.name;
    nameLine.appendChild(nameSpan);

    if (isMe) {
      const badge = document.createElement('span');
      badge.className = 'lb-you-badge';
      badge.textContent = 'Вы';
      nameLine.appendChild(badge);
    }

    const comboSpan = document.createElement('span');
    comboSpan.className = 'lb-combo';
    comboSpan.textContent = entry.maxCombo >= 2 ? `Макс. комбо ×${entry.maxCombo}` : 'Участник';

    nameWrap.append(nameLine, comboSpan);

    const scoreSpan = document.createElement('span');
    scoreSpan.className = 'lb-score';
    scoreSpan.textContent = String(entry.score);

    li.append(rank, avatar, nameWrap, scoreSpan);
    return li;
  };

  top.forEach((entry, idx) => {
    listEl.appendChild(buildRow(entry, idx + 1));
  });

  const ownEntry = activeIdx >= TOP_LIMIT ? leaderboard[activeIdx] : options.playerEntry;
  const rank = activeIdx >= 0 ? activeIdx + 1 : options.playerRank;
  if (ownEntry && rank && rank > TOP_LIMIT) {
    const sep = document.createElement('li');
    sep.className = 'lb-separator';
    sep.setAttribute('aria-hidden', 'true');
    sep.textContent = '•••';
    listEl.appendChild(sep);
    listEl.appendChild(buildRow(ownEntry, rank));
  }
}

export function showCenterCallout(
  calloutsLayerEl: HTMLElement | null,
  ptsText: string,
  labelText: string,
  xPercent = 50,
  yPercent = 50,
  tier = '1',
): void {
  if (!calloutsLayerEl) return;
  const el = document.createElement('div');
  el.className = `callout callout-tier-${tier}`;
  el.style.left = `${Math.max(16, Math.min(84, xPercent))}%`;
  // Leave room for the entire rising label below the combo bar, even on a short board.
  el.style.top = `max(${tier === '1' ? 80 : 100}px, ${Math.min(86, yPercent)}%)`;

  if (ptsText) {
    const pts = document.createElement('span');
    pts.className = 'callout-pts';
    pts.textContent = ptsText;
    el.appendChild(pts);
  }
  if (labelText) {
    const label = document.createElement('span');
    label.className = 'callout-label';
    label.textContent = labelText;
    el.appendChild(label);
  }

  calloutsLayerEl.appendChild(el);
  el.addEventListener('animationend', () => el.remove(), { once: true });
}

export function showTopBanner(bannerLayerEl: HTMLElement | null, { kicker, title, tier = '2' }: CelebrationBanner): void {
  if (!bannerLayerEl || !title) return;
  // Replace active banner cleanly so strong combos never stack awkwardly
  bannerLayerEl.replaceChildren();

  const card = document.createElement('div');
  card.className = `top-banner banner-tier-${tier}`;

  if (kicker) {
    const kickerEl = document.createElement('span');
    kickerEl.className = 'top-banner-kicker';
    kickerEl.textContent = kicker;
    card.appendChild(kickerEl);
  }

  const titleEl = document.createElement('span');
  titleEl.className = 'top-banner-title';
  titleEl.textContent = title;
  card.appendChild(titleEl);

  bannerLayerEl.appendChild(card);
  card.addEventListener('animationend', (event) => {
    if (event.target === card && !event.pseudoElement) card.remove();
  });
}

export function createScoreAnimator(scoreEl: HTMLElement, bestEl: HTMLElement): ScoreAnimator {
  let displayedScore = 0;
  let displayedBest = 0;
  let rafId: number | null = null;

  return {
    sync(targetScore: number, targetBest: number, instant = false): void {
      if (instant || matchMedia('(prefers-reduced-motion: reduce)').matches) {
        if (rafId !== null) {
          cancelAnimationFrame(rafId);
          rafId = null;
        }
        displayedScore = targetScore;
        displayedBest = targetBest;
        scoreEl.textContent = String(targetScore);
        bestEl.textContent = String(targetBest);
        return;
      }
      if (displayedScore === targetScore && displayedBest === targetBest) return;
      if (rafId !== null) cancelAnimationFrame(rafId);
      const startScore = displayedScore;
      const startBest = displayedBest;
      const startAt = performance.now();
      const duration = 220;

      const tick = (now: number): void => {
        const p = Math.min(1, (now - startAt) / duration);
        const eased = 1 - Math.pow(1 - p, 3);
        displayedScore = Math.round(startScore + (targetScore - startScore) * eased);
        displayedBest = Math.round(startBest + (targetBest - startBest) * eased);
        scoreEl.textContent = String(displayedScore);
        bestEl.textContent = String(displayedBest);
        if (p < 1) {
          rafId = requestAnimationFrame(tick);
        } else {
          rafId = null;
          displayedScore = targetScore;
          displayedBest = targetBest;
          scoreEl.textContent = String(targetScore);
          bestEl.textContent = String(targetBest);
        }
      };
      rafId = requestAnimationFrame(tick);
    },
  };
}
