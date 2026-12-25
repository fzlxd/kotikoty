import { storageKey } from '../../src/core/constants.ts';
import assert from 'node:assert/strict';
import { chromium, firefox, webkit } from 'playwright';
import { preview } from 'vite';

const screens = [
  [280,600],[320,480],[320,568],[360,640],[375,667],[390,844],[393,852],[412,915],[430,932],
  [768,1024],[1024,1366],[480,320],[568,320],[667,375],[844,390],[1280,720],[1440,900],
  [1920,1080],[2560,1440],[3840,2160],
];

const server = process.argv[2] ? null : await preview({ preview: { host: '127.0.0.1', port: 0 } });
const issues = [];
try {
  for (const engine of [chromium, firefox, webkit]) {
    const browser = await engine.launch({
      channel: engine === chromium ? 'chrome' : undefined,
      args: ['--mute-audio'],
    });
    try {
      const page = await browser.newPage({ serviceWorkers: 'block', viewport: { width: 390, height: 844 } });
      page.setDefaultTimeout(7500);
      page.on('pageerror', e => issues.push(e.message));
      await page.route('**/api/**', route => {
        const params = new URL(route.request().url()).searchParams;
        const id = params.get('playerId') ?? route.request().postDataJSON().playerId;
        const journey = params.get('mode') === 'journey';
        const playerEntry = { id, level: journey ? 4 : undefined, name: 'СамыйПушистыйКотик', avatar: 4, score: 100000, maxCombo: 120 };
        const top = Array.from({ length: 10 }, (_, i) => ({
          ...playerEntry, level: journey ? 10 - Math.floor(i / 2) : undefined, id: String(i), score: 500000 - i, avatar: i % 5,
        }));
        return route.fulfill({ json: { top, playerEntry, playerRank: 11, totalPlayers: 11 } });
      });
      await page.addInitScript(() => {
        // Also disconnect output on engines that ignore the Chromium launch switch.
        AudioNode.prototype.connect = new Proxy(AudioNode.prototype.connect, {
          apply(target, node, args) {
            if (args[0] instanceof AudioDestinationNode) return args[0];
            return Reflect.apply(target, node, args);
          },
        });
        HTMLMediaElement.prototype.play = async function () { this.muted = true; };
        Math.random = () => 0.4934;
      });
      await page.goto(process.argv[2] || server.resolvedUrls.local[0]);
      await page.waitForSelector('#main-menu:not(.hidden)');
      await page.evaluate(key => localStorage.setItem(key, '9'), storageKey('kotikoty_stage_v1'));
      await page.reload();
      await page.waitForSelector('#main-menu:not(.hidden)');
      await page.evaluate(() => document.fonts.ready);
      assert.equal(await page.evaluate(() => Array.from(document.fonts).filter(f => f.status === 'loaded').length), 3);
      async function sweep(view, selectors, pairs = []) {
        for (const [width, height] of screens) {
          await page.setViewportSize({ width, height });
          const problems = await page.evaluate(async ({ selectors, pairs }) => {
            await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
            const errors = [];
            if (selectors.includes('#board')) {
              const board = document.querySelector('#board').getBoundingClientRect();
              const floor = document.querySelector('#floor').getBoundingClientRect();
              for (const edge of ['top', 'left', 'bottom', 'right']) {
                if (Math.abs(board[edge] - floor[edge]) > 1) errors.push('floor offset ' + edge);
              }
              if (innerWidth <= 430 && innerHeight > innerWidth && (board.width / innerWidth < .9 || board.width / innerWidth > .95)) errors.push('phone board width');
              if (innerWidth >= 768) {
                for (const flap of ['#flap-left', '#flap-right']) {
                  const rect = document.querySelector(flap).getBoundingClientRect();
                  if (rect.left < 0 || rect.right > innerWidth) errors.push(flap + ' cropped');
                }
              }
            }
            const elements = document.querySelectorAll(selectors);
            if (!elements.length) errors.push('missing: ' + selectors);
            for (const el of elements) {
              const r = el.getBoundingClientRect();
              if (!r.width || r.left < -1 || r.right > innerWidth + 1 || r.top < -1 || r.bottom > innerHeight + 1
                || el.scrollWidth > el.clientWidth + 2) errors.push([el.id || el.className, r.x, r.y, r.width, r.height, el.scrollWidth, el.clientWidth].join(':'));
            }
            for (const [first, second] of pairs) {
              const [a,b] = [first,second].map(s => document.querySelector(s).getBoundingClientRect());
              if (a.right > b.left + 1 && a.bottom > b.top + 1 && b.right > a.left + 1 && b.bottom > a.top + 1) {
                errors.push(first + ' / ' + second);
              }
            }
            return errors;
          }, {selectors, pairs});
          if (problems.length) issues.push([engine.name(), view, width, height, ...problems].join(' '));
        }
        await page.setViewportSize({width:390,height:844});
      }
      const capture = async name => {
        if (!process.env.KOTIKOTY_SHOTS || engine !== chromium) return;
        for (const [width, height] of [[390,844],[1280,800]]) {
          await page.setViewportSize({width, height});
          await page.waitForTimeout(400);
          await page.screenshot({path: process.env.KOTIKOTY_SHOTS + '/' + name + '-' + width + '.png'});
        }
        await page.setViewportSize({width:390,height:844});
      };
      await sweep('menu', '#main-menu h1, #main-menu button');
      await capture('menu');
      await page.click('button[data-mode=classic]');
      await page.click('#settings-btn');
      await page.click('#settings-rename-btn');
      for (const option of await page.locator('.avatar-option').all()) {
        await option.click();
        assert.equal(await option.getAttribute('aria-checked'), 'true');
      }
      await sweep('profile', '#name-modal .panel');
      await capture('profile');
      await page.fill('#player-name-input', 'СамыйПушистыйКотик');
      await page.click('#name-submit-btn');
      await sweep('settings', '#settings-modal .panel');
      await capture('settings');
      await page.click('#settings-done-btn');
      async function ranking(mode) {
        await page.click('#leaderboard-btn');
        await page.waitForSelector('.lb-separator', { state: 'attached' });
        assert.equal(await page.locator('.lb-row').count(), 11);
        assert.equal(await page.textContent('.lb-row.is-me .lb-rank'), '11');
        assert.equal(await page.textContent('.lb-separator'), '•••');
        if (mode === 'journey') assert.deepEqual((await page.locator('.lb-rank').allTextContents()).slice(0,4), ['1','1','3','3']);
        await sweep('ranking-' + mode, '#leaderboard-modal .panel');
        await capture('ranking-' + mode);
        await page.click('#leaderboard-done-btn');
      }
      await ranking('classic');
      await page.evaluate(() => {
        for (const el of document.querySelectorAll('#best-value, #score-value')) el.textContent = '500000';
      });
      const common = '.hud-heading,#leaderboard-btn,#settings-btn,#board,#tray,.tray-piece,#banner-layer';
      const pairs = [['#board','#tray'], ['#settings-btn','#board'], ['#leaderboard-btn','#board'], ['#tray','#banner-layer']];
      await sweep('classic', common + ',#score-value', [
        ...pairs, ['#leaderboard-btn','#score-value'], ['#score-value','#settings-btn'],
      ]);
      await page.locator('.tray-slot').first().click();
      await page.locator('.cell').last().click();
      await page.waitForSelector('.cell.filled:last-child');
      await capture('classic');
      await page.click('#settings-btn');
      await page.click('#to-menu-btn');
      await sweep('confirm', '#restart-modal .panel');
      await page.click('#confirm-restart-btn');
      await page.click('button[data-mode=journey]');
      await sweep('levels', '#levels-heading, #stages button,#menu-back', [['#levels-heading','#menu-back']]);
      await capture('levels');
      await page.click('[data-level="10"]');
      await sweep('journey', common + ',#level-back,#goals', [
        ...pairs, ['#level-back','#leaderboard-btn'], ['#leaderboard-btn','#goals'], ['#goals','#settings-btn'],
      ]);
      await capture('journey');
      await ranking('journey');
      console.log(engine.name(), browser.version(), screens.length, 'viewports');
    } finally { await browser.close(); }
  }
} finally { await server?.close(); }
assert.deepEqual(issues, []);
