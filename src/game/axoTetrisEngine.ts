import { soundEffects } from '../utils/soundEffects';

export const TETRIS_W = 360;
export const TETRIS_H = 424;

const COLS = 10;
const ROWS = 18;
const CELL = 22;
const BOARD_X = 14;
const BOARD_Y = 14;
const BOARD_W = COLS * CELL; // 220
const BOARD_H = ROWS * CELL; // 396
const SIDE_X = BOARD_X + BOARD_W + 12; // 246
const SIDE_W = TETRIS_W - SIDE_X - 12; // 102

export type TetrisPhase = 'ready' | 'playing' | 'gameover';

export interface TetrisStats {
  phase: TetrisPhase;
  score: number;
  bestScore: number;
  lines: number;
  level: number;
}

type PieceType = 'I' | 'O' | 'T' | 'S' | 'Z' | 'J' | 'L';

interface PieceTheme {
  fill: string;
  highlight: string;
  border: string;
}

const PIECE_THEMES: Record<PieceType, PieceTheme> = {
  I: { fill: '#22d3ee', highlight: '#a5f3fc', border: '#0e7490' }, // Eau lagon
  O: { fill: '#facc15', highlight: '#fef08a', border: '#a16207' }, // Étoile de mer dorée
  T: { fill: '#c084fc', highlight: '#e9d5ff', border: '#6b21a8' }, // Corail améthyste
  S: { fill: '#34d399', highlight: '#a7f3d0', border: '#047857' }, // Algue émeraude
  Z: { fill: '#fb7185', highlight: '#fecdd3', border: '#be123c' }, // Anémone corail
  J: { fill: '#60a5fa', highlight: '#bfdbfe', border: '#1d4ed8' }, // Saphir marin
  L: { fill: '#fb923c', highlight: '#fed7aa', border: '#c2410c' }, // Coquillage ambre
};

const BASE_MATRICES: Record<PieceType, number[][]> = {
  I: [
    [0, 0, 0, 0],
    [1, 1, 1, 1],
    [0, 0, 0, 0],
    [0, 0, 0, 0],
  ],
  O: [
    [1, 1],
    [1, 1],
  ],
  T: [
    [0, 1, 0],
    [1, 1, 1],
    [0, 0, 0],
  ],
  S: [
    [0, 1, 1],
    [1, 1, 0],
    [0, 0, 0],
  ],
  Z: [
    [1, 1, 0],
    [0, 1, 1],
    [0, 0, 0],
  ],
  J: [
    [1, 0, 0],
    [1, 1, 1],
    [0, 0, 0],
  ],
  L: [
    [0, 0, 1],
    [1, 1, 1],
    [0, 0, 0],
  ],
};

interface ActivePiece {
  type: PieceType;
  matrix: number[][];
  x: number;
  y: number;
}

interface OceanBubble {
  x: number;
  y: number;
  r: number;
  vy: number;
  phase: number;
}

interface LineFlash {
  rows: number[];
  life: number;
  maxLife: number;
}

interface FloatingText {
  x: number;
  y: number;
  text: string;
  life: number;
  maxLife: number;
}

export interface TetrisCallbacks {
  onStatsChange?: (stats: TetrisStats) => void;
  onGameOver?: (stats: TetrisStats) => void;
}

function cloneMatrix(m: number[][]): number[][] {
  return m.map((row) => [...row]);
}

function rotateMatrixCW(m: number[][]): number[][] {
  const n = m.length;
  const out = Array.from({ length: n }, () => Array<number>(n).fill(0));
  for (let r = 0; r < n; r++) {
    for (let c = 0; c < n; c++) {
      out[c][n - 1 - r] = m[r][c];
    }
  }
  return out;
}

export class AxoTetrisEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private callbacks: TetrisCallbacks;

  private phase: TetrisPhase = 'ready';
  private score = 0;
  private bestScore = 0;
  private lines = 0;
  private level = 1;

  private board: Array<Array<PieceType | null>> = [];
  private bag: PieceType[] = [];
  private current: ActivePiece | null = null;
  private nextType: PieceType = 'T';

  private dropAccumulator = 0;
  private worldTime = 0;
  private bubbles: OceanBubble[] = [];
  private lineFlashes: LineFlash[] = [];
  private popups: FloatingText[] = [];

  private rafId: number | null = null;
  private lastFrameTs = 0;
  private destroyed = false;

  constructor(canvas: HTMLCanvasElement, initialBestScore: number, callbacks: TetrisCallbacks) {
    this.canvas = canvas;
    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('Canvas 2D indisponible');
    }
    this.ctx = context;
    this.bestScore = Math.max(0, initialBestScore);
    this.callbacks = callbacks;

    this.configureCanvasSize();
    this.resetBoard();
    this.seedBubbles();
    this.emitStats();
    this.startLoop();
  }

  public configureCanvasSize(): void {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(TETRIS_W * dpr);
    this.canvas.height = Math.round(TETRIS_H * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  public setBestScore(best: number): void {
    this.bestScore = Math.max(this.bestScore, best);
    this.emitStats();
  }

  public getPhase(): TetrisPhase {
    return this.phase;
  }

  public start(): void {
    if (this.destroyed) return;
    this.resetBoard();
    this.phase = 'playing';
    this.score = 0;
    this.lines = 0;
    this.level = 1;
    this.dropAccumulator = 0;
    this.lineFlashes = [];
    this.popups = [];
    this.bag = [];
    this.nextType = this.drawFromBag();
    this.spawnNextPiece();
    this.emitStats();
  }

  public moveLeft(): void {
    if (this.phase !== 'playing' || !this.current) return;
    if (!this.collides(this.current.matrix, this.current.x - 1, this.current.y)) {
      this.current.x -= 1;
    }
  }

  public moveRight(): void {
    if (this.phase !== 'playing' || !this.current) return;
    if (!this.collides(this.current.matrix, this.current.x + 1, this.current.y)) {
      this.current.x += 1;
    }
  }

  public rotate(): void {
    if (this.phase !== 'playing' || !this.current) return;
    const rotated = rotateMatrixCW(this.current.matrix);
    // Wall-kicks doux pour un ressenti fluide
    for (const kickX of [0, -1, 1, -2, 2]) {
      if (!this.collides(rotated, this.current.x + kickX, this.current.y)) {
        this.current.matrix = rotated;
        this.current.x += kickX;
        soundEffects.playTetrisRotate();
        return;
      }
    }
  }

  public softDrop(): void {
    if (this.phase !== 'playing' || !this.current) return;
    if (!this.collides(this.current.matrix, this.current.x, this.current.y + 1)) {
      this.current.y += 1;
      this.dropAccumulator = 0;
    } else {
      this.lockCurrentPiece();
    }
  }

  public hardDrop(): void {
    if (this.phase !== 'playing' || !this.current) return;
    let dropped = 0;
    while (!this.collides(this.current.matrix, this.current.x, this.current.y + 1)) {
      this.current.y += 1;
      dropped += 1;
    }
    this.score += dropped * 2;
    if (this.score > this.bestScore) {
      this.bestScore = this.score;
    }
    soundEffects.playTetrisDrop();
    this.lockCurrentPiece();
  }

  public destroy(): void {
    this.destroyed = true;
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  private resetBoard(): void {
    this.board = Array.from({ length: ROWS }, () => Array<PieceType | null>(COLS).fill(null));
    this.current = null;
  }

  private seedBubbles(): void {
    this.bubbles = Array.from({ length: 18 }, (_, i) => ({
      x: BOARD_X + ((i * 29) % BOARD_W),
      y: BOARD_Y + ((i * 47) % BOARD_H),
      r: 1.5 + (i % 3) * 1.1,
      vy: 14 + (i % 4) * 5,
      phase: i * 1.1,
    }));
  }

  private drawFromBag(): PieceType {
    if (this.bag.length === 0) {
      const types: PieceType[] = ['I', 'O', 'T', 'S', 'Z', 'J', 'L'];
      for (let i = types.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [types[i], types[j]] = [types[j], types[i]];
      }
      this.bag = types;
    }
    return this.bag.pop()!;
  }

  private spawnNextPiece(): void {
    const type = this.nextType;
    this.nextType = this.drawFromBag();
    const matrix = cloneMatrix(BASE_MATRICES[type]);
    const x = Math.floor((COLS - matrix[0].length) / 2);
    const y = 0;

    if (this.collides(matrix, x, y)) {
      this.current = null;
      this.phase = 'gameover';
      if (this.score > this.bestScore) {
        this.bestScore = this.score;
      }
      soundEffects.playAxoBonk();
      const stats = this.getStats();
      this.callbacks.onStatsChange?.(stats);
      this.callbacks.onGameOver?.(stats);
      return;
    }

    this.current = { type, matrix, x, y };
  }

  private collides(matrix: number[][], offsetX: number, offsetY: number): boolean {
    for (let r = 0; r < matrix.length; r++) {
      for (let c = 0; c < matrix[r].length; c++) {
        if (!matrix[r][c]) continue;
        const bx = offsetX + c;
        const by = offsetY + r;
        if (bx < 0 || bx >= COLS || by >= ROWS) {
          return true;
        }
        if (by >= 0 && this.board[by][bx] !== null) {
          return true;
        }
      }
    }
    return false;
  }

  private lockCurrentPiece(): void {
    if (!this.current) return;
    const { matrix, x, y, type } = this.current;

    for (let r = 0; r < matrix.length; r++) {
      for (let c = 0; c < matrix[r].length; c++) {
        if (!matrix[r][c]) continue;
        const bx = x + c;
        const by = y + r;
        if (by >= 0 && by < ROWS && bx >= 0 && bx < COLS) {
          this.board[by][bx] = type;
        }
      }
    }

    this.clearCompletedLines();
    this.spawnNextPiece();
    this.emitStats();
  }

  private clearCompletedLines(): void {
    const fullRows: number[] = [];
    for (let r = 0; r < ROWS; r++) {
      if (this.board[r].every((cell) => cell !== null)) {
        fullRows.push(r);
      }
    }

    if (fullRows.length === 0) return;

    this.lineFlashes.push({
      rows: fullRows,
      life: 0,
      maxLife: 0.3,
    });

    const kept = this.board.filter((_, idx) => !fullRows.includes(idx));
    while (kept.length < ROWS) {
      kept.unshift(Array<PieceType | null>(COLS).fill(null));
    }
    this.board = kept;

    const pointsTable = [0, 100, 300, 500, 800];
    const gained = (pointsTable[fullRows.length] ?? 800) * this.level;
    this.score += gained;
    this.lines += fullRows.length;
    this.level = 1 + Math.floor(this.lines / 8);
    if (this.score > this.bestScore) {
      this.bestScore = this.score;
    }

    const avgRow = fullRows.reduce((a, b) => a + b, 0) / fullRows.length;
    this.popups.push({
      x: BOARD_X + BOARD_W / 2,
      y: BOARD_Y + avgRow * CELL,
      text: fullRows.length >= 4 ? `TETRIS +${gained}!` : `+${gained}`,
      life: 0,
      maxLife: 0.9,
    });

    soundEffects.playTetrisLineClear(fullRows.length);
  }

  private getStats(): TetrisStats {
    return {
      phase: this.phase,
      score: this.score,
      bestScore: this.bestScore,
      lines: this.lines,
      level: this.level,
    };
  }

  private emitStats(): void {
    this.callbacks.onStatsChange?.(this.getStats());
  }

  private startLoop(): void {
    this.lastFrameTs = performance.now();
    const tick = (now: number) => {
      if (this.destroyed) return;
      const dt = Math.min((now - this.lastFrameTs) / 1000, 0.05);
      this.lastFrameTs = now;

      this.update(dt);
      this.render();
      this.rafId = window.requestAnimationFrame(tick);
    };
    this.rafId = window.requestAnimationFrame(tick);
  }

  private update(dt: number): void {
    this.worldTime += dt;

    for (const b of this.bubbles) {
      b.y -= b.vy * dt;
      b.x += Math.sin(this.worldTime * 2 + b.phase) * 5 * dt;
      if (b.y < BOARD_Y + 4) {
        b.y = BOARD_Y + BOARD_H - 4;
        b.x = BOARD_X + 8 + Math.random() * (BOARD_W - 16);
      }
    }

    this.lineFlashes = this.lineFlashes.filter((f) => {
      f.life += dt;
      return f.life < f.maxLife;
    });

    this.popups = this.popups.filter((p) => {
      p.life += dt;
      p.y -= 28 * dt;
      return p.life < p.maxLife;
    });

    if (this.phase !== 'playing' || !this.current) return;

    const dropInterval = Math.max(0.11, 0.72 - (this.level - 1) * 0.065);
    this.dropAccumulator += dt;
    while (this.dropAccumulator >= dropInterval) {
      this.dropAccumulator -= dropInterval;
      if (!this.collides(this.current.matrix, this.current.x, this.current.y + 1)) {
        this.current.y += 1;
      } else {
        this.lockCurrentPiece();
        break;
      }
    }
  }

  private getOceanPalette(): [string, string, string] {
    if (this.level >= 7) return ['#0f172a', '#090f24', '#020617']; // Abysses
    if (this.level >= 5) return ['#312e81', '#1e1b4b', '#0f172a']; // Crépuscule
    if (this.level >= 3) return ['#0f766e', '#115e59', '#042f2e']; // Kelp
    return ['#0284c7', '#0369a1', '#0c4a6e']; // Lagon
  }

  private render(): void {
    const ctx = this.ctx;

    // Fond général du canvas
    ctx.fillStyle = '#07090f';
    ctx.fillRect(0, 0, TETRIS_W, TETRIS_H);

    // 1. Puits sous-marin de la grille
    const [topC, midC, botC] = this.getOceanPalette();
    const oceanGrad = ctx.createLinearGradient(0, BOARD_Y, 0, BOARD_Y + BOARD_H);
    oceanGrad.addColorStop(0, topC);
    oceanGrad.addColorStop(0.55, midC);
    oceanGrad.addColorStop(1, botC);

    ctx.save();
    ctx.beginPath();
    ctx.roundRect(BOARD_X, BOARD_Y, BOARD_W, BOARD_H, 12);
    ctx.clip();

    ctx.fillStyle = oceanGrad;
    ctx.fillRect(BOARD_X, BOARD_Y, BOARD_W, BOARD_H);

    // Rayons aquatiques discrets
    ctx.fillStyle = 'rgba(255, 255, 255, 0.05)';
    for (let i = 0; i < 3; i++) {
      const rx = BOARD_X + 20 + i * 74 + Math.sin(this.worldTime * 0.7 + i) * 8;
      ctx.beginPath();
      ctx.moveTo(rx, BOARD_Y);
      ctx.lineTo(rx + 26, BOARD_Y);
      ctx.lineTo(rx + 66, BOARD_Y + BOARD_H);
      ctx.lineTo(rx + 18, BOARD_Y + BOARD_H);
      ctx.closePath();
      ctx.fill();
    }

    // Bulles montantes dans le puits
    for (const b of this.bubbles) {
      ctx.fillStyle = 'rgba(224, 247, 255, 0.2)';
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
      ctx.lineWidth = 0.8;
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }

    // Quadrillage léger
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.06)';
    ctx.lineWidth = 1;
    for (let c = 1; c < COLS; c++) {
      const lx = BOARD_X + c * CELL;
      ctx.beginPath();
      ctx.moveTo(lx, BOARD_Y);
      ctx.lineTo(lx, BOARD_Y + BOARD_H);
      ctx.stroke();
    }
    for (let r = 1; r < ROWS; r++) {
      const ly = BOARD_Y + r * CELL;
      ctx.beginPath();
      ctx.moveTo(BOARD_X, ly);
      ctx.lineTo(BOARD_X + BOARD_W, ly);
      ctx.stroke();
    }

    // Blocs déjà posés
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        const cellType = this.board[r][c];
        if (cellType) {
          this.drawCrystalBlock(BOARD_X + c * CELL, BOARD_Y + r * CELL, CELL, cellType);
        }
      }
    }

    // Pièce fantôme (projection d'atterrissage) + pièce active
    if (this.current) {
      let ghostY = this.current.y;
      while (!this.collides(this.current.matrix, this.current.x, ghostY + 1)) {
        ghostY += 1;
      }

      const { matrix, x, type } = this.current;
      const theme = PIECE_THEMES[type];

      if (ghostY !== this.current.y) {
        ctx.save();
        ctx.strokeStyle = theme.highlight;
        ctx.globalAlpha = 0.42;
        ctx.lineWidth = 1.4;
        for (let r = 0; r < matrix.length; r++) {
          for (let c = 0; c < matrix[r].length; c++) {
            if (!matrix[r][c]) continue;
            ctx.beginPath();
            ctx.roundRect(
              BOARD_X + (x + c) * CELL + 2,
              BOARD_Y + (ghostY + r) * CELL + 2,
              CELL - 4,
              CELL - 4,
              4
            );
            ctx.stroke();
          }
        }
        ctx.restore();
      }

      for (let r = 0; r < matrix.length; r++) {
        for (let c = 0; c < matrix[r].length; c++) {
          if (!matrix[r][c]) continue;
          this.drawCrystalBlock(
            BOARD_X + (x + c) * CELL,
            BOARD_Y + (this.current.y + r) * CELL,
            CELL,
            type
          );
        }
      }
    }

    // Flash nacré sur lignes complétées
    for (const f of this.lineFlashes) {
      const alpha = Math.max(0, 1 - f.life / f.maxLife) * 0.75;
      ctx.fillStyle = `rgba(255, 255, 255, ${alpha})`;
      for (const row of f.rows) {
        ctx.fillRect(BOARD_X, BOARD_Y + row * CELL, BOARD_W, CELL);
      }
    }

    ctx.restore();

    // Bordure nette autour du puits
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(BOARD_X, BOARD_Y, BOARD_W, BOARD_H, 12);
    ctx.stroke();

    // Popups de score (+100 / TETRIS)
    for (const pop of this.popups) {
      const alpha = Math.max(0, 1 - pop.life / pop.maxLife);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = '800 15px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.strokeStyle = 'rgba(0,0,0,0.65)';
      ctx.lineWidth = 3.5;
      ctx.strokeText(pop.text, pop.x, pop.y);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(pop.text, pop.x, pop.y);
      ctx.restore();
    }

    // 2. Panneau latéral droit (Suivant + Stats + Hublot Axolotl Baffou)
    this.drawSidePanel();

    if (this.phase === 'ready') {
      this.drawReadyOverlay();
    }
  }

  private drawCrystalBlock(px: number, py: number, size: number, type: PieceType): void {
    const ctx = this.ctx;
    const t = PIECE_THEMES[type];
    const pad = 1.3;
    const bx = px + pad;
    const by = py + pad;
    const bs = size - pad * 2;

    ctx.save();
    ctx.fillStyle = t.fill;
    ctx.strokeStyle = t.border;
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.roundRect(bx, by, bs, bs, 4.5);
    ctx.fill();
    ctx.stroke();

    // Reflet nacré en haut du cristal marin
    ctx.fillStyle = t.highlight;
    ctx.globalAlpha = 0.65;
    ctx.beginPath();
    ctx.roundRect(bx + 2.5, by + 2, bs - 5, Math.max(3, bs * 0.26), 2);
    ctx.fill();
    ctx.restore();
  }

  private drawSidePanel(): void {
    const ctx = this.ctx;

    // Boîte "Suivant"
    this.drawSideBox(SIDE_X, BOARD_Y, SIDE_W, 88, 'SUIVANT');
    const previewMat = BASE_MATRICES[this.nextType];
    const pSize = 15;
    const matW = previewMat[0].length * pSize;
    const matH = previewMat.length * pSize;
    const startX = SIDE_X + (SIDE_W - matW) / 2;
    const startY = BOARD_Y + 26 + (56 - matH) / 2;
    for (let r = 0; r < previewMat.length; r++) {
      for (let c = 0; c < previewMat[r].length; c++) {
        if (previewMat[r][c]) {
          this.drawCrystalBlock(startX + c * pSize, startY + r * pSize, pSize, this.nextType);
        }
      }
    }

    // Boîte Score / Lignes / Niveau
    this.drawSideBox(SIDE_X, BOARD_Y + 98, SIDE_W, 58, 'SCORE');
    ctx.fillStyle = '#fafafa';
    ctx.font = '800 17px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(String(this.score), SIDE_X + SIDE_W / 2, BOARD_Y + 141);

    this.drawSideBox(SIDE_X, BOARD_Y + 166, SIDE_W, 56, 'LIGNES');
    ctx.fillStyle = '#67e8f9';
    ctx.font = '800 16px system-ui, -apple-system, sans-serif';
    ctx.fillText(String(this.lines), SIDE_X + SIDE_W / 2, BOARD_Y + 207);

    this.drawSideBox(SIDE_X, BOARD_Y + 232, SIDE_W, 56, 'NIVEAU');
    ctx.fillStyle = '#e4e4e7';
    ctx.font = '800 16px system-ui, -apple-system, sans-serif';
    ctx.fillText(String(this.level), SIDE_X + SIDE_W / 2, BOARD_Y + 273);

    // Hublot aquatique avec le petit Axolotl Baffou N&B neutre qui veille sur le puits!
    const portholeY = BOARD_Y + 298;
    const portholeH = BOARD_H - 298;
    this.drawSideBox(SIDE_X, portholeY, SIDE_W, portholeH, 'BAFFOU');

    const cx = SIDE_X + SIDE_W / 2;
    const cy = portholeY + portholeH * 0.62 + Math.sin(this.worldTime * 2.4) * 3.5;

    ctx.save();
    // Fond d'eau dans le hublot
    const hubGrad = ctx.createRadialGradient(cx, cy, 4, cx, cy, 34);
    hubGrad.addColorStop(0, 'rgba(56, 189, 248, 0.25)');
    hubGrad.addColorStop(1, 'rgba(9, 9, 11, 0)');
    ctx.fillStyle = hubGrad;
    ctx.beginPath();
    ctx.arc(cx, cy, 34, 0, Math.PI * 2);
    ctx.fill();

    // Tête d'axolotl Baffou N&B neutre dans le hublot
    for (const dir of [-1, 1]) {
      for (let i = -1; i <= 1; i++) {
        const a = (dir === -1 ? Math.PI : 0) + i * 0.36;
        ctx.strokeStyle = '#52525b';
        ctx.lineWidth = 2;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(cx + dir * 10, cy + i * 2);
        ctx.lineTo(cx + dir * 10 + Math.cos(a) * 9, cy + Math.sin(a) * 9);
        ctx.stroke();
      }
    }

    const headG = ctx.createLinearGradient(cx, cy - 11, cx, cy + 11);
    headG.addColorStop(0, '#ffffff');
    headG.addColorStop(1, '#d4d4d8');
    ctx.fillStyle = headG;
    ctx.strokeStyle = '#18181b';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.ellipse(cx, cy, 13, 10.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#09090b';
    ctx.beginPath();
    ctx.arc(cx - 4.5, cy - 1.5, 1.75, 0, Math.PI * 2);
    ctx.arc(cx + 4.5, cy - 1.5, 1.75, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = '#27272a';
    ctx.lineWidth = 1.15;
    ctx.beginPath();
    ctx.moveTo(cx - 2.6, cy + 3.2);
    ctx.lineTo(cx + 2.6, cy + 3.2);
    ctx.stroke();
    ctx.restore();
  }

  private drawSideBox(x: number, y: number, w: number, h: number, title: string): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.fillStyle = 'rgba(24, 24, 27, 0.85)';
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, 10);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#a1a1aa';
    ctx.font = '700 9.5px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(title, x + w / 2, y + 16);
    ctx.restore();
  }

  private drawReadyOverlay(): void {
    const ctx = this.ctx;
    ctx.save();
    ctx.fillStyle = 'rgba(9, 9, 11, 0.72)';
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
    ctx.lineWidth = 1.2;
    const boxW = 196;
    const boxH = 68;
    const bx = BOARD_X + (BOARD_W - boxW) / 2;
    const by = BOARD_Y + BOARD_H * 0.42;
    ctx.beginPath();
    ctx.roundRect(bx, by, boxW, boxH, 14);
    ctx.fill();
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.fillStyle = '#fafafa';
    ctx.font = '700 13px system-ui, -apple-system, sans-serif';
    ctx.fillText('Clique pour plonger', BOARD_X + BOARD_W / 2, by + 27);
    ctx.fillStyle = '#a1a1aa';
    ctx.font = '500 10.5px system-ui, -apple-system, sans-serif';
    ctx.fillText('Flèches / ZQSD + Espace', BOARD_X + BOARD_W / 2, by + 48);
    ctx.restore();
  }
}
