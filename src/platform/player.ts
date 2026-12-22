import {
  getLeaderboardEntry, loadBestScore, loadLeaderboard, loadPlayerAvatar, loadPlayerName,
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
  let best = Math.max(storedBest, entry?.score ?? 0);
  if (best !== storedBest) saveBestScore(best);
  if (name) {
    savePlayerAvatar(avatar);
    if (!entry || entry.score !== best || entry.avatar !== avatar) record(best, entry?.maxCombo ?? 0);
  }

  function record(score: number, maxCombo: number): void {
    if (score > best) best = saveBestScore(score);
    if (name) leaderboard = upsertPlayerScore(leaderboard, name, best, maxCombo, avatar).leaderboard;
  }

  function edit(newName: string, newAvatar: number, maxCombo: number): void {
    const updated = updatePlayerProfile(leaderboard, name, newName, newAvatar, best, maxCombo);
    name = newName;
    avatar = newAvatar;
    leaderboard = updated.leaderboard;
    best = updated.bestScore;
  }

  return {
    get name() { return name; },
    get avatar() { return avatar; },
    get best() { return best; },
    get leaderboard() { return leaderboard; },
    record, edit,
  };
}

export type Player = ReturnType<typeof loadPlayer>;
