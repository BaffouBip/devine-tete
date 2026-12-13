import type { RoulettePhase } from '../types/game';
import { soundEffects } from '../utils/soundEffects';
import {
  EUROPEAN_WHEEL_ORDER,
  getPocketColor,
  ROULETTE_SPIN_MS,
} from './rouletteRules';

export const ROULETTE_CANVAS_SIZE = 224;

const POCKET_COUNT = EUROPEAN_WHEEL_ORDER.length; // 37
const POCKET_ARC = (Math.PI * 2) / POCKET_COUNT;
const SETTLE_T = 0.88;

function easeOutCubic(t: number): number {
  const inv = 1 - t;
  return 1 - inv * inv * inv;
}

export class RouletteWheelRenderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;

  private phase: RoulettePhase = 'BETTING';
  private phaseEndsAt = Date.now() + 25_000;
  private roundId = 1;
  private winningNumber: number | null = null;

  private wheelAngle = 0;
  private spinRoundKey = '';
  private spinStartAngle = 0;
  private spinDeltaAngle = Math.PI * 2 * 4.35;
  private ballStartAngle = -Math.PI / 2;
  private ballEndAngle = -Math.PI / 2;
  private lastTickPocket = -1;

  private rafId: number | null = null;
  private lastTs = 0;
  private destroyed = false;

  constructor(canvas: HTMLCanvasElement) {
    this.canvas = canvas;
    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('Canvas 2D indisponible');
    }
    this.ctx = context;
    this.configureCanvasSize();
    this.startLoop();
  }

  public configureCanvasSize(): void {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(ROULETTE_CANVAS_SIZE * dpr);
    this.canvas.height = Math.round(ROULETTE_CANVAS_SIZE * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  public syncState(
    roundId: number,
    phase: RoulettePhase,
    phaseEndsAt: number,
    winningNumber: number | null
  ): void {
    const key = `${roundId}_${phase}`;
    if (phase === 'SPINNING' && winningNumber !== null && this.spinRoundKey !== key) {
      this.spinRoundKey = key;
      const winIdx = Math.max(
        0,
        EUROPEAN_WHEEL_ORDER.indexOf(winningNumber as (typeof EUROPEAN_WHEEL_ORDER)[number])
      );
      this.spinStartAngle = this.wheelAngle;
      this.spinDeltaAngle = Math.PI * 2 * 4.3 + (winIdx % 5) * 0.14;
      this.lastTickPocket = -1;

      // Angle exact de la case gagnante au moment exact où la bille s'y dépose (t = SETTLE_T)
      const wheelAtSettle =
        this.spinStartAngle + easeOutCubic(SETTLE_T) * this.spinDeltaAngle;
      const targetPocketAtSettle = wheelAtSettle + winIdx * POCKET_ARC;

      // Bille tournant en sens inverse sur ~5 tours complets et arrivant pile dans la case
      this.ballStartAngle = this.wheelAngle - Math.PI * 0.35;
      const twoPi = Math.PI * 2;
      const modEnd = ((targetPocketAtSettle % twoPi) + twoPi) % twoPi;
      const modStart = ((this.ballStartAngle % twoPi) + twoPi) % twoPi;
      let diff = modEnd - modStart;
      if (diff > 0) diff -= twoPi;
      this.ballEndAngle = this.ballStartAngle + diff - twoPi * 5;
    } else if (phase !== 'SPINNING') {
      this.spinRoundKey = key;
    }

    this.roundId = roundId;
    this.phase = phase;
    this.phaseEndsAt = phaseEndsAt;
    this.winningNumber = winningNumber;
  }

  public destroy(): void {
    this.destroyed = true;
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  private startLoop(): void {
    this.lastTs = performance.now();
    const tick = (now: number) => {
      if (this.destroyed) return;
      const dt = Math.min((now - this.lastTs) / 1000, 0.05);
      this.lastTs = now;
      this.render(dt);
      this.rafId = window.requestAnimationFrame(tick);
    };
    this.rafId = window.requestAnimationFrame(tick);
  }

  private render(dt: number): void {
    const ctx = this.ctx;
    const size = ROULETTE_CANVAS_SIZE;
    const cx = size / 2;
    const cy = size / 2;
    const outerR = size * 0.47;
    const trackR = outerR * 0.87;
    const pocketOuterR = outerR * 0.78;
    const pocketInnerR = outerR * 0.48;
    const hubR = outerR * 0.34;

    const nowMs = Date.now();
    let ballAngle: number | null = null;
    let ballRadius = pocketInnerR + (pocketOuterR - pocketInnerR) * 0.45;
    let winIdx = -1;

    if (this.winningNumber !== null) {
      winIdx = EUROPEAN_WHEEL_ORDER.indexOf(
        this.winningNumber as (typeof EUROPEAN_WHEEL_ORDER)[number]
      );
    }

    if (this.phase === 'SPINNING') {
      const remaining = Math.max(0, this.phaseEndsAt - nowMs);
      const t = Math.max(0, Math.min(1, 1 - remaining / ROULETTE_SPIN_MS));

      this.wheelAngle = this.spinStartAngle + easeOutCubic(t) * this.spinDeltaAngle;
      const restR = pocketInnerR + (pocketOuterR - pocketInnerR) * 0.45;

      if (t <= SETTLE_T && winIdx >= 0) {
        const u = Math.max(0, Math.min(1, t / SETTLE_T));
        ballAngle =
          this.ballStartAngle +
          (this.ballEndAngle - this.ballStartAngle) * easeOutCubic(u);

        // Chute douce vers les cases dès u = 0.60 avec léger rebond amorti, sans téléportation
        if (u < 0.6) {
          ballRadius = trackR;
        } else {
          const d = (u - 0.6) / 0.4;
          const bounce = Math.abs(Math.sin(d * Math.PI * 2.2)) * (1 - d) * 6;
          ballRadius = trackR + (restR - trackR) * easeOutCubic(d) + bounce;
        }

        // Petit tic sonore à la traversée des cases en fin de course
        if (u > 0.62 && u < 0.99) {
          const relAngle = (((ballAngle - this.wheelAngle) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
          const pocketPassed = Math.floor(relAngle / POCKET_ARC);
          if (pocketPassed !== this.lastTickPocket) {
            this.lastTickPocket = pocketPassed;
            soundEffects.playRouletteTick();
          }
        }
      } else if (winIdx >= 0) {
        ballAngle = this.wheelAngle + winIdx * POCKET_ARC;
        ballRadius = restR;
      }
    } else if (this.phase === 'RESULT') {
      this.wheelAngle += dt * 0.22;
      if (winIdx >= 0) {
        ballAngle = this.wheelAngle + winIdx * POCKET_ARC;
        ballRadius = pocketInnerR + (pocketOuterR - pocketInnerR) * 0.45;
      }
    } else {
      // Phase BETTING : rotation douce continue
      this.wheelAngle += dt * 0.42;
    }

    ctx.clearRect(0, 0, size, size);

    // 1. Cadre extérieur bois acajou / laiton sombre
    const rimGrad = ctx.createRadialGradient(cx, cy, trackR * 0.9, cx, cy, outerR);
    rimGrad.addColorStop(0, '#1c1917');
    rimGrad.addColorStop(0.75, '#44281d');
    rimGrad.addColorStop(0.95, '#78482f');
    rimGrad.addColorStop(1, '#d4af37');
    ctx.fillStyle = rimGrad;
    ctx.beginPath();
    ctx.arc(cx, cy, outerR, 0, Math.PI * 2);
    ctx.fill();

    // Piste extérieure de la bille + déflecteurs losanges
    ctx.fillStyle = '#111318';
    ctx.beginPath();
    ctx.arc(cx, cy, trackR + 5, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#d4af37';
    for (let d = 0; d < 8; d++) {
      const da = (Math.PI * 2 * d) / 8;
      const dx = cx + Math.cos(da) * (trackR + 1);
      const dy = cy + Math.sin(da) * (trackR + 1);
      ctx.beginPath();
      ctx.arc(dx, dy, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }

    // 2. Plateau tournant des 37 cases
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(this.wheelAngle);

    for (let i = 0; i < POCKET_COUNT; i++) {
      const num = EUROPEAN_WHEEL_ORDER[i];
      const startA = (i - 0.5) * POCKET_ARC;
      const endA = (i + 0.5) * POCKET_ARC;
      const color = getPocketColor(num);
      const isWinner =
        this.phase === 'RESULT' && this.winningNumber === num;

      ctx.beginPath();
      ctx.arc(0, 0, pocketOuterR, startA, endA);
      ctx.arc(0, 0, pocketInnerR, endA, startA, true);
      ctx.closePath();

      if (color === 'green') {
        ctx.fillStyle = isWinner ? '#22c55e' : '#15803d';
      } else if (color === 'red') {
        ctx.fillStyle = isWinner ? '#f43f5e' : '#b91c1c';
      } else {
        ctx.fillStyle = isWinner ? '#3f3f46' : '#18181b';
      }
      ctx.fill();

      ctx.strokeStyle = isWinner ? '#fde047' : 'rgba(212, 175, 55, 0.55)';
      ctx.lineWidth = isWinner ? 1.8 : 0.85;
      ctx.stroke();

      // Numéro orienté radialement
      ctx.save();
      ctx.rotate(i * POCKET_ARC);
      ctx.fillStyle = isWinner ? '#fef08a' : '#fafafa';
      ctx.font = '700 6.8px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.rotate(Math.PI / 2);
      ctx.fillText(String(num), 0, -(pocketOuterR - 9));
      ctx.restore();
    }

    // Anneau doré séparant les cases du cœur
    ctx.strokeStyle = '#d4af37';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(0, 0, pocketInnerR, 0, Math.PI * 2);
    ctx.stroke();

    // Cône central sombre & tourelle dorée tournante
    const coneGrad = ctx.createRadialGradient(0, 0, 4, 0, 0, pocketInnerR);
    coneGrad.addColorStop(0, '#27272a');
    coneGrad.addColorStop(1, '#09090b');
    ctx.fillStyle = coneGrad;
    ctx.beginPath();
    ctx.arc(0, 0, pocketInnerR - 1, 0, Math.PI * 2);
    ctx.fill();

    // Croisillon de la tourelle
    ctx.strokeStyle = '#d4af37';
    ctx.lineWidth = 2.6;
    ctx.lineCap = 'round';
    for (let arm = 0; arm < 4; arm++) {
      const a = (Math.PI / 2) * arm;
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.lineTo(Math.cos(a) * hubR * 0.9, Math.sin(a) * hubR * 0.9);
      ctx.stroke();
    }

    ctx.fillStyle = '#eab308';
    ctx.beginPath();
    ctx.arc(0, 0, 7, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();

    // 3. Bille ivoire
    if (ballAngle !== null) {
      const bx = cx + Math.cos(ballAngle) * ballRadius;
      const by = cy + Math.sin(ballAngle) * ballRadius;

      ctx.save();
      ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
      ctx.beginPath();
      ctx.arc(bx + 1.2, by + 1.5, 4.6, 0, Math.PI * 2);
      ctx.fill();

      const ballGrad = ctx.createRadialGradient(bx - 1.4, by - 1.4, 0.6, bx, by, 4.6);
      ballGrad.addColorStop(0, '#ffffff');
      ballGrad.addColorStop(0.65, '#f4f4f5');
      ballGrad.addColorStop(1, '#a1a1aa');
      ctx.fillStyle = ballGrad;
      ctx.beginPath();
      ctx.arc(bx, by, 4.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Badge central discret indiquant le numéro gagnant ou le tour
    if (this.phase === 'RESULT' && this.winningNumber !== null) {
      const color = getPocketColor(this.winningNumber);
      ctx.save();
      ctx.fillStyle =
        color === 'green' ? '#15803d' : color === 'red' ? '#b91c1c' : '#18181b';
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, cy, 18, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#ffffff';
      ctx.font = '800 15px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(this.winningNumber), cx, cy + 0.5);
      ctx.restore();
    } else if (this.phase === 'BETTING') {
      ctx.save();
      ctx.fillStyle = 'rgba(9, 9, 11, 0.86)';
      ctx.strokeStyle = 'rgba(212, 175, 55, 0.55)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(cx, cy, 16, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#e4e4e7';
      ctx.font = '700 9px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`#${this.roundId}`, cx, cy);
      ctx.restore();
    }
  }
}
