import {
  getLeaderboardEntry, loadBestScore, loadGuestCombo, saveGuestCombo, loadLeaderboard, loadPlayerAvatar, loadPlayerName,
  saveBestScore, savePlayerAvatar, updatePlayerProfile, upsertPlayerScore,
} from './storage';

// The best and the named row are persisted separately. If a previous write
// was interrupted, use the larger valid value and repair the stale copy.
export function loadPlayer() {
  let leaderboard = loadLeaderboard();
  let name = loadPlayerName();
  let avatar = loadPlayerAvatar(name);
  const storedBest = loadBestScore();
  const entry = getLeaderboardEntry(leaderboard, name);
  let guestCombo = name ? 0 : loadGuestCombo();
  let best = Math.max(storedBest, entry?.score ?? 0);
  if (best !== storedBest) saveBestScore(best);
  if (name) {
    savePlayerAvatar(avatar);
    if (!entry || entry.score !== best || entry.avatar !== avatar) record(best, entry?.maxCombo ?? 0);
  }

  function record(score: number, maxCombo: number): void {
    if (score > best) best = saveBestScore(score);
    if (!name && maxCombo > guestCombo) {
      guestCombo = maxCombo;
      saveGuestCombo(guestCombo);
    }
    if (name) leaderboard = upsertPlayerScore(leaderboard, name, best, maxCombo, avatar).leaderboard;
  }

  function edit(newName: string, newAvatar: number, maxCombo: number): void {
    const updated = updatePlayerProfile(leaderboard, name, newName, newAvatar, best, Math.max(guestCombo, maxCombo));
    if (guestCombo) saveGuestCombo(0);
    guestCombo = 0;
    name = newName;
    avatar = newAvatar;
    leaderboard = updated.leaderboard;
    best = updated.bestScore;
  }

  return {
    get name() { return name; },
    get avatar() { return avatar; },
    get maxCombo() { return getLeaderboardEntry(leaderboard, name)?.maxCombo ?? guestCombo; },
    get best() { return best; },
    get leaderboard() { return leaderboard; },
    record, edit,
  };
}

export type Player = ReturnType<typeof loadPlayer>;
