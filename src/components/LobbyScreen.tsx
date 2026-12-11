import { useState } from 'react';
import { Check, Copy, Crown, Link2, Play, Sparkles, Users } from 'lucide-react';
import type { PublicPlayerView } from '../types/game';
import { buildInviteUrl } from '../utils/roomCode';

interface LobbyScreenProps {
  roomCode: string;
  viewerId: string;
  hostId: string;
  players: PublicPlayerView[];
  onStartGame: () => void;
}

export function LobbyScreen({
  roomCode,
  viewerId,
  hostId,
  players,
  onStartGame,
}: LobbyScreenProps) {
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  const isHost = viewerId === hostId;
  const connectedPlayers = players.filter((p) => p.connected);
  const canStart = connectedPlayers.length >= 2;

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(roomCode);
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 2000);
    } catch {
      // Ignorer
    }
  };

  const handleCopyInviteLink = async () => {
    try {
      await navigator.clipboard.writeText(buildInviteUrl(roomCode));
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      // Ignorer
    }
  };

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-8 sm:px-6">
      {/* Carte du code de salle */}
      <section className="rounded-3xl border border-white/15 bg-slate-900/70 p-6 text-center shadow-2xl backdrop-blur-xl sm:p-8">
        <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-400/30 bg-cyan-500/10 px-3 py-1 text-xs font-medium text-cyan-200">
          <Sparkles className="h-3.5 w-3.5" />
          Salon d&apos;attente
        </span>

        <p className="mt-4 text-xs font-semibold uppercase tracking-widest text-slate-400">
          Clé de la salle
        </p>
        <div
          data-testid="lobby-room-code"
          className="mt-1 font-mono text-4xl font-extrabold tracking-widest text-white sm:text-5xl"
        >
          {roomCode}
        </div>

        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={handleCopyCode}
            data-testid="copy-code-btn"
            className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-4 py-2.5 text-sm font-medium text-slate-100 transition hover:bg-white/10"
          >
            {copiedCode ? (
              <>
                <Check className="h-4 w-4 text-emerald-400" />
                <span className="text-emerald-300">Code copié !</span>
              </>
            ) : (
              <>
                <Copy className="h-4 w-4 text-cyan-300" />
                <span>Copier le code</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleCopyInviteLink}
            data-testid="copy-link-btn"
            className="inline-flex items-center gap-2 rounded-xl border border-violet-400/30 bg-violet-500/15 px-4 py-2.5 text-sm font-medium text-violet-100 transition hover:bg-violet-500/25"
          >
            {copiedLink ? (
              <>
                <Check className="h-4 w-4 text-emerald-400" />
                <span className="text-emerald-300">Lien copié !</span>
              </>
            ) : (
              <>
                <Link2 className="h-4 w-4 text-violet-300" />
                <span>Copier le lien d&apos;invitation</span>
              </>
            )}
          </button>
        </div>
      </section>

      {/* Liste des joueurs */}
      <section className="rounded-3xl border border-white/10 bg-slate-900/65 p-6 shadow-xl backdrop-blur-xl">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Users className="h-5 w-5 text-cyan-400" />
            <h2 className="text-lg font-bold text-white">Joueurs connectés</h2>
          </div>
          <span
            data-testid="lobby-player-count"
            className="rounded-full border border-white/10 bg-white/5 px-3 py-1 text-xs font-semibold text-slate-300"
          >
            {connectedPlayers.length} / 8
          </span>
        </div>

        <ul data-testid="lobby-player-list" className="grid gap-3 sm:grid-cols-2">
          {connectedPlayers.map((player) => {
            const isSelf = player.id === viewerId;
            return (
              <li
                key={player.id}
                data-testid={`lobby-player-${player.pseudo}`}
                className={`flex items-center justify-between rounded-2xl border p-3.5 transition ${
                  isSelf
                    ? 'border-cyan-400/40 bg-cyan-500/10'
                    : 'border-white/10 bg-slate-950/50'
                }`}
              >
                <div className="flex items-center gap-3 overflow-hidden">
                  <div
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br ${player.avatarColor} text-sm font-bold text-white shadow-md`}
                  >
                    {player.pseudo.charAt(0).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate font-semibold text-white">{player.pseudo}</span>
                      {player.isHost && (
                        <span
                          title="Hôte de la salle"
                          className="inline-flex items-center gap-1 rounded-md bg-amber-500/20 px-1.5 py-0.5 text-[11px] font-semibold text-amber-300"
                        >
                          <Crown className="h-3 w-3" />
                          Hôte
                        </span>
                      )}
                      {isSelf && (
                        <span className="rounded-md bg-cyan-500/20 px-1.5 py-0.5 text-[11px] font-semibold text-cyan-300">
                          Toi
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 flex items-center gap-1.5 text-xs text-emerald-400">
                      <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
                      <span>Connecté</span>
                    </div>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>

        {/* Zone de lancement */}
        <div className="mt-6 border-t border-white/10 pt-5">
          {isHost ? (
            <div className="flex flex-col items-center gap-3">
              <button
                type="button"
                disabled={!canStart}
                onClick={onStartGame}
                data-testid="start-game-btn"
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-emerald-500 to-cyan-500 px-6 py-3.5 text-base font-bold text-slate-950 shadow-lg shadow-emerald-500/20 transition hover:from-emerald-400 hover:to-cyan-400 disabled:cursor-not-allowed disabled:opacity-40 sm:w-auto sm:min-w-[260px]"
              >
                <Play className="h-5 w-5 fill-current" />
                <span>Lancer la partie</span>
              </button>
              {!canStart && (
                <p className="text-xs text-slate-400">
                  En attente d&apos;au moins 2 joueurs pour démarrer la partie...
                </p>
              )}
            </div>
          ) : (
            <div className="flex items-center justify-center gap-2.5 rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-sm text-slate-300">
              <span className="h-2.5 w-2.5 rounded-full bg-violet-400 animate-ping" />
              <span>En attente que l&apos;hôte lance la partie...</span>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
