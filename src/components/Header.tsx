import { useState } from 'react';
import { Check, Copy, LogOut, Sparkles, Volume2, VolumeX } from 'lucide-react';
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
    <header className="sticky top-0 z-30 border-b border-white/10 bg-slate-900/75 backdrop-blur-xl">
      <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <div className="flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-violet-500 via-cyan-500 to-emerald-500 shadow-lg shadow-violet-500/20">
            <Sparkles className="h-5 w-5 text-white" />
          </div>
          <div>
            <span className="text-lg font-bold tracking-tight text-white">Devine-Tête</span>
            {roomCode && roundNumber && phase !== 'LOBBY' && (
              <span className="ml-2 hidden rounded-full border border-violet-400/30 bg-violet-500/15 px-2 py-0.5 text-xs font-medium text-violet-200 sm:inline-block">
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
              className="flex items-center gap-1.5 rounded-xl border border-cyan-400/25 bg-cyan-500/10 px-3 py-1.5 text-xs font-semibold tracking-wider text-cyan-200 transition hover:border-cyan-400/50 hover:bg-cyan-500/20 sm:text-sm"
            >
              <span>{roomCode}</span>
              {copiedCode ? (
                <Check className="h-3.5 w-3.5 text-emerald-400" />
              ) : (
                <Copy className="h-3.5 w-3.5 opacity-80" />
              )}
            </button>
          )}

          <button
            type="button"
            onClick={onToggleMute}
            aria-label={isMuted ? 'Activer les effets sonores' : 'Couper les effets sonores'}
            title={isMuted ? 'Activer le son' : 'Couper le son'}
            data-testid="mute-toggle-btn"
            className="flex h-9 w-9 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-slate-300 transition hover:border-white/20 hover:bg-white/10 hover:text-white"
          >
            {isMuted ? <VolumeX className="h-4 w-4 text-rose-400" /> : <Volume2 className="h-4 w-4" />}
          </button>

          {roomCode && onLeaveRoom && (
            <button
              type="button"
              onClick={onLeaveRoom}
              data-testid="leave-room-btn"
              className="flex items-center gap-1.5 rounded-xl border border-rose-400/25 bg-rose-500/10 px-3 py-1.5 text-xs font-medium text-rose-200 transition hover:border-rose-400/50 hover:bg-rose-500/20 sm:text-sm"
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
