import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { preview } from 'vite';

const server = await preview({ preview: { host: '127.0.0.1', port: 0 } });
try {
  const browser = await chromium.launch({ channel: 'chrome', args: ['--mute-audio'] });
  try {
    const videoDir = process.env.KOTIKOTY_VIDEO;
    const page = await browser.newPage({
      recordVideo: videoDir ? { dir: videoDir, size: { width: 390, height: 844 } } : undefined,
      viewport: { width: 390, height: 844 }, hasTouch: true, serviceWorkers: 'block',
    });
    page.setDefaultTimeout(5000);
    const errors = [], posts = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.route('**/api/**', route => {
      if (route.request().method() === 'POST') posts.push(route.request().postDataJSON());
      return route.abort();
    });
    await page.addInitScript(() => { Math.random = () => 0.51; });
    await page.clock.install();
    await page.goto(server.resolvedUrls.local[0]);
    const tap = selector => page.locator(selector).first().tap();
    const text = selector => page.textContent(selector);
    const capture = async name => {
      if (process.env.KOTIKOTY_SHOTS) {
        await page.screenshot({ path: `${process.env.KOTIKOTY_SHOTS}/${name}.png` });
      }
    };
    const mode = async (name, confirm = false) => {
      await tap('#modes-btn');
      await tap(`button[data-mode="${name}"]`);
      if (name === 'journey') {
        assert.equal(await page.locator('#stages button:disabled').count(), 9);
        await page.waitForTimeout(330);
        await capture('trail');
        await tap('#stages button');
      }
      if (confirm) await tap('#confirm-restart-btn');
      assert.equal(await page.getAttribute('.app-shell', 'data-mode'), name);
    };
    await tap('#loader-play-btn');
    await page.fill('#player-name-input', 'Луна');
    await tap('#name-submit-btn');
    await page.waitForTimeout(500);
    await capture('classic');
    await tap('#modes-btn');
    await page.waitForTimeout(350);
    await capture('modes');
    await page.keyboard.press('Escape');
    await mode('journey');
    await page.waitForTimeout(500);
    await capture('journey');
    assert.equal(await text('#goal-value'), '0/120');
    await tap('.tray-piece');
    await tap('.cell');
    assert.equal(await text('#goal-value'), '4/120');
    for (let i = 1; i < 8; i++) {
      await tap('.tray-piece');
      await page.locator('.cell').nth(i % 2 ? 7 : 0).tap();
      if (i % 2) await page.waitForSelector('.cell.clearing', { state: 'detached' });
    }
    await page.waitForSelector('#gameover-modal');
    assert.equal(await text('#gameover-title'), 'Цель достигнута!');
    assert.equal(await text('#final-rank'), '120/120');
    await tap('#play-again-btn');
    assert.equal(await text('#goal-value'), '0/6');
    await page.waitForTimeout(500);
    await capture('collection');
    await tap('.tray-piece:has(.cat-0)');
    await tap('.cell');
    assert.equal(await text('#goal-value'), '0/6');
    await tap('.tray-piece');
    const frames = page.evaluate(() => new Promise(resolve => {
      const timeline = [];
      const start = performance.now();
      let previous = '';
      function sample() {
        const ms = Math.round(performance.now() - start);
        const state = [
          document.querySelectorAll('.clearing').length,
          document.querySelectorAll('.goal-star').length,
          document.querySelectorAll('.callout').length,
          document.querySelector('#goal-value').textContent,
        ].join(' ');
        if (state !== previous) timeline.push([ms, state]);
        previous = state;
        if (state.endsWith('4/6') || ms > 2500) resolve(timeline);
        else requestAnimationFrame(sample);
      }
      sample();
    }));
    await page.locator('.cell').nth(7).tap();
    await page.waitForSelector('.goal-star');
    await capture('stars');
    await page.waitForSelector('.cell.clearing', { state: 'detached' });
    const sequence = await frames;
    assert.ok(sequence.some(([, state]) => state.startsWith('8 4 ')));
    console.log('Frame changes (ms, clearing, stars, popups, progress)', sequence);
    assert.equal(await text('#goal-value'), '4/6');
    assert.equal(await text('.callout-pts'), '+10');
    const gaps = await page.locator('.callout').evaluate(el => {
      const animation = el.getAnimations()[0];
      const start = animation.currentTime;
      const bottom = document.querySelector('#combo-bar.active').getBoundingClientRect().bottom;
      const distances = [0.18, 0.78, 0.97].map(fraction => {
        animation.currentTime = animation.effect.getTiming().duration * fraction;
        return el.querySelector('.callout-pts').getBoundingClientRect().top - bottom;
      });
      animation.currentTime = start;
      return distances;
    });
    assert.ok(gaps.every(distance => distance >= 0), 'Bonus overlaps combo bar: ' + gaps);
    await capture('bonus');
    await tap('#modes-btn');
    await tap('button[data-mode="journey"]');
    assert.equal(await page.locator('#stages button:enabled').count(), 2);
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    assert.equal(await text('#goal-value'), '4/6');
    await mode('shelves', true);
    assert.equal(await page.locator('.tray-piece').count(), 0);
    const coords = async (r, c) => {
      const { x, y, width, height } = await page.locator('.cell').nth(r * 8 + c).boundingBox();
      return { x: x + width / 2, y: y + height / 2 };
    };
    const cdp = await page.context().newCDPSession(page);
    const touch = (type, ...touchPoints) => cdp.send('Input.dispatchTouchEvent', {type, touchPoints});
    const slide = async (r, c, dest, cancel = false) => {
      const from = await coords(r, c);
      const to = await coords(r, dest);
      await touch('touchStart', from);
      for (let i = 1; i <= 10; i++) {
        await touch('touchMove', { x: from.x + (to.x - from.x) * i / 10, y: from.y });
      }
      assert.ok(await page.locator('.sliding').count());
      await touch(cancel ? 'touchCancel' : 'touchEnd');
      assert.equal(await page.locator('.sliding').count(), 0);
    };
    await page.waitForTimeout(350);
    await capture('shelves');
    await slide(6, 2, 3, true);
    assert.equal(await page.locator('.filled').count(), 12);
    await slide(6, 2, 3);
    await page.waitForSelector('.cell.clearing');
    await capture('clear');
    await tap('#settings-btn');
    await page.waitForTimeout(550);
    assert.equal(await page.locator('.cell.clearing').count(), 8);
    await tap('#settings-done-btn');
    await page.waitForTimeout(950);
    assert.equal(await page.locator('.filled').count(), 4);
    assert.ok(Number(await text('#score-value')) > 0);
    await slide(7, 0, 3);
    await page.waitForTimeout(850);
    assert.ok(await page.locator('.filled').count() > 4);
    await tap('#restart-btn');
    await tap('#confirm-restart-btn');
    await page.locator('.cell').nth(50).tap();
    assert.equal(await page.locator('.sliding').count(), 2);
    await page.locator('.cell').nth(52).tap();
    await page.waitForSelector('.cell.clearing');
    await page.waitForSelector('.cell.clearing', { state: 'detached' });
    assert.equal(await text('#score-value'), '10');
    await page.waitForTimeout(350);
    const snapshot = () => page.evaluate(() => Array.from(
      document.querySelectorAll('.cell, #forecast > *, .tray-slot'),
      el => el.querySelector('.cat-tile')?.className ?? (el.matches('.cat-tile') ? el.className : null)));
    const shelfBoard = await snapshot();
    await tap('#leaderboard-btn');
    assert.equal(await text('#leaderboard-title'), 'Рейтинг классики');
    await tap('#leaderboard-done-btn');
    await mode('sprint', true);
    await page.waitForTimeout(1100);
    assert.equal(await text('#goal-value'), '05:00');
    await tap('.tray-piece');
    await tap('.cell');
    await page.waitForTimeout(1100);
    assert.equal(await text('#goal-value'), '04:59');
    await capture('sprint');
    await tap('#restart-btn');
    await page.clock.fastForward(2500);
    await tap('#keep-playing-btn');
    assert.equal(await text('#goal-value'), '04:59');
    await tap('#settings-btn');
    await page.evaluate(() => dispatchEvent(new Event('blur')));
    await tap('#resume-btn');
    await page.clock.fastForward(5000);
    assert.equal(await text('#goal-value'), '04:59');
    await tap('#settings-done-btn');
    assert.equal(await text('#sprint-best'), '4');
    const timedBoard = await snapshot();
    await mode('classic', true);
    await page.reload();
    await tap('#loader-play-btn');
    await mode('shelves');
    assert.deepEqual(await snapshot(), shelfBoard);
    assert.equal(await text('#score-value'), '10');
    await mode('sprint', true);
    assert.deepEqual(await snapshot(), timedBoard);
    assert.match(await text('#goal-value'), /^04:5[89]$/);
    await page.clock.fastForward(300000);
    await page.waitForSelector('#gameover-modal');
    assert.equal(await text('#gameover-title'), 'Время вышло');
    assert.equal(await text('#final-score'), '4');
    await tap('#end-modes-btn');
    await page.keyboard.press('Escape');
    assert.ok(await page.isVisible('#gameover-modal'));
    await tap('#play-again-btn');
    assert.equal(await text('#goal-value'), '05:00');
    await mode('classic');
    assert.equal(await text('#best-value'), '0');
    assert.equal(await text('#score-value'), '0');
    assert.deepEqual(posts, []);
    await tap('.tray-piece');
    await tap('.cell');
    await tap('#modes-btn');
    await tap('button[data-mode="journey"]');
    await tap('#stages [data-level="2"]');
    await tap('#confirm-restart-btn');
    assert.equal(await text('#goal-value'), '4/6');
    assert.equal(await text('#score-value'), '18');
    assert.equal(await page.locator('.combo-pip.lit').count(), 3);
    assert.equal(await page.locator('.tray-piece').count(), 1);
    await tap('#settings-btn');
    await tap('#settings-rename-btn');
    await page.fill('#player-name-input', 'Мурка');
    const submission = page.waitForRequest(req => req.method() === 'POST' && req.url().includes('/api/'));
    await tap('#name-submit-btn');
    const body = (await submission).postDataJSON();
    assert.equal(body.name, 'Мурка');
    assert.ok(posts.every(p => p.score === 4 && p.maxCombo === 0));
    assert.equal(body.score, 4);
    assert.equal(body.maxCombo, 0);
    await tap('#settings-done-btn');
    await tap('#restart-btn');
    assert.equal(await text('#goal-value'), '0/6');
    await mode('sprint');
    assert.equal(await text('#goal-value'), '05:00');
    assert.equal(await text('#sprint-best'), '4');
    await mode('classic');
    assert.equal(await text('#best-value'), '4');
    assert.equal(await page.locator('.filled').count(), 0);
    assert.deepEqual(errors, []);
    if (videoDir) {
      await page.close();
      console.log(await page.video().path());
    }
    console.log('Modes, touch, modal pause, timeout and ranking isolation OK');
  } finally { await browser.close(); }
} finally { await server.close(); }
