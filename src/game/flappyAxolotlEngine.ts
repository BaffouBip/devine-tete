import { soundEffects } from '../utils/soundEffects';

export const WORLD_W = 360;
export const WORLD_H = 460;
const SURFACE_H = 18;
const SEABED_H = 44;
const PLAY_TOP = SURFACE_H + 8;
const PLAY_BOTTOM = WORLD_H - SEABED_H;

const AXO_X = 104;
const HITBOX_R = 13.2;
const GRAVITY = 735;
const SWIM_IMPULSE = -276;
const MAX_FALL_SPEED = 360;
const PILLAR_WIDTH = 52;
const PILLAR_SPACING = 196;
const POINTS_PER_BIOME = 6;

export type FlappyGamePhase = 'ready' | 'playing' | 'gameover';

const BAFFOU_PALETTE = {
  bodyTop: '#ffffff',
  bodyMid: '#e4e4e7',
  bodyBottom: '#a1a1aa',
  belly: '#fafafa',
  fin: 'rgba(244, 244, 245, 0.72)',
  finEdge: '#52525b',
  gillStem: '#52525b',
  gillFilamentDark: '#27272a',
  gillFilamentLight: '#d4d4d8',
  outline: '#18181b',
  eye: '#09090b',
  mouth: '#27272a',
};

type Rgb = [number, number, number];

interface BiomeTheme {
  id: 'lagoon' | 'kelp' | 'twilight' | 'abyss';
  name: string;
  badge: string;
  waterTop: Rgb;
  waterMid: Rgb;
  waterDeep: Rgb;
  surfaceTint: Rgb;
  ridgeFar: Rgb;
  ridgeNear: Rgb;
  sandTop: Rgb;
  sandBottom: Rgb;
  pillarMain: Rgb;
  pillarHighlight: Rgb;
  pillarShadow: Rgb;
  accent: Rgb;
  sunbeamAlpha: number;
  kelpDensity: number;
  jellyAlpha: number;
  biolumAlpha: number;
}

const BIOMES: BiomeTheme[] = [
  {
    id: 'lagoon',
    name: 'Lagon Ensoleillé',
    badge: '☀️ Lagon Ensoleillé',
    waterTop: [56, 189, 248],
    waterMid: [14, 165, 233],
    waterDeep: [3, 105, 161],
    surfaceTint: [186, 230, 253],
    ridgeFar: [12, 130, 186],
    ridgeNear: [7, 89, 133],
    sandTop: [246, 219, 158],
    sandBottom: [214, 175, 106],
    pillarMain: [244, 114, 148],
    pillarHighlight: [253, 164, 175],
    pillarShadow: [190, 62, 101],
    accent: [253, 224, 71],
    sunbeamAlpha: 0.24,
    kelpDensity: 0.25,
    jellyAlpha: 0,
    biolumAlpha: 0.05,
  },
  {
    id: 'kelp',
    name: 'Forêt de Kelp',
    badge: '🌿 Forêt de Kelp',
    waterTop: [45, 212, 191],
    waterMid: [13, 148, 136],
    waterDeep: [17, 94, 89],
    surfaceTint: [153, 246, 228],
    ridgeFar: [15, 118, 110],
    ridgeNear: [19, 78, 74],
    sandTop: [145, 196, 159],
    sandBottom: [84, 138, 104],
    pillarMain: [74, 184, 132],
    pillarHighlight: [134, 239, 172],
    pillarShadow: [22, 101, 52],
    accent: [254, 240, 138],
    sunbeamAlpha: 0.17,
    kelpDensity: 1.0,
    jellyAlpha: 0.1,
    biolumAlpha: 0.16,
  },
  {
    id: 'twilight',
    name: 'Récif Crépusculaire',
    badge: '🌸 Récif Crépusculaire',
    waterTop: [192, 132, 252],
    waterMid: [99, 102, 241],
    waterDeep: [30, 27, 75],
    surfaceTint: [245, 208, 254],
    ridgeFar: [67, 56, 148],
    ridgeNear: [40, 32, 92],
    sandTop: [138, 117, 173],
    sandBottom: [76, 61, 115],
    pillarMain: [168, 85, 217],
    pillarHighlight: [216, 180, 254],
    pillarShadow: [88, 28, 135],
    accent: [251, 191, 36],
    sunbeamAlpha: 0.09,
    kelpDensity: 0.5,
    jellyAlpha: 0.45,
    biolumAlpha: 0.45,
  },
  {
    id: 'abyss',
    name: 'Abysses Bioluminescents',
    badge: '✨ Abysses Bioluminescents',
    waterTop: [30, 41, 59],
    waterMid: [15, 23, 42],
    waterDeep: [3, 7, 18],
    surfaceTint: [103, 232, 249],
    ridgeFar: [20, 30, 56],
    ridgeNear: [10, 15, 32],
    sandTop: [51, 65, 85],
    sandBottom: [15, 23, 42],
    pillarMain: [39, 55, 82],
    pillarHighlight: [34, 211, 238],
    pillarShadow: [15, 23, 42],
    accent: [56, 239, 255],
    sunbeamAlpha: 0.03,
    kelpDensity: 0.35,
    jellyAlpha: 0.92,
    biolumAlpha: 1.0,
  },
];

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpRgb(c1: Rgb, c2: Rgb, t: number): Rgb {
  return [
    Math.round(lerp(c1[0], c2[0], t)),
    Math.round(lerp(c1[1], c2[1], t)),
    Math.round(lerp(c1[2], c2[2], t)),
  ];
}

function rgbStr(c: Rgb, alpha = 1): string {
  return alpha >= 1
    ? `rgb(${c[0]}, ${c[1]}, ${c[2]})`
    : `rgba(${c[0]}, ${c[1]}, ${c[2]}, ${alpha})`;
}

interface Pillar {
  x: number;
  gapCenterY: number;
  gapHeight: number;
  passed: boolean;
  seed: number;
}

interface BubbleParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  alpha: number;
  wobblePhase: number;
  life: number;
  maxLife: number;
}

interface BgFish {
  x: number;
  y: number;
  speed: number;
  size: number;
  phase: number;
  tintIndex: number;
}

interface BgJelly {
  x: number;
  y: number;
  speedY: number;
  size: number;
  phase: number;
  hue: 'cyan' | 'pink';
}

interface FloatingScorePop {
  x: number;
  y: number;
  text: string;
  life: number;
  maxLife: number;
}

export interface FlappyCallbacks {
  onPhaseChange?: (phase: FlappyGamePhase) => void;
  onScoreChange?: (score: number, biomeBadge: string) => void;
  onGameOver?: (score: number, bestScore: number, biomeBadge: string) => void;
}

export class FlappyAxolotlEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private callbacks: FlappyCallbacks;

  private phase: FlappyGamePhase = 'ready';
  private score = 0;
  private bestScore = 0;

  private axoY = WORLD_H * 0.45;
  private axoVy = 0;
  private axoTilt = 0;
  private flapEnergy = 0;

  private worldTime = 0;
  private scrollDistance = 0;
  private gameOverCooldown = 0;

  private currentBiomeIdx = 0;
  private prevBiomeIdx = 0;
  private biomeBlend = 1;
  private biomeBannerText: string | null = null;
  private biomeBannerTimer = 0;

  private pillars: Pillar[] = [];
  private ambientBubbles: BubbleParticle[] = [];
  private swimBubbles: BubbleParticle[] = [];
  private scorePops: FloatingScorePop[] = [];
  private bgFish: BgFish[] = [];
  private bgJellies: BgJelly[] = [];

  private rafId: number | null = null;
  private lastFrameTs = 0;
  private destroyed = false;

  constructor(
    canvas: HTMLCanvasElement,
    initialBestScore: number,
    callbacks: FlappyCallbacks
  ) {
    this.canvas = canvas;
    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('Canvas 2D indisponible');
    }
    this.ctx = context;
    this.bestScore = Math.max(0, initialBestScore);
    this.callbacks = callbacks;

    this.configureCanvasSize();
    this.seedAmbientActors();
    this.resetToReady();
    this.startLoop();
  }

  public setBestScore(best: number): void {
    this.bestScore = Math.max(this.bestScore, best);
  }

  public getPhase(): FlappyGamePhase {
    return this.phase;
  }

  public configureCanvasSize(): void {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(WORLD_W * dpr);
    this.canvas.height = Math.round(WORLD_H * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  public swim(): void {
    if (this.destroyed) return;

    if (this.phase === 'ready') {
      this.phase = 'playing';
      this.axoVy = SWIM_IMPULSE;
      this.flapEnergy = 1;
      this.spawnSwimBubbles(5);
      soundEffects.playAxoSwim();
      this.callbacks.onPhaseChange?.('playing');
      this.callbacks.onScoreChange?.(0, BIOMES[0].badge);
      return;
    }

    if (this.phase === 'playing') {
      this.axoVy = SWIM_IMPULSE;
      this.flapEnergy = 1;
      this.spawnSwimBubbles(4);
      soundEffects.playAxoSwim();
      return;
    }

    if (this.phase === 'gameover' && this.gameOverCooldown <= 0) {
      this.resetToReady();
      this.phase = 'playing';
      this.axoVy = SWIM_IMPULSE;
      this.flapEnergy = 1;
      this.spawnSwimBubbles(5);
      soundEffects.playAxoSwim();
      this.callbacks.onPhaseChange?.('playing');
      this.callbacks.onScoreChange?.(0, BIOMES[0].badge);
    }
  }

  public restart(): void {
    if (this.destroyed) return;
    this.resetToReady();
  }

  public destroy(): void {
    this.destroyed = true;
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  private resetToReady(): void {
    this.phase = 'ready';
    this.score = 0;
    this.axoY = WORLD_H * 0.44;
    this.axoVy = 0;
    this.axoTilt = 0;
    this.flapEnergy = 0;
    this.gameOverCooldown = 0;
    this.pillars = [];
    this.swimBubbles = [];
    this.scorePops = [];
    this.currentBiomeIdx = 0;
    this.prevBiomeIdx = 0;
    this.biomeBlend = 1;
    this.biomeBannerText = null;
    this.biomeBannerTimer = 0;

    this.callbacks.onPhaseChange?.('ready');
    this.callbacks.onScoreChange?.(0, BIOMES[0].badge);
  }

  private seedAmbientActors(): void {
    this.ambientBubbles = Array.from({ length: 22 }, (_, i) => ({
      x: (i * 37) % WORLD_W,
      y: PLAY_TOP + ((i * 59) % (PLAY_BOTTOM - PLAY_TOP)),
      vx: ((i % 3) - 1) * 4,
      vy: -(16 + (i % 5) * 6),
      radius: 1.5 + (i % 4) * 1.1,
      alpha: 0.25 + (i % 4) * 0.12,
      wobblePhase: i * 0.9,
      life: 0,
      maxLife: 999,
    }));

    this.bgFish = Array.from({ length: 7 }, (_, i) => ({
      x: (i * 64) % WORLD_W,
      y: 78 + ((i * 53) % 260),
      speed: 14 + (i % 4) * 6,
      size: 6 + (i % 3) * 2.5,
      phase: i * 1.4,
      tintIndex: i % 3,
    }));

    this.bgJellies = Array.from({ length: 5 }, (_, i) => ({
      x: 35 + ((i * 78) % (WORLD_W - 60)),
      y: 90 + ((i * 85) % 240),
      speedY: 10 + (i % 3) * 4,
      size: 11 + (i % 3) * 4,
      phase: i * 1.7,
      hue: i % 2 === 0 ? 'cyan' : 'pink',
    }));
  }

  private spawnSwimBubbles(count: number): void {
    for (let i = 0; i < count; i++) {
      this.swimBubbles.push({
        x: AXO_X - 18 + (Math.random() - 0.5) * 8,
        y: this.axoY + 4 + (Math.random() - 0.5) * 10,
        vx: -28 - Math.random() * 34,
        vy: -18 - Math.random() * 26,
        radius: 2.2 + Math.random() * 2.8,
        alpha: 0.78,
        wobblePhase: Math.random() * Math.PI * 2,
        life: 0,
        maxLife: 0.75 + Math.random() * 0.45,
      });
    }
  }

  private spawnPillar(): void {
    const gapHeight = Math.max(116, 144 - this.score * 1.15);
    const margin = 46 + gapHeight * 0.5;
    const minCenter = PLAY_TOP + margin;
    const maxCenter = PLAY_BOTTOM - margin;
    const gapCenterY = minCenter + Math.random() * Math.max(20, maxCenter - minCenter);

    this.pillars.push({
      x: WORLD_W + PILLAR_WIDTH + 12,
      gapCenterY,
      gapHeight,
      passed: false,
      seed: Math.random() * 100,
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
    this.flapEnergy = Math.max(0, this.flapEnergy - dt * 2.6);

    if (this.biomeBlend < 1) {
      this.biomeBlend = Math.min(1, this.biomeBlend + dt * 0.52);
    }
    if (this.biomeBannerTimer > 0) {
      this.biomeBannerTimer = Math.max(0, this.biomeBannerTimer - dt);
    }
    if (this.gameOverCooldown > 0) {
      this.gameOverCooldown = Math.max(0, this.gameOverCooldown - dt);
    }

    // Bulles ambiantes toujours vivantes
    for (const b of this.ambientBubbles) {
      b.y += b.vy * dt;
      b.x += Math.sin(this.worldTime * 2.2 + b.wobblePhase) * 8 * dt + b.vx * dt;
      if (b.y < SURFACE_H + 4) {
        b.y = PLAY_BOTTOM - 4;
        b.x = Math.random() * WORLD_W;
      }
    }

    // Poissons & méduses d'arrière-plan
    for (const fish of this.bgFish) {
      fish.x -= fish.speed * dt;
      if (fish.x < -28) {
        fish.x = WORLD_W + 28;
        fish.y = 70 + Math.random() * 270;
      }
    }

    for (const jelly of this.bgJellies) {
      jelly.y -= jelly.speedY * dt;
      jelly.x += Math.sin(this.worldTime * 1.4 + jelly.phase) * 9 * dt;
      if (jelly.y < SURFACE_H - 25) {
        jelly.y = PLAY_BOTTOM + 22;
        jelly.x = 30 + Math.random() * (WORLD_W - 60);
      }
    }

    // Bulles de nage
    this.swimBubbles = this.swimBubbles.filter((b) => {
      b.life += dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.vx *= 0.96;
      return b.life < b.maxLife;
    });

    // Pops +1
    this.scorePops = this.scorePops.filter((p) => {
      p.life += dt;
      p.y -= 26 * dt;
      return p.life < p.maxLife;
    });

    if (this.phase === 'ready') {
      this.scrollDistance += 42 * dt;
      this.axoY = WORLD_H * 0.44 + Math.sin(this.worldTime * 3.1) * 9;
      this.axoTilt = Math.cos(this.worldTime * 3.1) * 0.08;
      return;
    }

    if (this.phase === 'gameover') {
      // L'axolotl descend doucement jusqu'au sable après un choc
      if (this.axoY < PLAY_BOTTOM - 14) {
        this.axoVy = Math.min(MAX_FALL_SPEED, this.axoVy + GRAVITY * 0.85 * dt);
        this.axoY = Math.min(PLAY_BOTTOM - 14, this.axoY + this.axoVy * dt);
        this.axoTilt = Math.min(Math.PI * 0.35, this.axoTilt + dt * 2.5);
      }
      return;
    }

    // Phase 'playing'
    const speed = Math.min(168, 118 + this.score * 1.75);
    this.scrollDistance += speed * dt;

    this.axoVy = Math.min(MAX_FALL_SPEED, this.axoVy + GRAVITY * dt);
    this.axoY += this.axoVy * dt;

    const targetTilt = Math.max(-0.52, Math.min(0.65, this.axoVy / 430));
    this.axoTilt = lerp(this.axoTilt, targetTilt, Math.min(1, dt * 11));

    // Plafond aquatique souple (touche la surface) & fond marin
    if (this.axoY - HITBOX_R < SURFACE_H + 2) {
      this.axoY = SURFACE_H + 2 + HITBOX_R;
      this.axoVy = Math.max(0, this.axoVy * 0.2);
    }

    if (this.axoY + HITBOX_R >= PLAY_BOTTOM) {
      this.axoY = PLAY_BOTTOM - HITBOX_R;
      this.triggerGameOver();
      return;
    }

    // Apparition et déplacement des piliers coralliens
    if (
      this.pillars.length === 0 ||
      WORLD_W - this.pillars[this.pillars.length - 1].x >= PILLAR_SPACING - PILLAR_WIDTH
    ) {
      this.spawnPillar();
    }

    for (const pillar of this.pillars) {
      pillar.x -= speed * dt;

      if (!pillar.passed && pillar.x + PILLAR_WIDTH * 0.5 < AXO_X) {
        pillar.passed = true;
        this.handlePointScored();
      }

      if (this.circleIntersectsPillar(AXO_X, this.axoY, HITBOX_R, pillar)) {
        this.triggerGameOver();
        return;
      }
    }

    this.pillars = this.pillars.filter((p) => p.x + PILLAR_WIDTH > -20);
  }

  private handlePointScored(): void {
    this.score += 1;
    this.scorePops.push({
      x: AXO_X + 12,
      y: this.axoY - 22,
      text: '+1',
      life: 0,
      maxLife: 0.85,
    });

    const nextBiomeIdx = Math.floor(this.score / POINTS_PER_BIOME) % BIOMES.length;
    if (nextBiomeIdx !== this.currentBiomeIdx) {
      this.prevBiomeIdx = this.currentBiomeIdx;
      this.currentBiomeIdx = nextBiomeIdx;
      this.biomeBlend = 0;
      this.biomeBannerText = BIOMES[nextBiomeIdx].badge;
      this.biomeBannerTimer = 2.4;
      soundEffects.playAxoBiome();
    } else {
      soundEffects.playAxoScore();
    }

    this.callbacks.onScoreChange?.(this.score, BIOMES[this.currentBiomeIdx].badge);
  }

  private triggerGameOver(): void {
    if (this.phase === 'gameover') return;
    this.phase = 'gameover';
    this.gameOverCooldown = 0.36;
    if (this.score > this.bestScore) {
      this.bestScore = this.score;
    }
    soundEffects.playAxoBonk();
    this.callbacks.onPhaseChange?.('gameover');
    this.callbacks.onGameOver?.(
      this.score,
      this.bestScore,
      BIOMES[this.currentBiomeIdx].badge
    );
  }

  private circleIntersectsPillar(
    cx: number,
    cy: number,
    r: number,
    pillar: Pillar
  ): boolean {
    const gapTop = pillar.gapCenterY - pillar.gapHeight * 0.5;
    const gapBottom = pillar.gapCenterY + pillar.gapHeight * 0.5;

    // Collision avec le pilier supérieur
    if (this.circleIntersectsRect(cx, cy, r, pillar.x, 0, PILLAR_WIDTH, gapTop)) {
      return true;
    }
    // Collision avec le pilier inférieur
    if (
      this.circleIntersectsRect(
        cx,
        cy,
        r,
        pillar.x,
        gapBottom,
        PILLAR_WIDTH,
        PLAY_BOTTOM - gapBottom
      )
    ) {
      return true;
    }
    return false;
  }

  private circleIntersectsRect(
    cx: number,
    cy: number,
    r: number,
    rx: number,
    ry: number,
    rw: number,
    rh: number
  ): boolean {
    const nearestX = Math.max(rx, Math.min(cx, rx + rw));
    const nearestY = Math.max(ry, Math.min(cy, ry + rh));
    const dx = cx - nearestX;
    const dy = cy - nearestY;
    return dx * dx + dy * dy < r * r;
  }

  private getInterpolatedTheme(): {
    waterTop: Rgb;
    waterMid: Rgb;
    waterDeep: Rgb;
    surfaceTint: Rgb;
    ridgeFar: Rgb;
    ridgeNear: Rgb;
    sandTop: Rgb;
    sandBottom: Rgb;
    pillarMain: Rgb;
    pillarHighlight: Rgb;
    pillarShadow: Rgb;
    accent: Rgb;
    sunbeamAlpha: number;
    kelpDensity: number;
    jellyAlpha: number;
    biolumAlpha: number;
    activeId: BiomeTheme['id'];
  } {
    const from = BIOMES[this.prevBiomeIdx];
    const to = BIOMES[this.currentBiomeIdx];
    const t = this.biomeBlend;

    return {
      waterTop: lerpRgb(from.waterTop, to.waterTop, t),
      waterMid: lerpRgb(from.waterMid, to.waterMid, t),
      waterDeep: lerpRgb(from.waterDeep, to.waterDeep, t),
      surfaceTint: lerpRgb(from.surfaceTint, to.surfaceTint, t),
      ridgeFar: lerpRgb(from.ridgeFar, to.ridgeFar, t),
      ridgeNear: lerpRgb(from.ridgeNear, to.ridgeNear, t),
      sandTop: lerpRgb(from.sandTop, to.sandTop, t),
      sandBottom: lerpRgb(from.sandBottom, to.sandBottom, t),
      pillarMain: lerpRgb(from.pillarMain, to.pillarMain, t),
      pillarHighlight: lerpRgb(from.pillarHighlight, to.pillarHighlight, t),
      pillarShadow: lerpRgb(from.pillarShadow, to.pillarShadow, t),
      accent: lerpRgb(from.accent, to.accent, t),
      sunbeamAlpha: lerp(from.sunbeamAlpha, to.sunbeamAlpha, t),
      kelpDensity: lerp(from.kelpDensity, to.kelpDensity, t),
      jellyAlpha: lerp(from.jellyAlpha, to.jellyAlpha, t),
      biolumAlpha: lerp(from.biolumAlpha, to.biolumAlpha, t),
      activeId: to.id,
    };
  }

  private render(): void {
    const ctx = this.ctx;
    const theme = this.getInterpolatedTheme();

    // 1. Profondeur de l'eau (dégradé vertical immersif)
    const waterGrad = ctx.createLinearGradient(0, 0, 0, WORLD_H);
    waterGrad.addColorStop(0, rgbStr(theme.waterTop));
    waterGrad.addColorStop(0.52, rgbStr(theme.waterMid));
    waterGrad.addColorStop(1, rgbStr(theme.waterDeep));
    ctx.fillStyle = waterGrad;
    ctx.fillRect(0, 0, WORLD_W, WORLD_H);

    // 2. Rayons de soleil sous-marins (caustics)
    if (theme.sunbeamAlpha > 0.01) {
      this.drawSunbeams(theme.sunbeamAlpha, theme.surfaceTint);
    }

    // 3. Plancton bioluminescent & méduses en eau profonde
    if (theme.biolumAlpha > 0.03) {
      this.drawBiolumPlankton(theme.biolumAlpha, theme.accent);
    }
    if (theme.jellyAlpha > 0.05) {
      this.drawBackgroundJellies(theme.jellyAlpha);
    }

    // 4. Bancs de petits poissons mignons
    this.drawBackgroundFish();

    // 5. Récifs lointains en parallaxe + forêt de kelp ondoyante
    this.drawParallaxReefs(theme.ridgeFar, theme.ridgeNear);
    this.drawSwayingKelpForest(theme.kelpDensity, theme.ridgeNear, theme.accent);

    // 6. Surface de l'eau ondulée en haut (pas un ciel!)
    this.drawWaterSurface(theme.surfaceTint);

    // 7. Piliers coralliens / kelp / cristaux sous-marins
    for (const pillar of this.pillars) {
      this.drawUnderwaterPillar(pillar, theme);
    }

    // 8. Bulles ambiantes et bulles d'impulsion
    this.drawBubbles(this.ambientBubbles);
    this.drawBubbles(this.swimBubbles);

    // 9. Fond marin sableux avec cailloux & étoiles de mer
    this.drawSeabed(theme.sandTop, theme.sandBottom, theme.accent);

    // 10. L'Axolotl mignon
    this.drawAxolotl();

    // 11. Pops "+1"
    for (const pop of this.scorePops) {
      const alpha = Math.max(0, 1 - pop.life / pop.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = '800 18px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ffffff';
      ctx.strokeStyle = 'rgba(0,0,0,0.45)';
      ctx.lineWidth = 3;
      ctx.strokeText(pop.text, pop.x, pop.y);
      ctx.fillText(pop.text, pop.x, pop.y);
      ctx.restore();
    }

    // 12. HUD en jeu (score + bannière de changement de biome)
    this.drawInCanvasHud();
  }

  private drawSunbeams(alpha: number, tint: Rgb): void {
    const ctx = this.ctx;
    ctx.save();
    for (let i = 0; i < 4; i++) {
      const baseX = ((i * 115 - this.scrollDistance * 0.14) % (WORLD_W + 140) + WORLD_W + 140) % (WORLD_W + 140) - 70;
      const sway = Math.sin(this.worldTime * 0.8 + i * 1.5) * 16;
      const grad = ctx.createLinearGradient(baseX, 0, baseX + 55 + sway, PLAY_BOTTOM);
      grad.addColorStop(0, rgbStr(tint, alpha));
      grad.addColorStop(0.65, rgbStr(tint, alpha * 0.35));
      grad.addColorStop(1, rgbStr(tint, 0));

      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(baseX - 18, SURFACE_H);
      ctx.lineTo(baseX + 26, SURFACE_H);
      ctx.lineTo(baseX + 95 + sway, PLAY_BOTTOM);
      ctx.lineTo(baseX + 18 + sway, PLAY_BOTTOM);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  private drawBiolumPlankton(alpha: number, accent: Rgb): void {
    const ctx = this.ctx;
    ctx.save();
    for (let i = 0; i < 18; i++) {
      const x = ((i * 47 + this.worldTime * (8 + (i % 3) * 4)) % WORLD_W);
      const y = 40 + ((i * 67 + Math.sin(this.worldTime * 1.3 + i) * 14) % (PLAY_BOTTOM - 60));
      const pulse = 0.45 + 0.55 * Math.sin(this.worldTime * 2.6 + i * 1.1);
      ctx.fillStyle = i % 3 === 0 ? `rgba(244, 114, 182, ${alpha * pulse * 0.85})` : rgbStr(accent, alpha * pulse * 0.85);
      ctx.beginPath();
      ctx.arc(x, y, 1.4 + (i % 3) * 0.9, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawBackgroundJellies(alpha: number): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.globalAlpha = alpha * 0.7;
    for (const j of this.bgJellies) {
      const pulse = Math.sin(this.worldTime * 3.1 + j.phase);
      const bellW = j.size * (1 + pulse * 0.14);
      const bellH = j.size * 0.72 * (1 - pulse * 0.1);
      const color = j.hue === 'cyan' ? 'rgba(103, 232, 249, 0.55)' : 'rgba(249, 168, 212, 0.55)';
      const glow = j.hue === 'cyan' ? 'rgba(34, 211, 238, 0.28)' : 'rgba(244, 114, 182, 0.28)';

      // Halo doux
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(j.x, j.y, bellW * 1.3, 0, Math.PI * 2);
      ctx.fill();

      // Cloche de méduse
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(j.x, j.y, bellW, Math.PI, 0, false);
      ctx.quadraticCurveTo(j.x + bellW * 0.4, j.y + bellH * 0.35, j.x, j.y + bellH * 0.2);
      ctx.quadraticCurveTo(j.x - bellW * 0.4, j.y + bellH * 0.35, j.x - bellW, j.y);
      ctx.fill();

      // Tentacules ondulés
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.4;
      for (let t = -1; t <= 1; t++) {
        ctx.beginPath();
        const tx = j.x + t * (bellW * 0.42);
        ctx.moveTo(tx, j.y + 2);
        ctx.quadraticCurveTo(
          tx + Math.sin(this.worldTime * 4 + j.phase + t) * 4,
          j.y + bellH * 0.9,
          tx + Math.cos(this.worldTime * 3 + j.phase + t) * 3,
          j.y + bellH * 1.75
        );
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  private drawBackgroundFish(): void {
    const ctx = this.ctx;
    const palette = [
      'rgba(255, 255, 255, 0.24)',
      'rgba(254, 240, 138, 0.26)',
      'rgba(253, 164, 175, 0.26)',
    ];
    ctx.save();
    for (const f of this.bgFish) {
      const bobY = f.y + Math.sin(this.worldTime * 2.5 + f.phase) * 3.5;
      ctx.fillStyle = palette[f.tintIndex];
      ctx.beginPath();
      ctx.ellipse(f.x, bobY, f.size, f.size * 0.54, 0, 0, Math.PI * 2);
      ctx.fill();

      // Petite queue triangulaire
      ctx.beginPath();
      ctx.moveTo(f.x + f.size * 0.75, bobY);
      ctx.lineTo(f.x + f.size * 1.45, bobY - f.size * 0.42);
      ctx.lineTo(f.x + f.size * 1.45, bobY + f.size * 0.42);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }

  private drawParallaxReefs(ridgeFar: Rgb, ridgeNear: Rgb): void {
    const ctx = this.ctx;

    // Couche lointaine
    ctx.fillStyle = rgbStr(ridgeFar, 0.55);
    ctx.beginPath();
    ctx.moveTo(0, PLAY_BOTTOM);
    const farOffset = this.scrollDistance * 0.18;
    for (let x = 0; x <= WORLD_W + 20; x += 20) {
      const wx = x + farOffset;
      const h = 42 + Math.sin(wx * 0.014) * 22 + Math.cos(wx * 0.031) * 10;
      ctx.lineTo(x, PLAY_BOTTOM - h);
    }
    ctx.lineTo(WORLD_W, PLAY_BOTTOM);
    ctx.closePath();
    ctx.fill();

    // Couche proche
    ctx.fillStyle = rgbStr(ridgeNear, 0.65);
    ctx.beginPath();
    ctx.moveTo(0, PLAY_BOTTOM);
    const nearOffset = this.scrollDistance * 0.34;
    for (let x = 0; x <= WORLD_W + 18; x += 18) {
      const wx = x + nearOffset;
      const h = 24 + Math.sin(wx * 0.02 + 1.2) * 14 + Math.cos(wx * 0.044) * 7;
      ctx.lineTo(x, PLAY_BOTTOM - h);
    }
    ctx.lineTo(WORLD_W, PLAY_BOTTOM);
    ctx.closePath();
    ctx.fill();
  }

  private drawSwayingKelpForest(density: number, darkColor: Rgb, accent: Rgb): void {
    const ctx = this.ctx;
    const strandCount = Math.round(4 + density * 8);
    ctx.save();
    for (let i = 0; i < strandCount; i++) {
      const worldSpan = WORLD_W + 80;
      const speedMul = i % 2 === 0 ? 0.48 : 0.65;
      const x =
        (((i * 63 - this.scrollDistance * speedMul) % worldSpan) + worldSpan) % worldSpan - 40;
      const height = 46 + (i % 4) * 24 + density * 44;
      const sway = Math.sin(this.worldTime * 2.1 + i * 1.3) * 11;

      ctx.strokeStyle = i % 3 === 0 ? rgbStr(accent, 0.25) : rgbStr(darkColor, 0.58);
      ctx.lineWidth = i % 2 === 0 ? 6 : 4.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(x, PLAY_BOTTOM + 2);
      ctx.bezierCurveTo(
        x + sway * 0.45,
        PLAY_BOTTOM - height * 0.35,
        x - sway * 0.55,
        PLAY_BOTTOM - height * 0.72,
        x + sway,
        PLAY_BOTTOM - height
      );
      ctx.stroke();

      // Petites feuilles latérales
      ctx.fillStyle = rgbStr(accent, 0.22);
      for (let seg = 1; seg <= 3; seg++) {
        const ly = PLAY_BOTTOM - height * (seg * 0.24);
        const lx = x + sway * (seg * 0.25);
        const dir = seg % 2 === 0 ? 1 : -1;
        ctx.beginPath();
        ctx.ellipse(lx + dir * 5, ly, 5.5, 2.4, dir * 0.4, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  private drawWaterSurface(surfaceTint: Rgb): void {
    const ctx = this.ctx;
    ctx.save();

    // Bande scintillante juste sous la surface
    const surfGrad = ctx.createLinearGradient(0, 0, 0, SURFACE_H + 10);
    surfGrad.addColorStop(0, rgbStr(surfaceTint, 0.58));
    surfGrad.addColorStop(1, rgbStr(surfaceTint, 0));
    ctx.fillStyle = surfGrad;
    ctx.fillRect(0, 0, WORLD_W, SURFACE_H + 10);

    // Vaguelette blanche/aqua douce en haut
    ctx.strokeStyle = rgbStr(surfaceTint, 0.8);
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    for (let x = 0; x <= WORLD_W; x += 10) {
      const wy =
        SURFACE_H -
        4 +
        Math.sin(x * 0.045 + this.worldTime * 3.6) * 2.5 +
        Math.cos(x * 0.022 - this.worldTime * 2.1) * 1.4;
      if (x === 0) ctx.moveTo(x, wy);
      else ctx.lineTo(x, wy);
    }
    ctx.stroke();
    ctx.restore();
  }

  private drawUnderwaterPillar(
    pillar: Pillar,
    theme: ReturnType<FlappyAxolotlEngine['getInterpolatedTheme']>
  ): void {
    const ctx = this.ctx;
    const gapTop = pillar.gapCenterY - pillar.gapHeight * 0.5;
    const gapBottom = pillar.gapCenterY + pillar.gapHeight * 0.5;

    const drawColumn = (x: number, y: number, w: number, h: number, isTop: boolean) => {
      if (h <= 2) return;
      ctx.save();

      const colGrad = ctx.createLinearGradient(x, 0, x + w, 0);
      colGrad.addColorStop(0, rgbStr(theme.pillarShadow));
      colGrad.addColorStop(0.28, rgbStr(theme.pillarHighlight));
      colGrad.addColorStop(0.68, rgbStr(theme.pillarMain));
      colGrad.addColorStop(1, rgbStr(theme.pillarShadow));

      const capH = 16;
      const capOverhang = 5;
      const bodyY = isTop ? y : y + capH * 0.65;
      const bodyH = Math.max(0, h - capH * 0.65);

      // Corps du pilier corallien
      ctx.fillStyle = colGrad;
      ctx.beginPath();
      ctx.roundRect(x + 2, bodyY, w - 4, bodyH, 8);
      ctx.fill();

      // Pores / textures corail ou cristaux
      ctx.fillStyle = rgbStr(theme.accent, theme.activeId === 'abyss' ? 0.65 : 0.25);
      for (let py = 18; py < bodyH - 18; py += 28) {
        const dotX = x + 12 + ((Math.sin(pillar.seed + py) + 1) * 0.5) * (w - 28);
        ctx.beginPath();
        ctx.arc(dotX, bodyY + py, theme.activeId === 'abyss' ? 3.2 : 4, 0, Math.PI * 2);
        ctx.fill();
      }

      // Chapeau corallien / récif arrondi au niveau du passage
      const capY = isTop ? y + h - capH : y;
      ctx.fillStyle = colGrad;
      ctx.strokeStyle = 'rgba(255,255,255,0.22)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.roundRect(x - capOverhang, capY, w + capOverhang * 2, capH, 9);
      ctx.fill();
      ctx.stroke();

      // Petite anémone / perle mignonne qui ondule sur le bord du passage
      const tipY = isTop ? capY + capH : capY;
      const dir = isTop ? 1 : -1;
      for (let i = 0; i < 4; i++) {
        const tx = x + 6 + i * 13;
        const sway = Math.sin(this.worldTime * 3.4 + pillar.seed + i) * 2.5;
        ctx.strokeStyle = rgbStr(theme.accent, 0.85);
        ctx.lineWidth = 2.6;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(tx, tipY);
        ctx.quadraticCurveTo(tx + sway, tipY + dir * 5, tx + sway * 1.2, tipY + dir * 8);
        ctx.stroke();

        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(tx + sway * 1.2, tipY + dir * 8, 1.7, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
    };

    drawColumn(pillar.x, 0, PILLAR_WIDTH, gapTop, true);
    drawColumn(pillar.x, gapBottom, PILLAR_WIDTH, PLAY_BOTTOM - gapBottom, false);
  }

  private drawBubbles(bubbles: BubbleParticle[]): void {
    const ctx = this.ctx;
    ctx.save();
    for (const b of bubbles) {
      const fade =
        b.maxLife < 100 ? Math.max(0, 1 - b.life / b.maxLife) * b.alpha : b.alpha;
      ctx.globalAlpha = fade;
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
      ctx.fillStyle = 'rgba(224, 247, 255, 0.22)';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      // Petit reflet blanc
      ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
      ctx.beginPath();
      ctx.arc(b.x - b.radius * 0.32, b.y - b.radius * 0.32, b.radius * 0.26, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawSeabed(sandTop: Rgb, sandBottom: Rgb, accent: Rgb): void {
    const ctx = this.ctx;
    const sandGrad = ctx.createLinearGradient(0, PLAY_BOTTOM, 0, WORLD_H);
    sandGrad.addColorStop(0, rgbStr(sandTop));
    sandGrad.addColorStop(1, rgbStr(sandBottom));

    ctx.fillStyle = sandGrad;
    ctx.beginPath();
    ctx.moveTo(0, PLAY_BOTTOM + 4);
    for (let x = 0; x <= WORLD_W; x += 16) {
      const wx = x + this.scrollDistance * 0.95;
      const dune = Math.sin(wx * 0.038) * 3.5;
      ctx.lineTo(x, PLAY_BOTTOM + dune);
    }
    ctx.lineTo(WORLD_W, WORLD_H);
    ctx.lineTo(0, WORLD_H);
    ctx.closePath();
    ctx.fill();

    // Ligne de crête sable claire
    ctx.strokeStyle = 'rgba(255,255,255,0.28)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    for (let x = 0; x <= WORLD_W; x += 16) {
      const wx = x + this.scrollDistance * 0.95;
      const dune = Math.sin(wx * 0.038) * 3.5;
      if (x === 0) ctx.moveTo(x, PLAY_BOTTOM + dune);
      else ctx.lineTo(x, PLAY_BOTTOM + dune);
    }
    ctx.stroke();

    // Petits galets, coquillages & étoiles de mer défilants
    ctx.save();
    for (let i = 0; i < 9; i++) {
      const span = WORLD_W + 80;
      const px =
        (((i * 52 - this.scrollDistance * 0.95) % span) + span) % span - 30;
      const py = PLAY_BOTTOM + 12 + (i % 3) * 8;
      if (i % 4 === 0) {
        // Petite étoile de mer mignonne
        ctx.fillStyle = rgbStr(accent, 0.85);
        this.drawTinyStar(px, py, 5, 5, 2.3);
      } else {
        ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.25)' : 'rgba(0,0,0,0.16)';
        ctx.beginPath();
        ctx.ellipse(px, py, 4 + (i % 3), 2.3, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  private drawTinyStar(
    cx: number,
    cy: number,
    spikes: number,
    outerR: number,
    innerR: number
  ): void {
    const ctx = this.ctx;
    let rot = (Math.PI / 2) * 3;
    const step = Math.PI / spikes;
    ctx.beginPath();
    ctx.moveTo(cx, cy - outerR);
    for (let i = 0; i < spikes; i++) {
      ctx.lineTo(cx + Math.cos(rot) * outerR, cy + Math.sin(rot) * outerR);
      rot += step;
      ctx.lineTo(cx + Math.cos(rot) * innerR, cy + Math.sin(rot) * innerR);
      rot += step;
    }
    ctx.closePath();
    ctx.fill();
  }

  private drawAxolotl(): void {
    const ctx = this.ctx;
    const p = BAFFOU_PALETTE;
    const waveSpeed = 6.5 + this.flapEnergy * 9;
    const gillFlutter = Math.sin(this.worldTime * waveSpeed) * 0.12;
    const tailWag = Math.sin(this.worldTime * (waveSpeed * 1.15)) * (4 + this.flapEnergy * 4);
    const paddleAngle = Math.sin(this.worldTime * waveSpeed) * 0.32 + this.flapEnergy * 0.32;

    ctx.save();
    ctx.translate(AXO_X, this.axoY);
    ctx.rotate(this.axoTilt);

    // 1. Queue ondulante + crête dorsale translucide noir & blanc
    ctx.fillStyle = p.fin;
    ctx.strokeStyle = p.finEdge;
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(-10, -4);
    ctx.quadraticCurveTo(-24, -12 + tailWag * 0.4, -36, tailWag);
    ctx.quadraticCurveTo(-24, 11 + tailWag * 0.4, -10, 5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Noyau de la queue en dégradé gris-blanc
    ctx.fillStyle = p.bodyMid;
    ctx.beginPath();
    ctx.moveTo(-8, -3);
    ctx.quadraticCurveTo(-20, -4 + tailWag * 0.35, -30, tailWag * 0.85);
    ctx.quadraticCurveTo(-20, 4 + tailWag * 0.35, -8, 4);
    ctx.closePath();
    ctx.fill();

    // 2. Branchies arrière (3 plumets texturés N&B)
    this.drawGillCluster(-2, -9, -1, gillFlutter, 0.88);

    // 3. Corps en niveaux de gris nacrés
    const bodyGrad = ctx.createLinearGradient(0, -14, 0, 14);
    bodyGrad.addColorStop(0, p.bodyTop);
    bodyGrad.addColorStop(0.65, p.bodyMid);
    bodyGrad.addColorStop(1, p.bodyBottom);

    ctx.fillStyle = bodyGrad;
    ctx.strokeStyle = p.outline;
    ctx.lineWidth = 1.45;
    ctx.beginPath();
    ctx.ellipse(-4, 2, 14.5, 10.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Ventre clair
    ctx.fillStyle = p.belly;
    ctx.beginPath();
    ctx.ellipse(-3, 6.2, 10, 4.8, 0, 0, Math.PI * 2);
    ctx.fill();

    // 4. Petites pattes qui rament
    this.drawCutePaw(-11, 9, -paddleAngle * 0.8);
    this.drawCutePaw(1, 9.5, paddleAngle);

    // 5. Tête ronde façon Baffou (blanc nacré vers gris doux)
    const headGrad = ctx.createLinearGradient(0, -15, 0, 12);
    headGrad.addColorStop(0, p.bodyTop);
    headGrad.addColorStop(0.68, p.bodyMid);
    headGrad.addColorStop(1, p.bodyBottom);
    ctx.fillStyle = headGrad;
    ctx.strokeStyle = p.outline;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.ellipse(9, -1.5, 13.5, 11.2, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // 6. Branchies avant (3 plumets bien visibles)
    this.drawGillCluster(2, -5, -1, -gillFlutter * 1.1, 1);

    // 7. Expression neutre permanente fidèle à la photo Baffou (pas de blush ni grimaces)
    this.drawNeutralEye(11.6, -2.8, 2.05);
    this.drawNeutralEye(18.7, -3.1, 1.85);

    // Bouche droite / neutre discrète
    ctx.strokeStyle = p.mouth;
    ctx.lineWidth = 1.25;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(13.2, 2.3);
    ctx.quadraticCurveTo(16.0, 2.55, 18.6, 2.15);
    ctx.stroke();

    ctx.restore();
  }

  private drawNeutralEye(x: number, y: number, r: number): void {
    const ctx = this.ctx;
    ctx.fillStyle = BAFFOU_PALETTE.eye;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();

    // Tout petit reflet discret pour garder un regard vivant mais neutre
    ctx.fillStyle = 'rgba(255, 255, 255, 0.72)';
    ctx.beginPath();
    ctx.arc(x - r * 0.3, y - r * 0.3, r * 0.25, 0, Math.PI * 2);
    ctx.fill();
  }

  private drawCutePaw(x: number, y: number, angle: number): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.fillStyle = BAFFOU_PALETTE.bodyMid;
    ctx.strokeStyle = BAFFOU_PALETTE.outline;
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.ellipse(0, 2.5, 2.5, 4.2, 0.25, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  private drawGillCluster(
    ox: number,
    oy: number,
    dirX: number,
    flutter: number,
    scale: number
  ): void {
    const ctx = this.ctx;
    const angles = [-2.55, -2.1, -1.65];
    const lengths = [12, 13.5, 11.5];

    ctx.save();
    ctx.translate(ox, oy);
    ctx.scale(scale, scale);

    for (let i = 0; i < angles.length; i++) {
      const a = angles[i] + flutter * (i % 2 === 0 ? 1 : -1);
      const len = lengths[i];
      const ex = Math.cos(a) * len * -dirX;
      const ey = Math.sin(a) * len;

      ctx.strokeStyle = BAFFOU_PALETTE.gillStem;
      ctx.lineWidth = 2.4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0, 0);
      ctx.quadraticCurveTo(ex * 0.5, ey * 0.7, ex, ey);
      ctx.stroke();

      // Brins plumeux en niveaux de gris / noir comme sur la photo
      ctx.lineWidth = 1.3;
      for (const f of [0.38, 0.62, 0.85, 0.96]) {
        const bx = ex * f;
        const by = ey * f;
        ctx.strokeStyle = BAFFOU_PALETTE.gillFilamentDark;
        ctx.beginPath();
        ctx.moveTo(bx, by);
        ctx.lineTo(bx - 2.7, by - 2.1);
        ctx.stroke();

        ctx.strokeStyle = BAFFOU_PALETTE.gillFilamentLight;
        ctx.beginPath();
        ctx.moveTo(bx, by);
        ctx.lineTo(bx + 2.5, by - 2.3);
        ctx.stroke();
      }
    }
    ctx.restore();
  }

  private drawInCanvasHud(): void {
    const ctx = this.ctx;

    // Score principal centré en haut pendant la partie
    if (this.phase === 'playing') {
      ctx.save();
      ctx.font = '800 34px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 5;
      ctx.strokeStyle = 'rgba(0, 0, 0, 0.42)';
      ctx.strokeText(String(this.score), WORLD_W / 2, 62);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(String(this.score), WORLD_W / 2, 62);
      ctx.restore();
    }

    // Message d'invitation en état 'ready'
    if (this.phase === 'ready') {
      ctx.save();
      ctx.fillStyle = 'rgba(9, 9, 11, 0.62)';
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
      ctx.lineWidth = 1.2;
      const boxW = 248;
      const boxH = 54;
      const bx = (WORLD_W - boxW) / 2;
      const by = WORLD_H * 0.64;
      ctx.beginPath();
      ctx.roundRect(bx, by, boxW, boxH, 16);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#ffffff';
      ctx.textAlign = 'center';
      ctx.font = '700 13px system-ui, -apple-system, sans-serif';
      ctx.fillText('Prêt à nager ?', WORLD_W / 2, by + 22);
      ctx.fillStyle = '#e4e4e7';
      ctx.font = '500 11.5px system-ui, -apple-system, sans-serif';
      ctx.fillText('Clique ou appuie sur Espace', WORLD_W / 2, by + 40);
      ctx.restore();
    }

    // Bannière d'entrée dans un nouveau décor sous-marin
    if (this.biomeBannerText && this.biomeBannerTimer > 0) {
      const alpha = Math.min(1, this.biomeBannerTimer * 1.4);
      ctx.save();
      ctx.globalAlpha = alpha;
      const bw = 216;
      const bh = 28;
      const bx = (WORLD_W - bw) / 2;
      const by = 78;
      ctx.fillStyle = 'rgba(9, 9, 11, 0.72)';
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.28)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(bx, by, bw, bh, 999);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = '#fafafa';
      ctx.font = '700 12px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(this.biomeBannerText, WORLD_W / 2, by + 18);
      ctx.restore();
    }
  }
}
