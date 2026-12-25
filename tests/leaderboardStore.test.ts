import { execFile, spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { promisify } from 'node:util';
import { Redis, type Requester } from '@upstash/redis';
import { expect, it } from 'vitest';
import { readSnapshot, LEVELS_KEY, PROFILES_KEY, saveRecord, ZSET_KEY } from '../api/_leaderboardStore';
import { computeCompositeScore } from '../api/_leaderboardLogic';

const installed = ['redis-cli', 'redis-server'].every((bin) => spawnSync(bin, ['--version']).status === 0);

// Use the production SDK and execute its commands only on a private Unix socket.
// No IP listener, disk persistence or credentials from the environment.
it.skipIf(!installed)('keeps ownership and best results under concurrent saves', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'kotikoty-redis-'));
  const socket = join(dir, 'db.sock');
  const server = spawn('redis-server', [
    '--port', '0', '--unixsocket', socket, '--unixsocketperm', '700',
    '--dir', dir, '--save', '', '--appendonly', 'no',
  ], { stdio: 'ignore' });
  const exit = once(server, 'exit');
  const request: Requester['request'] = async ({ body }) => {
    const { stdout } = await promisify(execFile)('redis-cli', ['-s', socket, '--json', ...body as string[]]);
    if (stdout.startsWith('error:')) throw new Error(stdout);
    return { result: JSON.parse(stdout) };
  };
  const db = new Redis({ request });
  const input = {
    playerId: '550e8400-e29b-41d4-a716-446655440000', playerToken: 'a'.repeat(48),
    name: 'Луна 🐈‍⬛', score: 0, avatar: 2, maxCombo: 0,
  };
  try {
    for (let i = 0; i < 100 && !existsSync(socket); i++) await wait(10);
    // An older deployment may finish a write after the reset.
    await db.zadd('kotikoty:lb:zset', { score: 999, member: input.playerId });
    await db.zadd('kotikoty:lb:levels', { score: 999, member: input.playerId });
    await db.hset('kotikoty:lb:profiles', { [input.playerId]: 'obsolete' });
    for (const journey of [false, true]) {
      expect(await readSnapshot(db, input.playerId, journey)).toEqual({
        top: [], totalPlayers: 0, playerEntry: null, playerRank: null,
      });
    }
    expect(await saveRecord(db, input)).toBe('ignored_zero');
    expect(await db.zcard(ZSET_KEY)).toBe(0);
    const results = await Promise.all([
      saveRecord(db, { ...input, score: 704, maxCombo: 2 }),
      saveRecord(db, { ...input, score: 510, maxCombo: 6 }),
      saveRecord(db, { ...input, score: 125, maxCombo: 1 }),
    ]);
    expect(results).toEqual(['saved', 'saved', 'saved']);
    expect(await saveRecord(db, { ...input, playerToken: 'b'.repeat(48), score: 900 })).toBe('forbidden');
    expect(await db.hget(PROFILES_KEY, input.playerId)).toMatchObject({
      score: 704, maxCombo: 6, name: input.name,
    });
    expect(Number(await db.zscore(ZSET_KEY, input.playerId))).toBe(computeCompositeScore(704, 6));
    expect(await db.zcard(ZSET_KEY)).toBe(1);
    const later = { ...input, playerId: '550e8400-e29b-41d4-a716-446655440001', name: 'Лиса', level: 4, completedAt: 2000 };
    // The earlier completion arrives last after reconnecting.
    await saveRecord(db, later);
    await Promise.all([
      saveRecord(db, { ...input, level: 4, completedAt: 1000 }),
      saveRecord(db, { ...input, level: 3, score: 800 }),
    ]);
    await saveRecord(db, { ...input, name: 'Луна', level: 4 });
    expect(await db.zcard(ZSET_KEY)).toBe(1);
    expect(await db.zcard(LEVELS_KEY)).toBe(2);
    const tied = await readSnapshot(db, input.playerId, true);
    expect(tied.top.map(p => [p.name, p.level])).toEqual([['Лиса', 4], ['Луна', 4]]);
    expect(tied.playerRank).toBe(1);
    expect((await readSnapshot(db, input.playerId)).top[0]).toMatchObject({ score: 800, maxCombo: 6 });
    expect(await saveRecord(db, { ...input, playerToken: 'c'.repeat(48), level: 9 })).toBe('forbidden');
    await saveRecord(db, { ...later, level: 5 });
    expect((await readSnapshot(db, input.playerId, true)).playerRank).toBe(2);
    for (let i = 2; i < 13; i++) {
      await saveRecord(db, { ...later, playerId: later.playerId.slice(0, -2) + String(i).padStart(2, '0') });
    }
    const outside = await readSnapshot(db, input.playerId, true);
    expect(outside.top).toHaveLength(10);
    expect(outside.top.some(p => p.id === input.playerId)).toBe(false);
    expect(outside.playerRank).toBe(2);
  } finally {
    server.kill('SIGTERM');
    await exit;
    rmSync(dir, { recursive: true, force: true });
  }
});
