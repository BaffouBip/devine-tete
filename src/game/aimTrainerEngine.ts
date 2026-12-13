import { soundEffects } from '../utils/soundEffects';

export const AIM_W = 360;
export const AIM_H = 410;
export const AIM_MAX_MISSES = 2;

export type AimPhase = 'ready' | 'playing' | 'gameover';

export interface AimStats {
  phase: AimPhase;
  score: number;
  bestScore: number;
  livesLeft: number;
  combo: number;
  accuracy: number;
  avgReactionMs: number;
}

interface Target {
  id: number;
  x: number;
  y: number;
  radius: number;
  age: number;
  lifetime: number;
  spawnedAt: number;
  isGolden: boolean;
}

interface BurstRing {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  color: string;
  life: number;
  maxLife: number;
}

interface BurstParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  life: number;
  maxLife: number;
}

interface FloatingCallout {
  x: number;
  y: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
}

export interface AimCallbacks {
  onStatsChange?: (stats: AimStats) => void;
  onGameOver?: (stats: AimStats) => void;
}

export class AimTrainerEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private callbacks: AimCallbacks;

  private phase: AimPhase = 'ready';
  private score = 0;
  private bestScore = 0;
  private misses = 0;
  private combo = 0;
  private shotsTotal = 0;
  private shotsHit = 0;
  private reactionSumMs = 0;

  private targets: Target[] = [];
  private rings: BurstRing[] = [];
  private particles: BurstParticle[] = [];
  private callouts: FloatingCallout[] = [];
  private nextTargetId = 1;

  private pointerX = AIM_W / 2;
  private pointerY = AIM_H / 2;
  private pointerInside = false;
  private missFlashTimer = 0;
  private worldTime = 0;

  private rafId: number | null = null;
  private lastFrameTs = 0;
  private destroyed = false;

  constructor(canvas: HTMLCanvasElement, initialBestScore: number, callbacks: AimCallbacks) {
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
    this.canvas.width = Math.round(AIM_W * dpr);
    this.canvas.height = Math.round(AIM_H * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  public setBestScore(best: number): void {
    this.bestScore = Math.max(this.bestScore, best);
    this.emitStats();
  }

  public setPointer(clientX: number, clientY: number, inside: boolean): void {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    this.pointerX = ((clientX - rect.left) / rect.width) * AIM_W;
    this.pointerY = ((clientY - rect.top) / rect.height) * AIM_H;
    this.pointerInside = inside;
  }

  public start(): void {
    if (this.destroyed) return;
    this.phase = 'playing';
    this.score = 0;
    this.misses = 0;
    this.combo = 0;
    this.shotsTotal = 0;
    this.shotsHit = 0;
    this.reactionSumMs = 0;
    this.targets = [];
    this.rings = [];
    this.particles = [];
    this.callouts = [];
    this.missFlashTimer = 0;

    this.spawnTarget();
    this.emitStats();
  }

  public handleHitAt(clientX: number, clientY: number): void {
    if (this.destroyed) return;
    this.setPointer(clientX, clientY, true);

    if (this.phase !== 'playing') {
      this.start();
      return;
    }

    this.shotsTotal += 1;
    const now = performance.now();

    // Cherche la cible touchée (priorité à la plus proche du clic)
    let hitIndex = -1;
    let bestDist = Infinity;

    for (let i = 0; i < this.targets.length; i++) {
      const t = this.targets[i];
      const dx = this.pointerX - t.x;
      const dy = this.pointerY - t.y;
      const dist = Math.hypot(dx, dy);
      if (dist <= t.radius + 3 && dist < bestDist) {
        bestDist = dist;
        hitIndex = i;
      }
    }

    if (hitIndex === -1) {
      // Clic dans le vide : casse le combo mais ne consomme pas une vie (seules 2 cibles disparues font perdre)
      this.combo = 0;
      this.rings.push({
        x: this.pointerX,
        y: this.pointerY,
        radius: 3,
        maxRadius: 18,
        color: 'rgba(161, 161, 170, 0.55)',
        life: 0,
        maxLife: 0.25,
      });
      this.callouts.push({
        x: this.pointerX,
        y: this.pointerY - 10,
        text: 'À côté',
        color: '#a1a1aa',
        life: 0,
        maxLife: 0.45,
      });
      soundEffects.playAimMiss();
      this.emitStats();
      return;
    }

    const hitTarget = this.targets[hitIndex];
    this.targets.splice(hitIndex, 1);

    const isBullseye = bestDist <= hitTarget.radius * 0.4;
    const points = (isBullseye ? 2 : 1) + (hitTarget.isGolden ? 1 : 0);

    this.shotsHit += 1;
    this.combo += 1;
    this.score += points;
    if (this.score > this.bestScore) {
      this.bestScore = this.score;
    }
    this.reactionSumMs += Math.max(80, now - hitTarget.spawnedAt);

    const burstColor = isBullseye ? '#fde047' : '#ffffff';
    this.rings.push({
      x: hitTarget.x,
      y: hitTarget.y,
      radius: hitTarget.radius * 0.4,
      maxRadius: hitTarget.radius * 2.1,
      color: burstColor,
      life: 0,
      maxLife: 0.34,
    });

    for (let i = 0; i < 10; i++) {
      const angle = (Math.PI * 2 * i) / 10 + Math.random() * 0.35;
      const spd = 75 + Math.random() * 95;
      this.particles.push({
        x: hitTarget.x,
        y: hitTarget.y,
        vx: Math.cos(angle) * spd,
        vy: Math.sin(angle) * spd,
        size: 2.2 + Math.random() * 2.4,
        color: i % 2 === 0 ? burstColor : '#e4e4e7',
        life: 0,
        maxLife: 0.32 + Math.random() * 0.16,
      });
    }

    this.callouts.push({
      x: hitTarget.x,
      y: hitTarget.y - 12,
      text: isBullseye ? `+${points} PARFAIT` : `+${points}`,
      color: isBullseye ? '#fde047' : '#fafafa',
      life: 0,
      maxLife: 0.55,
    });

    soundEffects.playAimHit(isBullseye);

    // Enchaîne directement la cible suivante (et parfois une 2ème cible bonus à partir de 10 pts)
    this.spawnTarget();
    if (this.score >= 12 && this.targets.length < 2 && this.score % 3 === 0) {
      this.spawnTarget();
    }

    this.emitStats();
  }

  public destroy(): void {
    this.destroyed = true;
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  private getSnapshotStats(): AimStats {
    const accuracy =
      this.shotsTotal > 0 ? Math.round((this.shotsHit / this.shotsTotal) * 100) : 100;
    const avgReactionMs =
      this.shotsHit > 0 ? Math.round(this.reactionSumMs / this.shotsHit) : 0;
    return {
      phase: this.phase,
      score: this.score,
      bestScore: this.bestScore,
      livesLeft: Math.max(0, AIM_MAX_MISSES - this.misses),
      combo: this.combo,
      accuracy,
      avgReactionMs,
    };
  }

  private emitStats(): void {
    this.callbacks.onStatsChange?.(this.getSnapshotStats());
  }

  private spawnTarget(): void {
    const difficulty = Math.min(1, this.score / 55);
    const radius = Math.round(28 - difficulty * 9.5);
    const lifetime = Math.max(0.76, 1.85 - difficulty * 1.04);

    const padX = radius + 24;
    const padTop = radius + 48;
    const padBottom = radius + 26;

    let x = AIM_W / 2;
    let y = AIM_H / 2;

    // Évite de placer une nouvelle cible pile sur une existante
    for (let attempt = 0; attempt < 12; attempt++) {
      const cx = padX + Math.random() * (AIM_W - padX * 2);
      const cy = padTop + Math.random() * (AIM_H - padTop - padBottom);
      const tooClose = this.targets.some((other) => Math.hypot(cx - other.x, cy - other.y) < 70);
      x = cx;
      y = cy;
      if (!tooClose) break;
    }

    this.targets.push({
      id: this.nextTargetId++,
      x,
      y,
      radius,
      age: 0,
      lifetime,
      spawnedAt: performance.now(),
      isGolden: this.score > 0 && this.score % 9 === 0,
    });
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
    this.missFlashTimer = Math.max(0, this.missFlashTimer - dt * 2.5);

    this.rings = this.rings.filter((r) => {
      r.life += dt;
      return r.life < r.maxLife;
    });

    this.particles = this.particles.filter((p) => {
      p.life += dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= 0.92;
      p.vy *= 0.92;
      return p.life < p.maxLife;
    });

    this.callouts = this.callouts.filter((c) => {
      c.life += dt;
      c.y -= 26 * dt;
      return c.life < c.maxLife;
    });

    if (this.phase !== 'playing') return;

    const expired: Target[] = [];
    const alive: Target[] = [];

    for (const t of this.targets) {
      t.age += dt;
      if (t.age >= t.lifetime) {
        expired.push(t);
      } else {
        alive.push(t);
      }
    }

    this.targets = alive;

    if (expired.length > 0) {
      for (const t of expired) {
        this.misses += 1;
        this.combo = 0;
        this.missFlashTimer = 1;
        this.rings.push({
          x: t.x,
          y: t.y,
          radius: t.radius,
          maxRadius: 4,
          color: '#fb7185',
          life: 0,
          maxLife: 0.35,
        });
        this.callouts.push({
          x: t.x,
          y: t.y,
          text: 'Expirée !',
          color: '#fda4af',
          life: 0,
          maxLife: 0.65,
        });
        soundEffects.playAimMiss();
      }

      if (this.misses >= AIM_MAX_MISSES) {
        this.phase = 'gameover';
        this.targets = [];
        const finalStats = this.getSnapshotStats();
        this.callbacks.onStatsChange?.(finalStats);
        this.callbacks.onGameOver?.(finalStats);
        return;
      }

      // Fait réapparaître une cible si l'arène devient vide après un raté
      if (this.targets.length === 0) {
        this.spawnTarget();
      }
      this.emitStats();
    }
  }

  private render(): void {
    const ctx = this.ctx;

    // Fond tactique sombre stylisé
    const bgGrad = ctx.createRadialGradient(
      AIM_W / 2,
      AIM_H / 2,
      20,
      AIM_W / 2,
      AIM_H / 2,
      AIM_H * 0.72
    );
    bgGrad.addColorStop(0, '#14141b');
    bgGrad.addColorStop(1, '#07070a');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, AIM_W, AIM_H);

    // Grille fine & cercles radar discrets
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.035)';
    ctx.lineWidth = 1;
    for (let x = 45; x < AIM_W; x += 45) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, AIM_H);
      ctx.stroke();
    }
    for (let y = 45; y < AIM_H; y += 45) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(AIM_W, y);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.05)';
    for (const r of [65, 130, 195]) {
      ctx.beginPath();
      ctx.arc(AIM_W / 2, AIM_H / 2, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();

    // Flash rouge doux sur les bords si une cible expire
    if (this.missFlashTimer > 0) {
      ctx.save();
      ctx.strokeStyle = `rgba(244, 63, 94, ${this.missFlashTimer * 0.6})`;
      ctx.lineWidth = 12;
      ctx.strokeRect(0, 0, AIM_W, AIM_H);
      ctx.restore();
    }

    // Ondes et éclats
    for (const ring of this.rings) {
      const p = ring.life / ring.maxLife;
      const r = ring.radius + (ring.maxRadius - ring.radius) * p;
      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - p);
      ctx.strokeStyle = ring.color;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(ring.x, ring.y, Math.max(1, r), 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    for (const pt of this.particles) {
      const p = pt.life / pt.maxLife;
      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - p);
      ctx.fillStyle = pt.color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.size * (1 - p * 0.4), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Cibles actives (ou cible d'aperçu en mode ready)
    if (this.phase === 'ready') {
      this.drawReadyOverlay();
    } else {
      for (const target of this.targets) {
        this.drawTarget(target);
      }
    }

    // Callouts (+1, +2 PARFAIT, Expirée !)
    for (const c of this.callouts) {
      const alpha = Math.max(0, 1 - c.life / c.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = '800 12px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = c.color;
      ctx.fillText(c.text, c.x, c.y);
      ctx.restore();
    }

    // Barre HUD supérieure intégrée dans le canvas
    this.drawHud();

    // Viseur tactique fin suivant la souris
    if (this.pointerInside && this.phase === 'playing') {
      this.drawCrosshair(this.pointerX, this.pointerY);
    }
  }

  private drawTarget(t: Target): void {
    const ctx = this.ctx;
    const remainingRatio = Math.max(0, 1 - t.age / t.lifetime);
    const popIn = Math.min(1, t.age / 0.09);
    const r = t.radius * (0.45 + 0.55 * popIn);

    const timerColor =
      remainingRatio > 0.52
        ? '#e4e4e7'
        : remainingRatio > 0.26
          ? '#fbbf24'
          : '#f43f5e';

    ctx.save();

    // Halo doux sous la cible
    const glowGrad = ctx.createRadialGradient(t.x, t.y, r * 0.2, t.x, t.y, r * 1.5);
    glowGrad.addColorStop(
      0,
      t.isGolden ? 'rgba(250, 204, 21, 0.28)' : 'rgba(255, 255, 255, 0.16)'
    );
    glowGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = glowGrad;
    ctx.beginPath();
    ctx.arc(t.x, t.y, r * 1.5, 0, Math.PI * 2);
    ctx.fill();

    // Anneau externe de compte à rebours
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.arc(t.x, t.y, r + 5, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = timerColor;
    ctx.lineWidth = 3.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(
      t.x,
      t.y,
      r + 5,
      -Math.PI / 2,
      -Math.PI / 2 + Math.PI * 2 * remainingRatio
    );
    ctx.stroke();

    // Corps de la cible (cercles concentriques stylisés)
    ctx.fillStyle = t.isGolden ? '#fef08a' : '#fafafa';
    ctx.beginPath();
    ctx.arc(t.x, t.y, r, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#18181b';
    ctx.beginPath();
    ctx.arc(t.x, t.y, r * 0.68, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = t.isGolden ? '#facc15' : '#ffffff';
    ctx.beginPath();
    ctx.arc(t.x, t.y, r * 0.36, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  private drawReadyOverlay(): void {
    const ctx = this.ctx;
    const pulse = 1 + Math.sin(this.worldTime * 3.5) * 0.06;
    const demoTarget: Target = {
      id: 0,
      x: AIM_W / 2,
      y: AIM_H * 0.44,
      radius: 30 * pulse,
      age: 0.4,
      lifetime: 1.5,
      spawnedAt: 0,
      isGolden: false,
    };
    this.drawTarget(demoTarget);

    ctx.save();
    ctx.fillStyle = 'rgba(9, 9, 11, 0.72)';
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
    ctx.lineWidth = 1.2;
    const boxW = 274;
    const boxH = 62;
    const bx = (AIM_W - boxW) / 2;
    const by = AIM_H * 0.66;
    ctx.beginPath();
    ctx.roundRect(bx, by, boxW, boxH, 16);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.fillStyle = '#fafafa';
    ctx.font = '700 13px system-ui, -apple-system, sans-serif';
    ctx.fillText('Clique sur la cible pour démarrer', AIM_W / 2, by + 25);
    ctx.fillStyle = '#a1a1aa';
    ctx.font = '500 11px system-ui, -apple-system, sans-serif';
    ctx.fillText('2 cibles disparues = partie terminée', AIM_W / 2, by + 44);
    ctx.restore();
  }

  private drawHud(): void {
    const ctx = this.ctx;
    const livesLeft = Math.max(0, AIM_MAX_MISSES - this.misses);

    ctx.save();
    // Score à gauche
    ctx.textAlign = 'left';
    ctx.font = '800 22px system-ui, -apple-system, sans-serif';
    ctx.fillStyle = '#fafafa';
    ctx.fillText(String(this.score), 16, 30);

    if (this.combo >= 3 && this.phase === 'playing') {
      ctx.font = '700 11px system-ui, -apple-system, sans-serif';
      ctx.fillStyle = '#fde047';
      ctx.fillText(`x${this.combo} combo`, 16, 46);
    }

    // Vies (2 pastilles / cœurs nets) à droite
    ctx.textAlign = 'right';
    ctx.font = '600 11px system-ui, -apple-system, sans-serif';
    ctx.fillStyle = '#a1a1aa';
    ctx.fillText('Vies', AIM_W - 58, 26);

    for (let i = 0; i < AIM_MAX_MISSES; i++) {
      const cx = AIM_W - 40 + i * 18;
      const cy = 22;
      const alive = i < livesLeft;
      ctx.fillStyle = alive ? '#f43f5e' : 'rgba(255, 255, 255, 0.12)';
      ctx.strokeStyle = alive ? '#fda4af' : 'rgba(255, 255, 255, 0.2)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(cx, cy, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawCrosshair(x: number, y: number): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.72)';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(x - 9, y);
    ctx.lineTo(x - 3, y);
    ctx.moveTo(x + 3, y);
    ctx.lineTo(x + 9, y);
    ctx.moveTo(x, y - 9);
    ctx.lineTo(x, y - 3);
    ctx.moveTo(x, y + 3);
    ctx.lineTo(x, y + 9);
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(x, y, 1.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}
