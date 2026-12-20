import { CAT_PALETTES } from './constants.js';
import { sanitizePlayerName } from './storage.js';

export function createCatTileElement(catType, { extraClass = '', includeShine = true } = {}) {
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

export function triggerElementAnim(el, cls) {
  if (!el) return;
  el.classList.remove(cls);
  void el.offsetWidth;
  el.classList.add(cls);
}

// Pure DOM construction (textContent only) — 100% immune to XSS
export function renderLeaderboardList(listEl, leaderboard, activePlayerName) {
  if (!listEl) return;
  listEl.replaceChildren();
  const activeKey = sanitizePlayerName(activePlayerName).toLowerCase();
  const top = leaderboard.slice(0, 10);
  const activeIdx = activeKey
    ? leaderboard.findIndex((item) => !item.seeded && item.name.toLowerCase() === activeKey)
    : -1;

  const buildRow = (entry, rankNum) => {
    const isMe = !entry.seeded && activeKey && entry.name.toLowerCase() === activeKey;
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

  if (activeIdx >= 10) {
    const sep = document.createElement('li');
    sep.className = 'lb-separator';
    sep.setAttribute('aria-hidden', 'true');
    sep.textContent = '•••';
    listEl.appendChild(sep);
    listEl.appendChild(buildRow(leaderboard[activeIdx], activeIdx + 1));
  }
}

export function showCenterCallout(calloutsLayerEl, ptsText, labelText, xPercent = 50, yPercent = 50, tier = '1') {
  if (!calloutsLayerEl) return;
  const el = document.createElement('div');
  el.className = `callout callout-tier-${tier}`;
  el.style.left = `${Math.max(16, Math.min(84, xPercent))}%`;
  el.style.top = `${Math.max(14, Math.min(86, yPercent))}%`;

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
  setTimeout(() => el.remove(), 1100);
}

export function showTopBanner(bannerLayerEl, { kicker, title, tier = '2' }) {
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
  setTimeout(() => {
    if (card.parentElement === bannerLayerEl) card.remove();
  }, 1520);
}

export function createScoreAnimator(scoreEl, bestEl) {
  let displayedScore = 0;
  let displayedBest = 0;
  let rafId = null;

  return {
    sync(targetScore, targetBest, instant = false) {
      if (instant) {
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

      const tick = (now) => {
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
    cancel() {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
    },
  };
}
