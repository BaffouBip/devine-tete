import { useState } from 'react';
import { Check, Copy, LogOut, Volume2, VolumeX } from 'lucide-react';
import type { GamePhase } from '../types/game';

interface HeaderProps {
  roomCode?: string;
  phase?: GamePhase;
  roundNumber?: number;
  isMuted: boolean;
  onToggleMute: () => void;
  onLeaveRoom?: () => void;
}

export function Header({
  roomCode,
  phase,
  roundNumber,
  isMuted,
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
