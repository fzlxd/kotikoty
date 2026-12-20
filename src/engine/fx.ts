import { MAX_BUBBLES } from '../core/constants';

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  life: number;
  maxLife: number;
  rot: number;
  vrot: number;
  sparkle: boolean;
}

interface SoapBubble {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  life: number;
  maxLife: number;
  wobPhase: number;
  wobFreq: number;
  swayAmp: number;
  hueAngle: number;
  hueSpeed: number;
  lift: number;
  drag: number;
  alphaScale: number;
}

interface CenterRing {
  x: number;
  y: number;
  maxR: number;
  life: number;
  maxLife: number;
}

interface PointerTrailState {
  x: number;
  y: number;
  accumDist: number;
}

export interface SoapBubbleOpts {
  spread?: number;
  minR?: number;
  maxR?: number;
  speedMin?: number;
  speedMax?: number;
  lift?: number;
  drag?: number;
  maxLifeMin?: number;
  maxLifeMax?: number;
  alphaScale?: number;
  baseVx?: number;
  baseVy?: number;
}

export interface FxManagerOptions {
  boardEl: HTMLElement;
  fxCanvas: HTMLCanvasElement;
  bubbleCanvas: HTMLCanvasElement | null;
  isSplashBlocking: () => boolean;
  isDragging: () => boolean;
}

export interface FxManager {
  resize(): void;
  spawnSoapBubbles(x: number, y: number, count: number, opts?: SoapBubbleOpts): void;
  spawnCenterRing(x: number, y: number, maxR?: number): void;
  spawnAllClearCelebration(): void;
  clearBoardFx(): void;
  clearTrails(): void;
}

export function createFxManager({
  boardEl,
  fxCanvas,
  bubbleCanvas,
  isSplashBlocking,
  isDragging,
}: FxManagerOptions): FxManager {
  const fxCtx = fxCanvas.getContext('2d')!;
  const bubbleCtx = bubbleCanvas ? bubbleCanvas.getContext('2d') : null;

  let particles: Particle[] = [];
  let particleRafId: number | null = null;
  let lastParticleTime = 0;

  let bubbles: SoapBubble[] = [];
  let centerRings: CenterRing[] = [];
  let bubbleRafId: number | null = null;
  let lastBubbleTime = 0;

  const pointerTrails = new Map<number, PointerTrailState>();

  function resize(): void {
    const bRect = boardEl.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    fxCanvas.width = Math.max(1, Math.round(bRect.width * dpr));
    fxCanvas.height = Math.max(1, Math.round(bRect.height * dpr));
    fxCtx.setTransform(dpr, 0, 0, dpr, 0, 0);

    if (bubbleCanvas && bubbleCtx) {
      const vRect = bubbleCanvas.getBoundingClientRect();
      const w = Math.max(1, vRect.width || window.innerWidth);
      const h = Math.max(1, vRect.height || window.innerHeight);
      bubbleCanvas.width = Math.max(1, Math.round(w * dpr));
      bubbleCanvas.height = Math.max(1, Math.round(h * dpr));
      bubbleCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
  }

  function drawSparkle(ctx: CanvasRenderingContext2D, size: number): void {
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const rad = i % 2 === 0 ? size : size * 0.34;
      const a = (i * Math.PI) / 4;
      const px = Math.cos(a) * rad;
      const py = Math.sin(a) * rad;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
  }

  function stepParticles(now: number): void {
    const dt = Math.min(0.05, Math.max(0, (now - lastParticleTime) / 1000));
    lastParticleTime = now;
    const rect = boardEl.getBoundingClientRect();
    fxCtx.clearRect(0, 0, rect.width, rect.height);

    particles = particles.filter((p) => p.life < p.maxLife);
    for (const p of particles) {
      p.life += dt;
      const t = p.life / p.maxLife;
      p.vy += 320 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vrot * dt;

      fxCtx.save();
      fxCtx.globalAlpha = Math.max(0, 1 - t * t);
      fxCtx.translate(p.x, p.y);
      fxCtx.rotate(p.rot);
      fxCtx.fillStyle = p.color;
      if (p.sparkle) {
        drawSparkle(fxCtx, p.size);
      } else {
        const half = p.size / 2;
        fxCtx.beginPath();
        fxCtx.roundRect(-half, -half, p.size, p.size, 2.5);
        fxCtx.fill();
      }
      fxCtx.restore();
    }

    if (particles.length > 0) {
      particleRafId = requestAnimationFrame(stepParticles);
    } else {
      particleRafId = null;
      fxCtx.clearRect(0, 0, rect.width, rect.height);
    }
  }

  function ensureParticleLoop(): void {
    if (particleRafId !== null) return;
    lastParticleTime = performance.now();
    particleRafId = requestAnimationFrame(stepParticles);
  }

  function spawnAllClearCelebration(): void {
    const rect = boardEl.getBoundingClientRect();
    const palette = ['#C3EAFF', '#DFD0FF', '#FFD3A5', '#FFFFFF', '#F6C868'];
    for (let i = 0; i < 42; i++) {
      const angle = Math.random() * Math.PI * 2;
      const speed = 80 + Math.random() * 210;
      particles.push({
        x: rect.width / 2,
        y: rect.height / 2,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 60,
        size: 4 + Math.random() * 7,
        color: palette[i % palette.length],
        life: 0,
        maxLife: 0.75 + Math.random() * 0.4,
        rot: Math.random() * Math.PI,
        vrot: (Math.random() - 0.5) * 10,
        sparkle: true,
      });
    }
    ensureParticleLoop();
  }

  function drawSoapBubble(ctx: CanvasRenderingContext2D, b: SoapBubble, t: number): void {
    const baseAlpha = b.alphaScale;
    if (t > 0.88) {
      const pt = (t - 0.88) / 0.12;
      const popAlpha = Math.max(0, (1 - pt) * 0.62 * baseAlpha);
      const ringR = b.r * (1.02 + pt * 0.58);
      ctx.save();
      ctx.translate(b.x, b.y);
      ctx.globalAlpha = popAlpha;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.9)';
      ctx.lineWidth = Math.max(0.6, 1.4 * (1 - pt));
      ctx.beginPath();
      ctx.arc(0, 0, ringR, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = 'rgba(218, 240, 255, 0.85)';
      for (let i = 0; i < 4; i++) {
        const a = b.wobPhase + (i * Math.PI) / 2;
        const dr = b.r * (0.95 + pt * 0.95);
        const dropR = Math.max(0.7, b.r * 0.13 * (1 - pt * 0.6));
        ctx.beginPath();
        ctx.arc(Math.cos(a) * dr, Math.sin(a) * dr, dropR, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
      return;
    }

    const inflate = t < 0.1 ? 1 - Math.pow(1 - t / 0.1, 3) : 1;
    const rad = Math.max(0.8, b.r * inflate);
    const fadeIn = Math.min(1, t / 0.08);
    const alpha = fadeIn * baseAlpha * (t > 0.72 ? 1 - ((t - 0.72) / 0.16) * 0.25 : 1);
    const wob = Math.sin(b.life * b.wobFreq + b.wobPhase) * 0.065;

    ctx.save();
    ctx.translate(b.x, b.y);
    ctx.scale(1 + wob, 1 - wob);
    ctx.globalAlpha = Math.max(0, Math.min(1, alpha));

    const bodyGrad = ctx.createRadialGradient(-rad * 0.25, -rad * 0.28, rad * 0.06, 0, 0, rad);
    bodyGrad.addColorStop(0, 'rgba(255, 255, 255, 0.01)');
    bodyGrad.addColorStop(0.58, 'rgba(255, 255, 255, 0.03)');
    bodyGrad.addColorStop(0.82, 'rgba(182, 224, 255, 0.14)');
    bodyGrad.addColorStop(0.95, 'rgba(255, 255, 255, 0.42)');
    bodyGrad.addColorStop(1, 'rgba(206, 182, 255, 0.22)');

    ctx.beginPath();
    ctx.arc(0, 0, rad, 0, Math.PI * 2);
    ctx.fillStyle = bodyGrad;
    ctx.fill();

    const cx = Math.cos(b.hueAngle) * rad;
    const sy = Math.sin(b.hueAngle) * rad;
    const rimGrad = ctx.createLinearGradient(-cx, -sy, cx, sy);
    rimGrad.addColorStop(0, 'rgba(255, 255, 255, 0.86)');
    rimGrad.addColorStop(0.28, 'rgba(128, 212, 255, 0.62)');
    rimGrad.addColorStop(0.54, 'rgba(196, 158, 255, 0.58)');
    rimGrad.addColorStop(0.78, 'rgba(255, 178, 226, 0.54)');
    rimGrad.addColorStop(1, 'rgba(255, 255, 255, 0.82)');

    ctx.lineWidth = Math.max(0.85, Math.min(1.6, rad * 0.1));
    ctx.strokeStyle = rimGrad;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(0, 0, rad * 0.78, Math.PI * 0.12, Math.PI * 0.48);
    ctx.strokeStyle = 'rgba(148, 216, 255, 0.34)';
    ctx.lineWidth = Math.max(0.8, rad * 0.11);
    ctx.lineCap = 'round';
    ctx.stroke();

    ctx.save();
    ctx.translate(-rad * 0.36, -rad * 0.36);
    ctx.rotate(-0.68);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.86)';
    ctx.beginPath();
    ctx.ellipse(0, 0, rad * 0.24, rad * 0.12, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    if (rad >= 6) {
      ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
      ctx.beginPath();
      ctx.arc(-rad * 0.16, -rad * 0.56, Math.max(0.8, rad * 0.07), 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  function stepBubbles(now: number): void {
    if (!bubbleCanvas || !bubbleCtx) {
      bubbleRafId = null;
      return;
    }
    const dt = Math.min(0.05, Math.max(0, (now - lastBubbleTime) / 1000));
    lastBubbleTime = now;
    const rect = bubbleCanvas.getBoundingClientRect();
    const w = rect.width || window.innerWidth;
    const h = rect.height || window.innerHeight;
    bubbleCtx.clearRect(0, 0, w, h);

    const aliveRings: CenterRing[] = [];
    for (let i = 0; i < centerRings.length; i++) {
      const ring = centerRings[i];
      ring.life += dt;
      if (ring.life >= ring.maxLife) continue;
      const t = ring.life / ring.maxLife;
      const eased = 1 - Math.pow(1 - t, 3);
      const r = 10 + ring.maxR * eased;
      bubbleCtx.save();
      bubbleCtx.globalAlpha = Math.max(0, (1 - t) * 0.55);
      bubbleCtx.lineWidth = Math.max(1, 3.2 * (1 - t));
      const grad = bubbleCtx.createLinearGradient(ring.x - r, ring.y - r, ring.x + r, ring.y + r);
      grad.addColorStop(0, 'rgba(255, 255, 255, 0.92)');
      grad.addColorStop(0.5, 'rgba(130, 206, 255, 0.85)');
      grad.addColorStop(1, 'rgba(196, 152, 255, 0.85)');
      bubbleCtx.strokeStyle = grad;
      bubbleCtx.beginPath();
      bubbleCtx.arc(ring.x, ring.y, r, 0, Math.PI * 2);
      bubbleCtx.stroke();
      bubbleCtx.restore();
      aliveRings.push(ring);
    }
    centerRings = aliveRings;

    const alive: SoapBubble[] = [];
    for (let i = 0; i < bubbles.length; i++) {
      const b = bubbles[i];
      b.life += dt;
      if (b.life >= b.maxLife) continue;
      const damp = Math.exp(-b.drag * dt);
      b.vx *= damp;
      b.vy *= damp;
      b.vy -= b.lift * dt;
      b.x += b.vx * dt + Math.sin(b.life * b.wobFreq * 0.65 + b.wobPhase) * b.swayAmp * dt;
      b.y += b.vy * dt;
      b.hueAngle += b.hueSpeed * dt;
      drawSoapBubble(bubbleCtx, b, b.life / b.maxLife);
      alive.push(b);
    }
    bubbles = alive;

    if (bubbles.length > 0 || centerRings.length > 0) {
      bubbleRafId = requestAnimationFrame(stepBubbles);
    } else {
      bubbleRafId = null;
      bubbleCtx.clearRect(0, 0, w, h);
    }
  }

  function ensureBubbleLoop(): void {
    if (bubbleRafId !== null || !bubbleCanvas || !bubbleCtx) return;
    lastBubbleTime = performance.now();
    bubbleRafId = requestAnimationFrame(stepBubbles);
  }

  function spawnSoapBubbles(x: number, y: number, count: number, opts: SoapBubbleOpts = {}): void {
    if (!bubbleCanvas || !bubbleCtx || count <= 0) return;
    const {
      spread = 10,
      minR = 4.5,
      maxR = 13,
      speedMin = 24,
      speedMax = 78,
      lift = 52,
      drag = 2.0,
      maxLifeMin = 0.65,
      maxLifeMax = 1.15,
      alphaScale = 1,
      baseVx = 0,
      baseVy = 0,
    } = opts;

    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const dist = Math.random() * spread;
      const speed = speedMin + Math.random() * Math.max(0, speedMax - speedMin);
      const radius = minR + Math.random() * Math.max(0, maxR - minR);
      bubbles.push({
        x: x + Math.cos(angle) * dist,
        y: y + Math.sin(angle) * dist,
        vx: baseVx + Math.cos(angle) * speed,
        vy: baseVy + Math.sin(angle) * speed - (10 + Math.random() * 18),
        r: radius,
        life: 0,
        maxLife: maxLifeMin + Math.random() * Math.max(0, maxLifeMax - maxLifeMin),
        wobPhase: Math.random() * Math.PI * 2,
        wobFreq: 4.5 + Math.random() * 3.5,
        swayAmp: 8 + Math.random() * 16,
        hueAngle: Math.random() * Math.PI * 2,
        hueSpeed: (Math.random() < 0.5 ? -1 : 1) * (0.9 + Math.random() * 1.4),
        lift: lift * (0.78 + Math.random() * 0.44),
        drag,
        alphaScale,
      });
    }

    if (bubbles.length > MAX_BUBBLES) {
      bubbles.splice(0, bubbles.length - MAX_BUBBLES);
    }
    ensureBubbleLoop();
  }

  function spawnCenterRing(x: number, y: number, maxR = 72): void {
    if (!bubbleCanvas || !bubbleCtx) return;
    centerRings.push({ x, y, maxR, life: 0, maxLife: 0.42 });
    ensureBubbleLoop();
  }

  function clearBoardFx(): void {
    particles = [];
    centerRings = [];
    if (particleRafId !== null) {
      cancelAnimationFrame(particleRafId);
      particleRafId = null;
    }
    const rect = boardEl.getBoundingClientRect();
    fxCtx.clearRect(0, 0, rect.width, rect.height);
  }

  function clearTrails(): void {
    pointerTrails.clear();
  }

  // Global passive tap bursts and interpolated pointer/drag soap-bubble trail
  window.addEventListener('pointerdown', (e: PointerEvent) => {
    if (isSplashBlocking()) return;
    if (!Number.isFinite(e.clientX) || !Number.isFinite(e.clientY)) return;
    const burstCount = 5 + Math.floor(Math.random() * 3);
    spawnSoapBubbles(e.clientX, e.clientY, burstCount, {
      spread: 10,
      minR: 4.5,
      maxR: 13,
      speedMin: 24,
      speedMax: 78,
      lift: 52,
      maxLifeMin: 0.65,
      maxLifeMax: 1.15,
    });
    pointerTrails.set(e.pointerId, { x: e.clientX, y: e.clientY, accumDist: 0 });
  }, { passive: true });

  window.addEventListener('pointermove', (e: PointerEvent) => {
    if (isSplashBlocking()) return;
    if (!Number.isFinite(e.clientX) || !Number.isFinite(e.clientY)) return;
    const prev = pointerTrails.get(e.pointerId);
    if (!prev) {
      pointerTrails.set(e.pointerId, { x: e.clientX, y: e.clientY, accumDist: 0 });
      return;
    }

    const dx = e.clientX - prev.x;
    const dy = e.clientY - prev.y;
    const segLen = Math.hypot(dx, dy);
    if (segLen < 1) return;

    const isPressed = e.buttons > 0 || e.pointerType !== 'mouse' || isDragging();
    if (!isPressed && segLen > 240) {
      prev.x = e.clientX;
      prev.y = e.clientY;
      prev.accumDist = 0;
      return;
    }

    const step = isPressed ? 16 : 30;
    const total = prev.accumDist + segLen;
    if (total < step) {
      prev.x = e.clientX;
      prev.y = e.clientY;
      prev.accumDist = total;
      return;
    }

    const spawns = Math.min(3, Math.floor(total / step));
    const ux = dx / segLen;
    const uy = dy / segLen;
    for (let i = 1; i <= spawns; i++) {
      const f = i / (spawns + 0.2);
      const sx = prev.x + dx * f;
      const sy = prev.y + dy * f;
      spawnSoapBubbles(sx, sy, 1, {
        spread: isPressed ? 5 : 4,
        minR: isPressed ? 4 : 3.5,
        maxR: isPressed ? 10.5 : 7.5,
        speedMin: 8,
        speedMax: 24,
        lift: isPressed ? 46 : 38,
        maxLifeMin: 0.55,
        maxLifeMax: isPressed ? 1.0 : 0.85,
        alphaScale: isPressed ? 0.95 : 0.72,
        baseVx: -ux * (isPressed ? 18 : 10),
        baseVy: -uy * (isPressed ? 14 : 8) - 10,
      });
    }

    prev.x = e.clientX;
    prev.y = e.clientY;
    prev.accumDist = total % step;
  }, { passive: true });

  window.addEventListener('pointerup', (e: PointerEvent) => {
    pointerTrails.delete(e.pointerId);
  }, { passive: true });

  window.addEventListener('pointercancel', (e: PointerEvent) => {
    pointerTrails.delete(e.pointerId);
  }, { passive: true });

  window.addEventListener('pointerout', (e: PointerEvent) => {
    if (!e.relatedTarget) pointerTrails.delete(e.pointerId);
  }, { passive: true });

  return {
    resize,
    spawnSoapBubbles,
    spawnCenterRing,
    spawnAllClearCelebration,
    clearBoardFx,
    clearTrails,
  };
}
