import { it, vi } from 'vitest';
import { strict as assert } from 'node:assert';
import { generateBalancedTray } from '../src/core/balance';
import { SHAPES } from '../src/core/constants';
import { LEVEL_COUNT } from '../src/core/journey';
import { createMatch } from '../src/core/match';
import { canPlace, getBoardOccupancy } from '../src/core/rules';
import { dropFamilies, family } from '../src/core/shelves';

const runs = Number(process.env.SIMULATION_RUNS ?? 10);

it('plays all additional modes with reproducible moves, checking saves, gravity and ranking', () => {
  let seed = 937;
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const rng = vi.spyOn(Math, 'random').mockImplementation(random);
  let wins = 0, cascades = 0, rises = 0, timeouts = 0;
  try {
    const m = createMatch();
    for (let game = 0; game < runs; game++) {
      for (const mode of ['journey', 'sprint', 'shelves'] as const) {
        const level = mode === 'journey' ? game % LEVEL_COUNT + 1 : 0;
        m.reset(mode, level);
        const limit = 1 + game % 35;
        for (let turn = 1; !m.gameOver; turn++) {
          assert.ok(turn < 1000);
          const choices: [number, number, number][] = [];
          if (mode === 'shelves') {
            m.grid.forEach((row, r) => row.forEach((v, c) => {
              if (v === null || row[c - 1] === v) return;
              const { min, max } = family(row, c);
              for (let d = min; d <= max; d++) if (d) choices.push([r,c,d]);
            }));
            assert.ok(choices.length);
            assert.ok(m.slide(...choices[Math.floor(random() * choices.length)]));
            let forecast = m.forecast;
            let phases = 0;
            let raised = false, emptied = false;
            for (let phase = m.advanceShelf(); phase; phase = m.advanceShelf()) {
              assert.ok(++phases < 50);
              if (phase.clear) {
                if (m.combo > 1) cascades++;
                emptied = !!m.settle(phase.clear)?.allClear;
              }
              if (phase.rise) {
                assert.ok(!raised || emptied);
                raised = true;
                emptied = false;
                rises++;
                assert.equal(m.grid[7], forecast);
                forecast = m.forecast;
              }
            }
            assert.equal(dropFamilies(m.grid).length, 0);
            assert.ok(m.grid.every(row => row.includes(null)));
          } else {
            m.tray.forEach((piece, i) => {
              if (!piece) return;
              for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
                if (canPlace(piece.matrix, r, c, m.grid)) choices.push([i, r, c]);
              }
            });
            assert.ok(choices.length);
            const move = m.place(...choices[Math.floor(random() * choices.length)])!;
            const cat = m.goal?.cat;
            const gems = move.groups.flatMap(g => g.cells).filter(({r,c}) => m.grid[r][c] === cat).length;
            const prev = m.goal?.progress ?? 0;
            if (mode === 'sprint' && turn === limit) { m.expire(); timeouts++; }
            m.settle(move);
            if (m.goal) {
              const raw = cat === null ? m.stats.totalScore : prev + gems;
              assert.equal(m.goal.progress, Math.min(m.goal.target, raw));
              if (m.won()) wins++;
            }
          }
          assert.equal(m.rankedCombo, 0);
          if (turn === 3 && !m.gameOver) {
            const left = mode === 'sprint' ? 200000 : 0;
            const save = m.checkpoint(left, false);
            assert.ok(save);
            m.reset(mode, level, save);
            assert.deepEqual(m.checkpoint(left, false), save);
          }
        }
        assert.equal(m.checkpoint(0, false), null);
      }
    }
    if (runs >= 100) console.info(JSON.stringify({ runsPerExtraMode: runs, wins, timeouts, cascades, rises }));
  } finally { rng.mockRestore(); }
}, 180_000);

it('checks scoring and game over through reproducible random legal games', () => {
  let seed = 233;
  const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const rng = vi.spyOn(Math, 'random').mockImplementation(random);
  const counts = SHAPES.map(() => 0);
  let deals = 0, crowded = 0, rescues = 0, blocked = 0;
  const moves: number[] = [], scores: number[] = [];
  try {
    for (let game = 0; game < runs; game++) {
      const match = createMatch((params) => {
        let issued = 0;
        const pieces = generateBalancedTray({ ...params, makePieceId: () => {
          issued++;
          return params.makePieceId();
        } });
        deals++;
        if (getBoardOccupancy(params.grid) >= 0.55) crowded++;
        if (issued > 32 * 3) rescues++;
        for (const piece of pieces) {
          const index = SHAPES.findIndex(s => s.matrix === piece.matrix);
          assert.ok(SHAPES[index].minScore <= params.score);
          counts[index]++;
        }
        return pieces;
      });
      let score = 0, combo = 0, grace = 0, turn = 0;
      for (;;) {
        const choices: [number, number, number][] = [];
        match.tray.forEach((piece, slot) => {
          if (!piece) return;
          for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
            if (canPlace(piece.matrix, r, c, match.grid)) choices.push([slot, r, c]);
          }
        });
        assert.equal(match.gameOver, choices.length === 0);
        if (!choices.length) {
          if (match.tray.every(Boolean)) blocked++;
          break;
        }
        assert.ok(++turn <= 1000);
        const move = match.place(...choices[Math.floor(random() * choices.length)])!;
        const rows = match.grid.filter(row => !row.includes(null)).length;
        const cols = match.grid[0].filter((_, c) => match.grid.every(row => row[c] !== null)).length;
        const lines = rows + cols;
        assert.equal(move.lines, lines);
        if (lines) { combo++; grace = 3; }
        else if (grace && --grace === 0) combo = 0;
        assert.equal(match.combo, combo);
        const allClear = match.grid.flat().filter(v => v !== null).length === 8 * lines - rows * cols;
        score += move.cells.length + 10 * lines ** 2 * combo + (allClear ? 360 : 0);
        assert.equal(match.settle(move)?.allClear, allClear);
        assert.equal(match.stats.totalScore, score);
      }
      moves.push(turn);
      scores.push(score);
    }
    if (runs >= 100) {
      const stats = (data: number[]) => {
        data.sort((a, b) => a - b);
        return { mean: data.reduce((a, b) => a + b) / runs, p10: data[Math.floor(runs * .1)],
          median: data[Math.floor(runs / 2)], p90: data[Math.floor(runs * .9)] };
      };
      console.info(JSON.stringify({ runs, moves: stats(moves), scores: stats(scores), deals, crowded, rescues, blocked, counts }));
    }
  } finally {
    rng.mockRestore();
  }
}, 180_000);
