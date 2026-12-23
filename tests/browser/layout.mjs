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
        const id = new URL(route.request().url()).searchParams.get('playerId');
        const playerEntry = { id, name: 'СамыйПушистыйКотик', avatar: 4, score: 100000, maxCombo: 120 };
        const top = Array.from({ length: 10 }, (_, i) => ({
          ...playerEntry, id: String(i), score: 500000 - i, avatar: i % 5,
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
      await page.waitForSelector('#loader-play-btn');
      await page.evaluate(() => document.fonts.ready);
      assert.equal(await page.evaluate(() => Array.from(document.fonts).filter(f => f.status === 'loaded').length), 3);
      async function sweep(view, selectors, pairs = []) {
        for (const [width, height] of screens) {
          await page.setViewportSize({ width, height });
          const problems = await page.evaluate(async ({ selectors, pairs }) => {
            await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
            const errors = [];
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
      await page.waitForTimeout(450);
      await sweep('splash', '.loader-icon-cat,.loader-logo,#loader-play-btn');
      await page.click('#loader-play-btn');
      await page.waitForSelector('#player-name-input');
      for (const option of await page.locator('.avatar-option').all()) {
        await option.click();
        assert.equal(await option.getAttribute('aria-checked'), 'true');
      }
      await sweep('profile', '.name-card');
      await page.fill('#player-name-input', 'СамыйПушистыйКотик');
      await page.click('#name-submit-btn');
      await page.click('#settings-btn');
      await page.waitForTimeout(300);
      await sweep('settings', '.settings-card');
      await page.click('#settings-done-btn');
      await page.click('#leaderboard-btn');
      await page.waitForTimeout(300);
      await page.waitForSelector('.lb-row.is-me', { state: 'attached' });
      assert.equal(await page.locator('.lb-row').count(), 11);
      assert.equal(await page.textContent('.lb-row.is-me .lb-rank'), '11');
      assert.equal(await page.textContent('.lb-separator'), '•••');
      await sweep('ranking', '.leaderboard-card,.leaderboard-list');
      await page.click('#leaderboard-done-btn');
      await page.click('#modes-btn');
      await page.waitForTimeout(300);
      await sweep('modes', '#mode-modal .modal-card');
      await page.click('button[data-mode="journey"]');
      await page.waitForTimeout(300);
      await sweep('levels', '#journey-modal .modal-card');
      await page.click('#stages button:enabled');
      await sweep('journey', '#goal-value,#modes-btn,.brand-title,.hud,.tray', [
        ['#modes-btn', '.brand-title'], ['.scores', '.hud-actions'], ['.brand-title', '#mode-name'],
      ]);
      await page.click('#modes-btn');
      await page.click('button[data-mode="shelves"]');
      await sweep('shelves', '#forecast,#shelf-hint,.tray,.hud,.board-frame', [
        ['.board-frame', '.tray'], ['.brand-title', '#mode-name'],
      ]);
      await page.locator('.cell').nth(50).click();
      await page.locator('.cell').nth(52).click();
      await page.waitForSelector('.cell.clearing');
      await page.waitForSelector('.cell.clearing', { state: 'detached' });
      await page.click('#modes-btn');
      await page.click('button[data-mode="sprint"]');
      await page.waitForTimeout(300);
      await sweep('confirm', '#restart-modal .modal-card');
      await page.click('#confirm-restart-btn');
      await page.evaluate(() => { document.querySelector('#sprint-best').textContent = '500000'; });
      await sweep('sprint', '#goal-label,#goal-value,.hud,.tray,.board-frame', [
        ['.scores', '.hud-actions'], ['.brand-title', '.mode-summary'], ['.mode-summary', '.hud'],
      ]);
      await page.click('#modes-btn');
      await page.click('button[data-mode="classic"]');
      await page.evaluate(() => {
        for (const el of document.querySelectorAll('.score-num')) el.textContent = '500000';
      });
      await sweep('game', '.brand-title,.hud,.scores,.hud-actions,.board-frame,.tray,.tray-piece', [
        ['.scores', '.hud-actions'], ['.board-frame', '.tray'], ['.hud', '.board-frame'], ['.hud', '.tray'],
      ]);
      await page.locator('.tray-slot').first().click();
      await page.locator('.cell').last().click();
      await page.waitForSelector('.cell.filled:last-child');
      console.log(engine.name(), browser.version(), screens.length, 'viewports');
    } finally { await browser.close(); }
  }
} finally { await server?.close(); }
assert.deepEqual(issues, []);
