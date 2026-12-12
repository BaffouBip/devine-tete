import { useState } from 'react';
import { Check, Copy, LogOut, Volume2, VolumeX } from 'lucide-react';
import type { GamePhase } from '../types/game';

interface HeaderProps {
  roomCode?: string;
  phase?: GamePhase;
  roundNumber?: number;
  isMuted: boolean;
  isFlappyOpen: boolean;
  flappyBestScore: number;
  onToggleFlappy: () => void;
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
      {/* Tête arrondie mignonne */}
      <ellipse cx="12" cy="12.5" rx="6.5" ry="5.5" />
      {/* Yeux & sourire */}
      <circle cx="9.6" cy="11.6" r="0.7" fill="currentColor" stroke="none" />
      <circle cx="14.4" cy="11.6" r="0.7" fill="currentColor" stroke="none" />
      <path d="M10.4 14.3c.9.7 2.3.7 3.2 0" />
    </svg>
  );
}

export function Header({
  roomCode,
  phase,
  roundNumber,
  isMuted,
  isFlappyOpen,
  flappyBestScore,
  onToggleFlappy,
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

  return (
    <header className="sticky top-0 z-30 border-b border-zinc-800/80 bg-zinc-950/85 backdrop-blur-md">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <div className="flex items-center gap-3">
          <img
            src="./logo-baffou.jpg"
            alt="Axolotl Baffou"
            data-testid="brand-logo"
            className="h-10 w-10 rounded-xl border border-zinc-800 bg-black object-cover shadow-sm"
          />
          <div className="flex items-center gap-2">
            <span className="text-lg font-bold tracking-tight text-zinc-100">Devine-Tête</span>
            {roomCode && roundNumber && phase !== 'LOBBY' && (
              <span className="hidden rounded-full border border-zinc-800 bg-zinc-900 px-2.5 py-0.5 text-xs font-medium text-zinc-300 sm:inline-block">
                Manche {roundNumber}
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 sm:gap-3">
          {roomCode && (
            <button
              type="button"
              onClick={handleCopyCode}
              title="Copier le code de la salle"
              className="flex items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-1.5 font-mono text-xs font-semibold tracking-wider text-zinc-200 transition hover:border-zinc-700 hover:bg-zinc-800 sm:text-sm"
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
            onClick={onToggleFlappy}
            data-testid="flappy-toggle-btn"
            title="Ouvrir le mini-jeu Flappy Axolotl"
            aria-pressed={isFlappyOpen}
            className={`flex h-9 items-center gap-1.5 rounded-xl border px-2.5 text-xs font-semibold transition sm:px-3 ${
              isFlappyOpen
                ? 'border-zinc-400 bg-zinc-100 text-zinc-950 shadow-sm'
                : 'border-zinc-800 bg-zinc-900 text-zinc-200 hover:border-zinc-700 hover:bg-zinc-800 hover:text-white'
            }`}
          >
            <MiniAxolotlIcon className="h-4 w-4 shrink-0" />
            <span className="hidden sm:inline">Flappy</span>
            {flappyBestScore > 0 && (
              <span
                className={`rounded-full px-1.5 py-0.2 text-[10px] font-bold ${
                  isFlappyOpen
                    ? 'bg-zinc-900/15 text-zinc-900'
                    : 'bg-zinc-800 text-zinc-300'
                }`}
              >
                {flappyBestScore}
              </span>
            )}
          </button>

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
              className="flex items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-300 transition hover:border-red-500/40 hover:bg-red-500/10 hover:text-red-200 sm:text-sm"
            >
              <LogOut className="h-4 w-4" />
              <span className="hidden sm:inline">Quitter</span>
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
