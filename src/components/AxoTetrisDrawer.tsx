import { useEffect, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ChevronsDown,
  LayoutGrid,
  RotateCw,
  RotateCcw,
  Trophy,
} from 'lucide-react';
import {
  AxoTetrisEngine,
  TETRIS_H,
  TETRIS_W,
  type TetrisStats,
} from '../game/axoTetrisEngine';
import type { MiniGameScoreEntry } from '../types/game';
import { isTypingInFormField, MiniGameDrawerShell } from './MiniGameDrawerShell';

interface AxoTetrisDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  personalBest: number;
  onNewPersonalBest: (best: number) => void;
  onRunFinished?: (score: number) => void;
  roomLeaderboard: MiniGameScoreEntry[];
  viewerId?: string;
  inRoom: boolean;
}

export function AxoTetrisDrawer({
  isOpen,
  onClose,
  personalBest,
  onNewPersonalBest,
  onRunFinished,
  roomLeaderboard,
  viewerId,
  inRoom,
}: AxoTetrisDrawerProps) {
  const [isLarge, setIsLarge] = useState(false);
  const [stats, setStats] = useState<TetrisStats>({
    phase: 'ready',
    score: 0,
    bestScore: personalBest,
    lines: 0,
    level: 1,
  });
  const [beatRecordThisRun, setBeatRecordThisRun] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<AxoTetrisEngine | null>(null);

  const bestRef = useRef(personalBest);
  bestRef.current = personalBest;
  const onNewBestRef = useRef(onNewPersonalBest);
  onNewBestRef.current = onNewPersonalBest;
  const onRunFinishedRef = useRef(onRunFinished);
  onRunFinishedRef.current = onRunFinished;

  useEffect(() => {
    if (!isOpen) return;
    const canvas = canvasRef.current;
    if (!canvas) return;

    const engine = new AxoTetrisEngine(canvas, bestRef.current, {
      onStatsChange: (next) => {
        setStats(next);
        if (next.phase === 'playing' && next.score > bestRef.current) {
          setBeatRecordThisRun(true);
          onNewBestRef.current(next.score);
        }
      },
      onGameOver: (finalStats) => {
        setStats(finalStats);
        if (finalStats.bestScore > bestRef.current) {
          setBeatRecordThisRun(true);
          onNewBestRef.current(finalStats.bestScore);
        }
        if (finalStats.score > 0) {
          onRunFinishedRef.current?.(finalStats.score);
        }
      },
    });

    engineRef.current = engine;

    return () => {
      engine.destroy();
      engineRef.current = null;
    };
  }, [isOpen]);

  useEffect(() => {
    engineRef.current?.setBestScore(personalBest);
  }, [personalBest]);

  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (isTypingInFormField(e.target)) return;
      const engine = engineRef.current;
      if (!engine) return;

      const phase = engine.getPhase();
      if (e.code === 'Space') {
        e.preventDefault();
        if (phase === 'ready') {
          setBeatRecordThisRun(false);
          engine.start();
        } else if (phase === 'playing' && !e.repeat) {
          engine.hardDrop();
        }
        return;
      }

      if (phase !== 'playing') return;

      const key = e.key.toLowerCase();
      if (e.code === 'ArrowLeft' || key === 'a' || key === 'q') {
        e.preventDefault();
        engine.moveLeft();
      } else if (e.code === 'ArrowRight' || key === 'd') {
        e.preventDefault();
        engine.moveRight();
      } else if (e.code === 'ArrowUp' || key === 'w' || key === 'z') {
        e.preventDefault();
        if (!e.repeat) engine.rotate();
      } else if (e.code === 'ArrowDown' || key === 's') {
        e.preventDefault();
        engine.softDrop();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen]);

  if (!isOpen) return null;

  const handleRestart = () => {
    setBeatRecordThisRun(false);
    engineRef.current?.start();
  };

  const ensureStarted = () => {
    const engine = engineRef.current;
    if (!engine) return;
    if (engine.getPhase() === 'ready') {
      setBeatRecordThisRun(false);
      engine.start();
    }
  };

  return (
    <MiniGameDrawerShell
      gameId="tetris"
      title="Tetris Océan"
      badgeText={`Niv. ${stats.level} • ${stats.lines} L`}
      badgeTestId="tetris-status-badge"
      subtitleLeft={
        <div className="inline-flex items-center gap-1.5">
          <LayoutGrid className="h-3.5 w-3.5 text-zinc-400" />
          <span>Cristaux marins • Baffou</span>
        </div>
      }
      personalBest={personalBest}
      isLarge={isLarge}
      onToggleLarge={() => setIsLarge((prev) => !prev)}
      onClose={onClose}
      roomLeaderboard={roomLeaderboard}
      viewerId={viewerId}
      inRoom={inRoom}
      controlsHint="Flèches / ZQSD"
      emptyLeaderboardText="Fais des lignes pour lancer le classement Tetris !"
      panelTestId="tetris-drawer-panel"
      closeTestId="tetris-close-btn"
      footerExtras={
        <div className="mt-2 grid grid-cols-5 gap-1.5">
          <button
            type="button"
            onClick={() => {
              ensureStarted();
              engineRef.current?.moveLeft();
            }}
            data-testid="tetris-btn-left"
            title="Gauche"
            className="flex items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900 py-1.5 text-zinc-200 transition hover:bg-zinc-800 active:scale-95"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              ensureStarted();
              engineRef.current?.rotate();
            }}
            data-testid="tetris-btn-rotate"
            title="Pivoter"
            className="flex items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900 py-1.5 text-zinc-200 transition hover:bg-zinc-800 active:scale-95"
          >
            <RotateCw className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              ensureStarted();
              engineRef.current?.softDrop();
            }}
            data-testid="tetris-btn-down"
            title="Descendre"
            className="flex items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900 py-1.5 text-zinc-200 transition hover:bg-zinc-800 active:scale-95"
          >
            <ArrowDown className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              ensureStarted();
              engineRef.current?.moveRight();
            }}
            data-testid="tetris-btn-right"
            title="Droite"
            className="flex items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900 py-1.5 text-zinc-200 transition hover:bg-zinc-800 active:scale-95"
          >
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => {
              ensureStarted();
              engineRef.current?.hardDrop();
            }}
            data-testid="tetris-btn-drop"
            title="Chute directe (Espace)"
            className="flex items-center justify-center rounded-lg border border-zinc-700 bg-zinc-800 py-1.5 text-zinc-100 transition hover:bg-zinc-700 active:scale-95"
          >
            <ChevronsDown className="h-3.5 w-3.5" />
          </button>
        </div>
      }
    >
      <div
        className="relative mx-auto w-full overflow-hidden rounded-xl border border-zinc-800 shadow-inner"
        style={{ aspectRatio: `${TETRIS_W} / ${TETRIS_H}` }}
      >
        <canvas
          ref={canvasRef}
          data-testid="tetris-canvas"
          onPointerDown={(e) => {
            e.preventDefault();
            if (stats.phase === 'ready') {
              setBeatRecordThisRun(false);
              engineRef.current?.start();
            } else if (stats.phase === 'playing') {
              engineRef.current?.rotate();
            }
          }}
          className="block h-full w-full cursor-pointer touch-none select-none"
        />

        {stats.phase === 'gameover' && (
          <div
            data-testid="tetris-gameover-overlay"
            className="absolute inset-0 flex items-center justify-center bg-zinc-950/65 p-4 backdrop-blur-[2px]"
          >
            <div className="flex w-full max-w-[245px] flex-col items-center rounded-2xl border border-zinc-700 bg-zinc-900/95 p-4 text-center shadow-2xl">
              {beatRecordThisRun && stats.score > 0 && (
                <span className="mb-1.5 inline-flex items-center gap-1 rounded-full border border-amber-400/40 bg-amber-400/15 px-2.5 py-0.5 text-[10px] font-bold text-amber-200">
                  <Trophy className="h-3 w-3" />
                  Nouveau record !
                </span>
              )}

              <p className="text-sm font-bold text-zinc-100">Puits marin rempli !</p>
              <p className="mt-0.5 text-[11px] text-zinc-400">
                {stats.lines} ligne{stats.lines > 1 ? 's' : ''} • Niveau {stats.level}
              </p>

              <div className="mt-3 grid w-full grid-cols-2 gap-2 rounded-xl border border-zinc-800 bg-zinc-950 p-2.5">
                <div>
                  <div className="text-[10px] uppercase tracking-wider text-zinc-400">Score</div>
                  <div className="text-xl font-extrabold text-white">{stats.score}</div>
                </div>
                <div className="border-l border-zinc-800">
                  <div className="text-[10px] uppercase tracking-wider text-zinc-400">Record</div>
                  <div className="text-xl font-extrabold text-amber-300">{personalBest}</div>
                </div>
              </div>

              <button
                type="button"
                onClick={handleRestart}
                data-testid="tetris-restart-btn"
                className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-zinc-100 px-4 py-2 text-xs font-bold text-zinc-950 transition hover:bg-white"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Rejouer</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </MiniGameDrawerShell>
  );
}
