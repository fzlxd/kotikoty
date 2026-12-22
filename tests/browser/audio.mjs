import { chromium } from 'playwright';
import { createServer } from 'vite';
import assert from 'node:assert/strict';

// Exercise the real Web Audio graph. The meter receives the limiter's samples
// instead of the speakers. Chrome is muted independently as a second safeguard.
const server = await createServer({ server: { host: '127.0.0.1', port: 0 } });
await server.listen();
try {
  const browser = await chromium.launch({ channel: 'chrome', args: ['--mute-audio'] });
  try {
    const page = await browser.newPage({ serviceWorkers: 'block' });
    await page.route('**/api/**', route => route.abort());
    await page.goto(server.resolvedUrls.local[0] + 'manifest.webmanifest');
    const data = page.evaluate(async () => {
      const { createAudioManager } = await import('/src/engine/audio.ts');
      const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
      let peak = 0, power = 0, active = 0;
      const connect = WaveShaperNode.prototype.connect;
      WaveShaperNode.prototype.connect = function (output) {
        const meter = this.context.createScriptProcessor(1024, 2, 2);
        meter.onaudioprocess = ({inputBuffer}) => {
          for (let ch = 0; ch < inputBuffer.numberOfChannels; ch++) {
            for (const v of inputBuffer.getChannelData(ch)) {
              peak = Math.max(peak, Math.abs(v));
              if (Math.abs(v) > 0.001) { power += v * v; active++; }
            }
          }
        };
        meter.connect(output);
        return connect.call(this, meter);
      };
      let music = 0;
      const audio = createAudioManager({ getMusicVolume: () => music, getSfxVolume: () => 1, bgmAudioEl: null });
      const bytes = async path => (await fetch('./assets/audio/' + path)).arrayBuffer();
      audio.setPlaceSfxRawBytes(await bytes('place.wav'));
      audio.setBgmRawBytes(await bytes('bgm.mp3'));
      const ready = new Promise(resolve => document.addEventListener('click', () => {
        audio.unlockFromGesture();
        resolve();
      }, {once: true}));
      document.title = 'meter-ready';
      await ready;
      await wait(400);
      const samples = {};
      async function sample(name, start, duration) {
        peak = active = power = 0;
        start();
        await wait(duration);
        samples[name] = { peak, rms: active ? +(10 * Math.log10(power / active)).toFixed(2) : null };
      }
      const fx = audio.sfx;
      for (const name of Object.keys(fx)) {
        await sample(name, () => fx[name](3, 4), 1100);
      }
      await sample('singleLine', () => fx.clear(1, 1), 800);
      await sample('doubleLine', () => fx.clear(2, 2), 800);
      music = 1;
      audio.syncMusicVolume(1);
      audio.tryStartBgm();
      await wait(450);
      await sample('music', () => {}, 20000);
      await sample('mix', () => {
        fx.place(); fx.newBest(); fx.clear(5, 8); fx.allClear(); fx.trayRefill();
      }, 1600);
      audio.suspendForBackground();
      await wait(200);
      await sample('suspended', () => fx.place(), 350);
      return samples;
    });
    await page.waitForFunction(() => document.title === 'meter-ready');
    await page.mouse.click(10, 10);
    const results = await data;
    console.table(results);
    for (const [name, {peak}] of Object.entries(results)) {
      if (name === 'suspended') assert.equal(peak, 0);
      else assert.ok(peak > 0 && peak < 1, name);
      if (!['music', 'mix', 'suspended'].includes(name)) {
        assert.ok(Math.abs(results[name].rms + 18.4) <= 1.5, name + ' outside active RMS target');
      }
    }
  } finally { await browser.close(); }
} finally { await server.close(); }
