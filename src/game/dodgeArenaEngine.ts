import { soundEffects } from '../utils/soundEffects';

export const DODGE_W = 360;
export const DODGE_H = 410;

export type DodgePhase = 'ready' | 'playing' | 'gameover';

export interface DodgeStats {
  phase: DodgePhase;
  score: number;
  bestScore: number;
  elapsedSec: number;
  pearls: number;
}

type EdgeSide = 'left' | 'right' | 'top' | 'bottom';
type HazardKind = 'urchin' | 'dart' | 'orb';

interface IncomingWarning {
  side: EdgeSide;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  kind: HazardKind;
  remaining: number;
}

interface Hazard {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  spin: number;
  spinSpeed: number;
  kind: HazardKind;
}

interface Pearl {
  x: number;
  y: number;
  radius: number;
  age: number;
  lifetime: number;
}

interface TrailBubble {
  x: number;
  y: number;
  radius: number;
  life: number;
  maxLife: number;
  color: string;
}

export interface DodgeCallbacks {
  onStatsChange?: (stats: DodgeStats) => void;
  onGameOver?: (stats: DodgeStats) => void;
}

export class DodgeArenaEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private callbacks: DodgeCallbacks;

  private phase: DodgePhase = 'ready';
  private score = 0;
  private bestScore = 0;
  private elapsedSec = 0;
  private pearlsCollected = 0;

  private playerX = DODGE_W / 2;
  private playerY = DODGE_H / 2;
  private targetX = DODGE_W / 2;
  private targetY = DODGE_H / 2;
  private playerTilt = 0;

  private warnings: IncomingWarning[] = [];
  private hazards: Hazard[] = [];
  private pearls: Pearl[] = [];
  private bubbles: TrailBubble[] = [];

  private spawnTimer = 0.7;
  private pearlTimer = 2.5;
  private trailTimer = 0;
  private worldTime = 0;
  private lastHudSecond = -1;

  private rafId: number | null = null;
  private lastFrameTs = 0;
  private destroyed = false;

  constructor(canvas: HTMLCanvasElement, initialBestScore: number, callbacks: DodgeCallbacks) {
    this.canvas = canvas;
    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('Canvas 2D indisponible');
    }
    this.ctx = context;
    this.bestScore = Math.max(0, initialBestScore);
    this.callbacks = callbacks;

    this.configureCanvasSize();
    this.emitStats();
    this.startLoop();
  }

  public configureCanvasSize(): void {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(DODGE_W * dpr);
    this.canvas.height = Math.round(DODGE_H * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  public setBestScore(best: number): void {
    this.bestScore = Math.max(this.bestScore, best);
    this.emitStats();
  }

  public moveTarget(clientX: number, clientY: number): void {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    const x = ((clientX - rect.left) / rect.width) * DODGE_W;
    const y = ((clientY - rect.top) / rect.height) * DODGE_H;
    this.targetX = Math.max(18, Math.min(DODGE_W - 18, x));
    this.targetY = Math.max(38, Math.min(DODGE_H - 18, y));
  }

  public start(): void {
    if (this.destroyed) return;
    this.phase = 'playing';
    this.score = 0;
    this.elapsedSec = 0;
    this.pearlsCollected = 0;
    this.lastHudSecond = 0;
    this.playerX = DODGE_W / 2;
    this.playerY = DODGE_H / 2;
    this.targetX = DODGE_W / 2;
    this.targetY = DODGE_H / 2;
    this.warnings = [];
    this.hazards = [];
    this.pearls = [];
    this.bubbles = [];
    this.spawnTimer = 0.5;
    this.pearlTimer = 1.6;

    this.spawnPearl();
    this.emitStats();
  }

  public destroy(): void {
    this.destroyed = true;
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  private getSnapshotStats(): DodgeStats {
    return {
      phase: this.phase,
      score: this.score,
      bestScore: this.bestScore,
      elapsedSec: Math.floor(this.elapsedSec),
      pearls: this.pearlsCollected,
    };
  }

  private emitStats(): void {
    this.callbacks.onStatsChange?.(this.getSnapshotStats());
  }

  private startLoop(): void {
    this.lastFrameTs = performance.now();
    const tick = (now: number) => {
      if (this.destroyed) return;
      const dt = Math.min((now - this.lastFrameTs) / 1000, 0.04);
      this.lastFrameTs = now;

      this.update(dt);
      this.render();
      this.rafId = window.requestAnimationFrame(tick);
    };
    this.rafId = window.requestAnimationFrame(tick);
  }

  private update(dt: number): void {
    this.worldTime += dt;

    this.bubbles = this.bubbles.filter((b) => {
      b.life += dt;
      b.y -= 14 * dt;
      return b.life < b.maxLife;
    });

    if (this.phase === 'ready') {
      this.playerX = DODGE_W / 2 + Math.cos(this.worldTime * 1.8) * 18;
      this.playerY = DODGE_H * 0.44 + Math.sin(this.worldTime * 2.4) * 10;
      this.playerTilt = Math.sin(this.worldTime * 1.8) * 0.14;
      return;
    }

    if (this.phase === 'gameover') {
      return;
    }

    // Déplacement fluide de l'axolotl vers le curseur
    const dxMove = this.targetX - this.playerX;
    const dyMove = this.targetY - this.playerY;
    const followFactor = Math.min(1, dt * 15);
    this.playerX += dxMove * followFactor;
    this.playerY += dyMove * followFactor;

    if (Math.hypot(dxMove, dyMove) > 2) {
      this.playerTilt = Math.max(-0.45, Math.min(0.45, dxMove * 0.014));
    } else {
      this.playerTilt *= 0.9;
    }

    this.trailTimer -= dt;
    if (this.trailTimer <= 0 && Math.hypot(dxMove, dyMove) > 4) {
      this.trailTimer = 0.075;
      this.bubbles.push({
        x: this.playerX + (Math.random() - 0.5) * 8,
        y: this.playerY + (Math.random() - 0.5) * 8,
        radius: 2 + Math.random() * 2,
        life: 0,
        maxLife: 0.55,
        color: 'rgba(228, 228, 231, 0.55)',
      });
    }

    this.elapsedSec += dt;
    const nextScore = Math.floor(this.elapsedSec) + this.pearlsCollected * 5;
    if (nextScore !== this.score || Math.floor(this.elapsedSec) !== this.lastHudSecond) {
      this.score = nextScore;
      this.lastHudSecond = Math.floor(this.elapsedSec);
      if (this.score > this.bestScore) {
        this.bestScore = this.score;
      }
      this.emitStats();
    }

    // Apparition progressive des dangers
    const difficulty = Math.min(1, this.elapsedSec / 55);
    this.spawnTimer -= dt;
    if (this.spawnTimer <= 0) {
      const count = this.elapsedSec > 26 && Math.random() < 0.35 ? 2 : 1;
      for (let i = 0; i < count; i++) {
        this.queueWarning(difficulty);
      }
      this.spawnTimer = Math.max(0.32, 0.96 - difficulty * 0.58);
    }

    // Apparition des perles nacrées
    this.pearlTimer -= dt;
    if (this.pearlTimer <= 0 && this.pearls.length < 2) {
      this.spawnPearl();
      this.pearlTimer = 3.2;
    }

    // Passage alerte -> projectile actif
    const remainingWarnings: IncomingWarning[] = [];
    for (const w of this.warnings) {
      w.remaining -= dt;
      if (w.remaining <= 0) {
        this.hazards.push({
          x: w.x,
          y: w.y,
          vx: w.vx,
          vy: w.vy,
          radius: w.radius,
          spin: Math.random() * Math.PI * 2,
          spinSpeed: w.kind === 'urchin' ? 2.4 : 0,
          kind: w.kind,
        });
      } else {
        remainingWarnings.push(w);
      }
    }
    this.warnings = remainingWarnings;

    // Mise à jour des projectiles & collision axolotl
    const playerHitR = 10.5;
    let hitPlayer = false;
    this.hazards = this.hazards.filter((h) => {
      h.x += h.vx * dt;
      h.y += h.vy * dt;
      h.spin += h.spinSpeed * dt;

      const dist = Math.hypot(h.x - this.playerX, h.y - this.playerY);
      if (dist < h.radius + playerHitR) {
        hitPlayer = true;
        return true;
      }

      return h.x > -55 && h.x < DODGE_W + 55 && h.y > -55 && h.y < DODGE_H + 55;
    });

    if (hitPlayer) {
      this.triggerGameOver();
      return;
    }

    // Collecte des perles
    this.pearls = this.pearls.filter((pearl) => {
      pearl.age += dt;
      if (pearl.age >= pearl.lifetime) return false;

      const dist = Math.hypot(pearl.x - this.playerX, pearl.y - this.playerY);
      if (dist <= pearl.radius + 15) {
        this.pearlsCollected += 1;
        this.score = Math.floor(this.elapsedSec) + this.pearlsCollected * 5;
        if (this.score > this.bestScore) {
          this.bestScore = this.score;
        }
        soundEffects.playPearlCollect();
        for (let i = 0; i < 8; i++) {
          const a = (Math.PI * 2 * i) / 8;
          this.bubbles.push({
            x: pearl.x + Math.cos(a) * 10,
            y: pearl.y + Math.sin(a) * 10,
            radius: 2.5,
            life: 0,
            maxLife: 0.45,
            color: '#67e8f9',
          });
        }
        this.emitStats();
        return false;
      }
      return true;
    });
  }

  private queueWarning(difficulty: number): void {
    const sides: EdgeSide[] = ['left', 'right', 'top', 'bottom'];
    const side = sides[Math.floor(Math.random() * sides.length)];

    let x = 0;
    let y = 0;
    if (side === 'left') {
      x = 0;
      y = 48 + Math.random() * (DODGE_H - 70);
    } else if (side === 'right') {
      x = DODGE_W;
      y = 48 + Math.random() * (DODGE_H - 70);
    } else if (side === 'top') {
      x = 24 + Math.random() * (DODGE_W - 48);
      y = 32;
    } else {
      x = 24 + Math.random() * (DODGE_W - 48);
      y = DODGE_H;
    }

    const roll = Math.random();
    let kind: HazardKind = 'urchin';
    if (this.elapsedSec > 18 && roll < 0.3) {
      kind = 'orb';
    } else if (this.elapsedSec > 8 && roll < 0.62) {
      kind = 'dart';
    }

    // Vise soit directement le joueur (pour les orbes), soit vers le cœur de l'arène avec dispersion
    const aimX =
      kind === 'orb'
        ? this.playerX
        : DODGE_W * (0.28 + Math.random() * 0.44);
    const aimY =
      kind === 'orb'
        ? this.playerY
        : DODGE_H * (0.28 + Math.random() * 0.44);

    const angle = Math.atan2(aimY - y, aimX - x);
    const baseSpeed =
      kind === 'dart'
        ? 165 + difficulty * 95
        : kind === 'orb'
          ? 130 + difficulty * 75
          : 105 + difficulty * 75;
    const radius = kind === 'dart' ? 7 : kind === 'orb' ? 9.5 : 12.5;

    this.warnings.push({
      side,
      x,
      y,
      vx: Math.cos(angle) * baseSpeed,
      vy: Math.sin(angle) * baseSpeed,
      radius,
      kind,
      remaining: 0.56,
    });
  }

  private spawnPearl(): void {
    this.pearls.push({
      x: 42 + Math.random() * (DODGE_W - 84),
      y: 66 + Math.random() * (DODGE_H - 110),
      radius: 8,
      age: 0,
      lifetime: 7.5,
    });
  }

  private triggerGameOver(): void {
    if (this.phase === 'gameover') return;
    this.phase = 'gameover';
    if (this.score > this.bestScore) {
      this.bestScore = this.score;
    }
    soundEffects.playAxoBonk();
    const finalStats = this.getSnapshotStats();
    this.callbacks.onStatsChange?.(finalStats);
    this.callbacks.onGameOver?.(finalStats);
  }

  private render(): void {
    const ctx = this.ctx;

    // Arène abyssale stylisée
    const grad = ctx.createRadialGradient(
      DODGE_W / 2,
      DODGE_H / 2,
      25,
      DODGE_W / 2,
      DODGE_H / 2,
      DODGE_H * 0.72
    );
    grad.addColorStop(0, '#0f172a');
    grad.addColorStop(0.65, '#070b14');
    grad.addColorStop(1, '#03050a');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, DODGE_W, DODGE_H);

    // Cercles de courants marins discrets
    ctx.save();
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.08)';
    ctx.lineWidth = 1;
    for (const r of [60, 120, 180]) {
      ctx.beginPath();
      ctx.arc(DODGE_W / 2, DODGE_H / 2 + 8, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();

    // Bulles de sillage
    for (const b of this.bubbles) {
      const alpha = Math.max(0, 1 - b.life / b.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = b.color;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Perles nacrées bonus (+5)
    for (const pearl of this.pearls) {
      const pulse = 1 + Math.sin(this.worldTime * 5 + pearl.x) * 0.12;
      const blink =
        pearl.lifetime - pearl.age < 1.5 && Math.floor(pearl.age * 10) % 2 === 0 ? 0.35 : 1;
      ctx.save();
      ctx.globalAlpha = blink;
      const pGlow = ctx.createRadialGradient(
        pearl.x,
        pearl.y,
        2,
        pearl.x,
        pearl.y,
        pearl.radius * 2.3 * pulse
      );
      pGlow.addColorStop(0, 'rgba(103, 232, 249, 0.55)');
      pGlow.addColorStop(1, 'rgba(103, 232, 249, 0)');
      ctx.fillStyle = pGlow;
      ctx.beginPath();
      ctx.arc(pearl.x, pearl.y, pearl.radius * 2.3 * pulse, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#f8fafc';
      ctx.strokeStyle = '#67e8f9';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(pearl.x, pearl.y, pearl.radius * pulse, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(pearl.x - 2.5, pearl.y - 2.5, 2.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Indicateurs d'alerte aux bords avant apparition
    for (const w of this.warnings) {
      const pulse = 0.45 + 0.55 * Math.sin((1 - w.remaining / 0.56) * Math.PI * 4);
      const wx = Math.max(10, Math.min(DODGE_W - 10, w.x));
      const wy = Math.max(38, Math.min(DODGE_H - 10, w.y));
      ctx.save();
      ctx.fillStyle = `rgba(251, 113, 133, ${0.75 * pulse})`;
      ctx.strokeStyle = '#ffe4e6';
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.arc(wx, wy, 5.5 + pulse * 2.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    // Dangers marins actifs
    for (const h of this.hazards) {
      this.drawHazard(h);
    }

    // Axolotl Baffou N&B neutre
    this.drawBaffouPlayer();

    // HUD
    this.drawHud();

    if (this.phase === 'ready') {
      this.drawReadyOverlay();
    }
  }

  private drawHazard(h: Hazard): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.translate(h.x, h.y);

    if (h.kind === 'urchin') {
      ctx.rotate(h.spin);
      ctx.fillStyle = '#18181b';
      ctx.strokeStyle = '#fb7185';
      ctx.lineWidth = 1.6;
      // Épines d'oursin
      for (let i = 0; i < 8; i++) {
        const a = (Math.PI * 2 * i) / 8;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a - 0.18) * (h.radius * 0.65), Math.sin(a - 0.18) * (h.radius * 0.65));
        ctx.lineTo(Math.cos(a) * (h.radius + 4), Math.sin(a) * (h.radius + 4));
        ctx.lineTo(Math.cos(a + 0.18) * (h.radius * 0.65), Math.sin(a + 0.18) * (h.radius * 0.65));
        ctx.closePath();
        ctx.fillStyle = '#f43f5e';
        ctx.fill();
      }
      ctx.fillStyle = '#18181b';
      ctx.beginPath();
      ctx.arc(0, 0, h.radius * 0.72, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (h.kind === 'dart') {
      ctx.rotate(Math.atan2(h.vy, h.vx));
      ctx.fillStyle = '#fb923c';
      ctx.strokeStyle = '#ffedd5';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(h.radius + 5, 0);
      ctx.lineTo(-h.radius - 2, -5.5);
      ctx.lineTo(-h.radius + 2, 0);
      ctx.lineTo(-h.radius - 2, 5.5);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else {
      const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, h.radius * 1.8);
      glow.addColorStop(0, 'rgba(244, 63, 94, 0.75)');
      glow.addColorStop(1, 'rgba(244, 63, 94, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, 0, h.radius * 1.8, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#ffe4e6';
      ctx.strokeStyle = '#e11d48';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, h.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    ctx.restore();
  }

  private drawBaffouPlayer(): void {
    const ctx = this.ctx;
    const flutter = Math.sin(this.worldTime * 8) * 0.12;

    ctx.save();
    ctx.translate(this.playerX, this.playerY);
    ctx.rotate(this.playerTilt);

    // Aura subtile autour du joueur pour lisibilité parfaite dans l'arène sombre
    const aura = ctx.createRadialGradient(0, 0, 4, 0, 0, 22);
    aura.addColorStop(0, 'rgba(255, 255, 255, 0.22)');
    aura.addColorStop(1, 'rgba(255, 255, 255, 0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(0, 0, 22, 0, Math.PI * 2);
    ctx.fill();

    // Branchies N&B des deux côtés (vue plongeante stylisée)
    for (const dir of [-1, 1]) {
      for (let i = -1; i <= 1; i++) {
        const angle = (dir === -1 ? Math.PI : 0) + i * 0.34 + flutter * dir;
        const ex = dir * 8 + Math.cos(angle) * 9;
        const ey = -1 + Math.sin(angle) * 9;
        ctx.strokeStyle = '#52525b';
        ctx.lineWidth = 2.2;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(dir * 8, -1 + i * 2);
        ctx.lineTo(ex, ey);
        ctx.stroke();
      }
    }

    // Tête/corps rond blanc nacré -> gris doux
    const grad = ctx.createLinearGradient(0, -11, 0, 11);
    grad.addColorStop(0, '#ffffff');
    grad.addColorStop(1, '#d4d4d8');
    ctx.fillStyle = grad;
    ctx.strokeStyle = '#18181b';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.ellipse(0, 0, 12.5, 10.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Yeux neutres simples & bouche droite (fidèle à Baffou)
    ctx.fillStyle = '#09090b';
    ctx.beginPath();
    ctx.arc(-4.2, -1.5, 1.75, 0, Math.PI * 2);
    ctx.arc(4.2, -1.5, 1.75, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#27272a';
    ctx.lineWidth = 1.15;
    ctx.beginPath();
    ctx.moveTo(-2.5, 3);
    ctx.lineTo(2.5, 3);
    ctx.stroke();

    ctx.restore();
  }

  private drawHud(): void {
    const ctx = this.ctx;
    const secs = Math.floor(this.elapsedSec);
    const mm = String(Math.floor(secs / 60)).padStart(2, '0');
    const ss = String(secs % 60).padStart(2, '0');

    ctx.save();
    ctx.fillStyle = 'rgba(9, 9, 11, 0.72)';
    ctx.fillRect(0, 0, DODGE_W, 34);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, 34);
    ctx.lineTo(DODGE_W, 34);
    ctx.stroke();

    ctx.textAlign = 'left';
    ctx.font = '800 16px system-ui, -apple-system, sans-serif';
    ctx.fillStyle = '#fafafa';
    ctx.fillText(`Score ${this.score}`, 14, 22);

    ctx.textAlign = 'center';
    ctx.font = '600 12px ui-monospace, SFMono-Regular, monospace';
    ctx.fillStyle = '#a1a1aa';
    ctx.fillText(`${mm}:${ss}`, DODGE_W / 2, 21);

    ctx.textAlign = 'right';
    ctx.font = '700 12px system-ui, -apple-system, sans-serif';
    ctx.fillStyle = '#67e8f9';
    ctx.fillText(`● ${this.pearlsCollected} perles`, DODGE_W - 14, 21);
    ctx.restore();
  }

  private drawReadyOverlay(): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.fillStyle = 'rgba(9, 9, 11, 0.72)';
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
    ctx.lineWidth = 1.2;
    const boxW = 276;
    const boxH = 62;
    const bx = (DODGE_W - boxW) / 2;
    const by = DODGE_H * 0.64;
    ctx.beginPath();
    ctx.roundRect(bx, by, boxW, boxH, 16);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.fillStyle = '#fafafa';
    ctx.font = '700 13px system-ui, -apple-system, sans-serif';
    ctx.fillText('Clique ou touche pour esquiver', DODGE_W / 2, by + 25);
    ctx.fillStyle = '#a1a1aa';
    ctx.font = '500 11px system-ui, -apple-system, sans-serif';
    ctx.fillText('Évite les oursins et attrape les perles (+5)', DODGE_W / 2, by + 44);
    ctx.restore();
  }
}
