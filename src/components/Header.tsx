import { useState, type ReactNode } from 'react';
import {
  Check,
  Copy,
  Crosshair,
  LayoutGrid,
  LogOut,
  Orbit,
  Volume2,
  VolumeX,
} from 'lucide-react';
import type { GameMode, GamePhase, MiniGameId } from '../types/game';

interface HeaderProps {
  roomCode?: string;
  gameMode?: GameMode;
  phase?: GamePhase;
  roundNumber?: number;
  isMuted: boolean;
  activeMiniGame: MiniGameId | null;
  miniGameBests: Record<MiniGameId, number>;
  onToggleMiniGame: (gameId: MiniGameId) => void;
  onToggleMute: () => void;
  onLeaveRoom?: () => void;
}

function MiniAxolotlIcon({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      {/* Branchies gauche & droite */}
      <path d="M5.5 10L2.5 8.5M5.2 12L2 12M5.8 14L2.8 15.5" />
      <path d="M18.5 10L21.5 8.5M18.8 12L22 12M18.2 14L21.2 15.5" />
      {/* Tête arrondie */}
      <ellipse cx="12" cy="12.5" rx="6.5" ry="5.5" />
      {/* Yeux & bouche neutre */}
      <circle cx="9.6" cy="11.6" r="0.7" fill="currentColor" stroke="none" />
      <circle cx="14.4" cy="11.6" r="0.7" fill="currentColor" stroke="none" />
      <path d="M10.5 14.3h3" />
    </svg>
  );
}

const MINI_GAME_BUTTONS: Array<{
  id: MiniGameId;
  label: string;
  title: string;
  icon: (className: string) => ReactNode;
}> = [
  {
    id: 'flappy',
    label: 'Flappy',
    title: 'Ouvrir Flappy Axolotl',
    icon: (c) => <MiniAxolotlIcon className={c} />,
  },
  {
    id: 'aim',
    label: 'Aim',
    title: 'Ouvrir Aim Trainer',
    icon: (c) => <Crosshair className={c} />,
  },
  {
    id: 'dodge',
    label: 'Dodge',
    title: 'Ouvrir Dodge Arena',
    icon: (c) => <Orbit className={c} />,
  },
  {
    id: 'tetris',
    label: 'Tetris',
    title: 'Ouvrir Tetris Océan',
    icon: (c) => <LayoutGrid className={c} />,
  },
];

export function Header({
  roomCode,
  gameMode,
  phase,
  roundNumber,
  isMuted,
  activeMiniGame,
  miniGameBests,
  onToggleMiniGame,
  onToggleMute,
  onLeaveRoom,
}: HeaderProps) {
  const [copiedCode, setCopiedCode] = useState(false);

  const handleCopyCode = async () => {
    if (!roomCode) return;
    try {
      await navigator.clipboard.writeText(roomCode);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      // Presse-papiers indisponible
    }
  };

  const renderMiniGameButtons = () =>
    MINI_GAME_BUTTONS.map((btn) => {
      const isActive = activeMiniGame === btn.id;
      const best = miniGameBests[btn.id] ?? 0;

      return (
        <button
          key={btn.id}
          type="button"
          onClick={() => onToggleMiniGame(btn.id)}
          data-testid={`minigame-btn-${btn.id}`}
          title={btn.title}
          aria-pressed={isActive}
          className={`flex h-8 items-center gap-1.5 rounded-xl border px-2.5 text-xs font-semibold transition sm:h-9 ${
            isActive
              ? 'border-zinc-300 bg-zinc-100 text-zinc-950 shadow-sm'
              : 'border-zinc-800 bg-zinc-900 text-zinc-200 hover:border-zinc-700 hover:bg-zinc-800 hover:text-white'
          }`}
        >
          {btn.icon('h-3.5 w-3.5 shrink-0')}
          <span>{btn.label}</span>
          {best > 0 && (
            <span
              className={`rounded-full px-1.5 py-0.2 text-[10px] font-bold ${
                isActive ? 'bg-zinc-900/15 text-zinc-900' : 'bg-zinc-800 text-zinc-300'
              }`}
            >
              {best}
            </span>
          )}
        </button>
      );
    });

  return (
    <header className="sticky top-0 z-30 border-b border-zinc-800/80 bg-zinc-950/85 backdrop-blur-md">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-4 py-2.5 sm:px-6 sm:py-3">
        <div className="flex items-center gap-3">
          <img
            src="./logo-baffou.jpg"
            alt="Axolotl Baffou"
            data-testid="brand-logo"
            className="h-9 w-9 rounded-xl border border-zinc-800 bg-black object-cover shadow-sm sm:h-10 sm:w-10"
          />
          <div className="flex items-center gap-2">
            <span className="text-base font-bold tracking-tight text-zinc-100 sm:text-lg">
              Devine-Tête
            </span>
            {roomCode && gameMode === 'undercover' && (
              <span className="rounded-full border border-zinc-700 bg-zinc-800 px-2.5 py-0.5 text-[11px] font-bold text-zinc-100">
                Undercover
              </span>
            )}
            {roomCode && roundNumber && phase !== 'LOBBY' && (
              <span className="hidden rounded-full border border-zinc-800 bg-zinc-900 px-2.5 py-0.5 text-xs font-medium text-zinc-300 md:inline-block">
                Manche {roundNumber}
              </span>
            )}
          </div>
        </div>

        {/* Boutons séparés pour chaque mini-jeu sur desktop */}
        <nav
          aria-label="Mini-jeux"
          className="hidden items-center gap-1.5 lg:flex"
        >
          {renderMiniGameButtons()}
        </nav>

        <div className="flex items-center gap-2 sm:gap-2.5">
          {roomCode && (
            <button
              type="button"
              onClick={handleCopyCode}
              title="Copier le code de la salle"
              className="flex items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 font-mono text-xs font-semibold tracking-wider text-zinc-200 transition hover:border-zinc-700 hover:bg-zinc-800 sm:px-3 sm:text-sm"
            >
              <span>{roomCode}</span>
              {copiedCode ? (
                <Check className="h-3.5 w-3.5 text-emerald-400" />
              ) : (
                <Copy className="h-3.5 w-3.5 text-zinc-400" />
              )}
            </button>
          )}

          <button
            type="button"
            onClick={onToggleMute}
            aria-label={isMuted ? 'Activer les effets sonores' : 'Couper les effets sonores'}
            title={isMuted ? 'Activer le son' : 'Couper le son'}
            data-testid="mute-toggle-btn"
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-zinc-800 bg-zinc-900 text-zinc-300 transition hover:border-zinc-700 hover:bg-zinc-800 hover:text-zinc-100"
          >
            {isMuted ? (
              <VolumeX className="h-4 w-4 text-rose-400" />
            ) : (
              <Volume2 className="h-4 w-4" />
            )}
          </button>

          {roomCode && onLeaveRoom && (
            <button
              type="button"
              onClick={onLeaveRoom}
              data-testid="leave-room-btn"
              className="flex items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs font-medium text-zinc-300 transition hover:border-red-500/40 hover:bg-red-500/10 hover:text-red-200 sm:px-3 sm:text-sm"
            >
              <LogOut className="h-4 w-4" />
              <span className="hidden sm:inline">Quitter</span>
            </button>
          )}
        </div>

        {/* Rangée mobile / tablette dédiée aux mini-jeux */}
        <nav
          aria-label="Mini-jeux mobile"
          className="flex w-full flex-wrap items-center justify-center gap-1.5 border-t border-zinc-800/70 pt-2 lg:hidden"
        >
          {renderMiniGameButtons()}
        </nav>
      </div>
    </header>
  );
}
