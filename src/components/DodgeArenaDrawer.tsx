import { useEffect, useRef, useState } from 'react';
import { Orbit, RotateCcw, Trophy } from 'lucide-react';
import {
  DODGE_H,
  DODGE_W,
  DodgeArenaEngine,
  type DodgeStats,
} from '../game/dodgeArenaEngine';
import type { MiniGameScoreEntry } from '../types/game';
import { MiniGameDrawerShell } from './MiniGameDrawerShell';

interface DodgeArenaDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  personalBest: number;
  onNewPersonalBest: (best: number) => void;
  onRunFinished?: (score: number) => void;
  roomLeaderboard: MiniGameScoreEntry[];
  viewerId?: string;
  inRoom: boolean;
}

export function DodgeArenaDrawer({
  isOpen,
  onClose,
  personalBest,
  onNewPersonalBest,
  onRunFinished,
  roomLeaderboard,
  viewerId,
  inRoom,
}: DodgeArenaDrawerProps) {
  const [isLarge, setIsLarge] = useState(false);
  const [stats, setStats] = useState<DodgeStats>({
    phase: 'ready',
    score: 0,
    bestScore: personalBest,
    elapsedSec: 0,
    pearls: 0,
  });
  const [beatRecordThisRun, setBeatRecordThisRun] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<DodgeArenaEngine | null>(null);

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

    const engine = new DodgeArenaEngine(canvas, bestRef.current, {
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

  if (!isOpen) return null;

  const handleRestart = () => {
    setBeatRecordThisRun(false);
    engineRef.current?.start();
  };

  return (
    <MiniGameDrawerShell
      gameId="dodge"
      title="Dodge Arena"
      badgeText={`${stats.elapsedSec}s • ${stats.pearls} perles`}
      badgeTestId="dodge-status-badge"
      subtitleLeft={
        <div className="inline-flex items-center gap-1.5">
          <Orbit className="h-3.5 w-3.5 text-zinc-400" />
          <span>Suis le curseur • Perle +5</span>
        </div>
      }
      personalBest={personalBest}
      isLarge={isLarge}
      onToggleLarge={() => setIsLarge((prev) => !prev)}
      onClose={onClose}
      roomLeaderboard={roomLeaderboard}
      viewerId={viewerId}
      inRoom={inRoom}
      controlsHint="Souris / Tactile"
      emptyLeaderboardText="Survie 1s ou attrape une perle pour le classement !"
      panelTestId="dodge-drawer-panel"
      closeTestId="dodge-close-btn"
    >
      <div
        className="relative mx-auto w-full overflow-hidden rounded-xl border border-zinc-800 shadow-inner"
        style={{ aspectRatio: `${DODGE_W} / ${DODGE_H}` }}
      >
        <canvas
          ref={canvasRef}
          data-testid="dodge-canvas"
          onPointerMove={(e) => engineRef.current?.moveTarget(e.clientX, e.clientY)}
          onPointerDown={(e) => {
            e.preventDefault();
            engineRef.current?.moveTarget(e.clientX, e.clientY);
            if (stats.phase === 'ready') {
              setBeatRecordThisRun(false);
              engineRef.current?.start();
            }
          }}
          className="block h-full w-full cursor-none touch-none select-none"
        />

        {stats.phase === 'gameover' && (
          <div
            data-testid="dodge-gameover-overlay"
            className="absolute inset-0 flex items-center justify-center bg-zinc-950/65 p-4 backdrop-blur-[2px]"
          >
            <div className="flex w-full max-w-[245px] flex-col items-center rounded-2xl border border-zinc-700 bg-zinc-900/95 p-4 text-center shadow-2xl">
              {beatRecordThisRun && stats.score > 0 && (
                <span className="mb-1.5 inline-flex items-center gap-1 rounded-full border border-amber-400/40 bg-amber-400/15 px-2.5 py-0.5 text-[10px] font-bold text-amber-200">
                  <Trophy className="h-3 w-3" />
                  Nouveau record !
                </span>
              )}

              <p className="text-sm font-bold text-zinc-100">Aïe, oursin en approche !</p>
              <p className="mt-0.5 text-[11px] text-zinc-400">
                Survie : {stats.elapsedSec}s • {stats.pearls} perle{stats.pearls > 1 ? 's' : ''}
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
                data-testid="dodge-restart-btn"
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
