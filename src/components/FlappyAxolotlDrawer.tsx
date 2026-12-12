import { useEffect, useRef, useState } from 'react';
import { Maximize2, Minimize2, RotateCcw, Trophy, X } from 'lucide-react';
import {
  FlappyAxolotlEngine,
  WORLD_H,
  WORLD_W,
  type FlappyGamePhase,
} from '../game/flappyAxolotlEngine';
import type { FlappyScoreEntry } from '../types/game';

interface FlappyAxolotlDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  personalBest: number;
  onNewPersonalBest: (best: number) => void;
  onRunFinished?: (score: number) => void;
  roomLeaderboard: FlappyScoreEntry[];
  viewerId?: string;
  inRoom: boolean;
}

function isTypingInFormField(target: EventTarget | null): boolean {
  const el = (target instanceof HTMLElement ? target : document.activeElement) as HTMLElement | null;
  if (!el) return false;
  const tag = el.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (el.isContentEditable) return true;
  return false;
}

export function FlappyAxolotlDrawer({
  isOpen,
  onClose,
  personalBest,
  onNewPersonalBest,
  onRunFinished,
  roomLeaderboard,
  viewerId,
  inRoom,
}: FlappyAxolotlDrawerProps) {
  const [isLarge, setIsLarge] = useState(false);
  const [phase, setPhase] = useState<FlappyGamePhase>('ready');
  const [score, setScore] = useState(0);
  const [biomeBadge, setBiomeBadge] = useState('☀️ Lagon Ensoleillé');
  const [beatRecordThisRun, setBeatRecordThisRun] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<FlappyAxolotlEngine | null>(null);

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

    const engine = new FlappyAxolotlEngine(canvas, bestRef.current, {
      onPhaseChange: (nextPhase) => {
        setPhase(nextPhase);
        if (nextPhase === 'ready' || nextPhase === 'playing') {
          setBeatRecordThisRun(false);
        }
      },
      onScoreChange: (nextScore, nextBiome) => {
        setScore(nextScore);
        setBiomeBadge(nextBiome);
        if (nextScore > bestRef.current) {
          setBeatRecordThisRun(true);
          onNewBestRef.current(nextScore);
        }
      },
      onGameOver: (finalScore, updatedBest, finalBiome) => {
        setScore(finalScore);
        setBiomeBadge(finalBiome);
        if (updatedBest > bestRef.current) {
          setBeatRecordThisRun(true);
          onNewBestRef.current(updatedBest);
        }
        if (finalScore > 0) {
          onRunFinishedRef.current?.(finalScore);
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
      if (e.code !== 'Space' && e.code !== 'ArrowUp') return;
      if (isTypingInFormField(e.target)) return;
      e.preventDefault();
      if (!e.repeat) {
        engineRef.current?.swim();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen]);

  if (!isOpen) return null;

  const handleCanvasInteract = () => {
    engineRef.current?.swim();
  };

  const handleRestart = () => {
    engineRef.current?.restart();
    engineRef.current?.swim();
  };

  const panelWidthClass = isLarge ? 'w-[400px]' : 'w-[336px]';

  return (
    <aside
      data-testid="flappy-drawer-panel"
      aria-label="Mini-jeu Flappy Axolotl"
      className={`fixed left-1/2 top-[4.4rem] z-40 flex max-h-[calc(100vh-5.5rem)] max-w-[calc(100vw-1.5rem)] -translate-x-1/2 flex-col overflow-hidden rounded-2xl border border-zinc-700/90 bg-zinc-900/95 shadow-2xl backdrop-blur-xl sm:left-auto sm:right-4 sm:translate-x-0 ${panelWidthClass}`}
    >
      {/* En-tête du tiroir */}
      <div className="flex items-center justify-between gap-2 border-b border-zinc-800 px-3.5 py-2.5">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="text-xs font-bold tracking-tight text-zinc-100">
              Flappy Axolotl
            </span>
            <span
              data-testid="flappy-biome-badge"
              className="truncate rounded-full border border-zinc-700/80 bg-zinc-950 px-2 py-0.5 text-[10px] font-medium text-zinc-300"
            >
              {biomeBadge}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => setIsLarge((prev) => !prev)}
            title={isLarge ? 'Taille compacte' : 'Agrandir le jeu'}
            aria-label={isLarge ? 'Taille compacte' : 'Agrandir le jeu'}
            className="hidden rounded-lg p-1 text-zinc-400 transition hover:bg-zinc-800 hover:text-zinc-100 sm:inline-flex"
          >
            {isLarge ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
          </button>
          <button
            type="button"
            onClick={onClose}
            data-testid="flappy-close-btn"
            aria-label="Fermer Flappy Axolotl"
            className="rounded-lg p-1 text-zinc-400 transition hover:bg-zinc-800 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Barre d'info Baffou N&B & record perso */}
      <div className="flex items-center justify-between gap-2 border-b border-zinc-800/80 bg-zinc-950/60 px-3 py-1.5">
        <div className="inline-flex items-center gap-1.5 text-[11px] font-medium text-zinc-300">
          <img
            src="./logo-baffou.jpg"
            alt="Baffou"
            className="h-4 w-4 rounded-full border border-zinc-700 object-cover"
          />
          <span>Baffou • Noir &amp; Blanc</span>
        </div>

        <div className="flex items-center gap-1 text-[11px] font-semibold text-zinc-300">
          <Trophy className="h-3 w-3 text-amber-300" />
          <span>Record : {personalBest}</span>
        </div>
      </div>

      {/* Zone de jeu Canvas sous-marine */}
      <div className="relative flex-1 overflow-hidden bg-zinc-950 p-2">
        <div
          className="relative mx-auto w-full overflow-hidden rounded-xl border border-zinc-800 shadow-inner"
          style={{ aspectRatio: `${WORLD_W} / ${WORLD_H}` }}
        >
          <canvas
            ref={canvasRef}
            data-testid="flappy-canvas"
            onPointerDown={(e) => {
              e.preventDefault();
              handleCanvasInteract();
            }}
            className="block h-full w-full cursor-pointer touch-none select-none"
          />

          {/* Overlay Fin de partie */}
          {phase === 'gameover' && (
            <div
              data-testid="flappy-gameover-overlay"
              className="absolute inset-0 flex items-center justify-center bg-zinc-950/55 p-4 backdrop-blur-[2px]"
            >
              <div className="flex w-full max-w-[235px] flex-col items-center rounded-2xl border border-zinc-700 bg-zinc-900/95 p-4 text-center shadow-2xl">
                {beatRecordThisRun && score > 0 ? (
                  <span className="mb-1.5 inline-flex items-center gap-1 rounded-full border border-amber-400/40 bg-amber-400/15 px-2.5 py-0.5 text-[10px] font-bold text-amber-200">
                    <Trophy className="h-3 w-3" />
                    Nouveau record !
                  </span>
                ) : null}

                <p className="text-sm font-bold text-zinc-100">Plouf ! Petite pause corail</p>

                <div className="mt-3 grid w-full grid-cols-2 gap-2 rounded-xl border border-zinc-800 bg-zinc-950 p-2.5">
                  <div>
                    <div className="text-[10px] uppercase tracking-wider text-zinc-400">
                      Score
                    </div>
                    <div className="text-xl font-extrabold text-white">{score}</div>
                  </div>
                  <div className="border-l border-zinc-800">
                    <div className="text-[10px] uppercase tracking-wider text-zinc-400">
                      Record
                    </div>
                    <div className="text-xl font-extrabold text-amber-300">{personalBest}</div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleRestart}
                  data-testid="flappy-restart-btn"
                  className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-zinc-100 px-4 py-2 text-xs font-bold text-zinc-950 transition hover:bg-white"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Rejouer</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Classement live de la salle */}
      {inRoom && (
        <div
          data-testid="flappy-leaderboard"
          className="border-t border-zinc-800 bg-zinc-950/80 px-3 py-2"
        >
          <div className="mb-1 flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
            <span>Classement de la salle</span>
            <span>Espace / Clic</span>
          </div>

          {roomLeaderboard.length === 0 ? (
            <p className="text-[11px] text-zinc-500">
              Marque un point pour lancer le classement de la salle !
            </p>
          ) : (
            <div className="flex max-h-20 flex-wrap gap-1.5 overflow-y-auto">
              {roomLeaderboard.slice(0, 5).map((entry, idx) => {
                const medal = idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : `${idx + 1}.`;
                const isSelf = viewerId === entry.playerId;
                return (
                  <span
                    key={entry.playerId}
                    className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] ${
                      isSelf
                        ? 'border-zinc-500 bg-zinc-800 font-semibold text-white'
                        : 'border-zinc-800 bg-zinc-900 text-zinc-300'
                    }`}
                  >
                    <span>{medal}</span>
                    <span className="max-w-[90px] truncate">{entry.pseudo}</span>
                    <span className="font-mono font-bold text-zinc-100">{entry.bestScore}</span>
                  </span>
                );
              })}
            </div>
          )}
        </div>
      )}
    </aside>
  );
}
