import { useState } from 'react';
import { Check, Copy, Crown, EyeOff, Images, Link2, Play, Users } from 'lucide-react';
import type { GameMode, PublicPlayerView } from '../types/game';
import { buildInviteUrl } from '../utils/roomCode';

interface LobbyScreenProps {
  roomCode: string;
  gameMode: GameMode;
  viewerId: string;
  hostId: string;
  players: PublicPlayerView[];
  onSetGameMode?: (mode: GameMode) => void;
  onStartGame: () => void;
}

export function LobbyScreen({
  roomCode,
  gameMode,
  viewerId,
  hostId,
  players,
  onSetGameMode,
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
      <section className="rounded-3xl border border-zinc-800 bg-zinc-900/75 p-6 text-center shadow-2xl sm:p-8">
        <div className="flex flex-wrap items-center justify-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-zinc-800 bg-zinc-950 px-3 py-1 text-xs font-medium text-zinc-300">
            Salon d&apos;attente
          </span>
          <span
            data-testid="lobby-game-mode-badge"
            className="inline-flex items-center gap-1.5 rounded-full border border-zinc-700 bg-zinc-800 px-3 py-1 text-xs font-bold text-zinc-100"
          >
            {gameMode === 'undercover' ? (
              <>
                <EyeOff className="h-3.5 w-3.5" />
                <span>Undercover Manga</span>
              </>
            ) : (
              <>
                <Images className="h-3.5 w-3.5" />
                <span>Qui est-ce ?</span>
              </>
            )}
          </span>
        </div>

        {isHost && onSetGameMode && (
          <div className="mt-4 inline-flex rounded-xl border border-zinc-800 bg-zinc-950 p-1">
            <button
              type="button"
              onClick={() => onSetGameMode('qui-est-ce')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                gameMode === 'qui-est-ce'
                  ? 'bg-zinc-100 text-zinc-950'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Images className="h-3.5 w-3.5" />
              <span>Qui est-ce ?</span>
            </button>
            <button
              type="button"
              onClick={() => onSetGameMode('undercover')}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                gameMode === 'undercover'
                  ? 'bg-zinc-100 text-zinc-950'
                  : 'text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <EyeOff className="h-3.5 w-3.5" />
              <span>Undercover</span>
            </button>
          </div>
        )}

        {gameMode === 'undercover' && (
          <p className="mx-auto mt-3 max-w-lg text-xs text-zinc-400">
            105 paires manga avec images • 3 tours de parole (30s/pers.) • 1 min de débat après chaque tour • vote illimité à la fin.
          </p>
        )}

        <p className="mt-4 text-xs font-semibold uppercase tracking-widest text-zinc-400">
          Clé de la salle
        </p>
        <div
          data-testid="lobby-room-code"
          className="mt-1 font-mono text-4xl font-extrabold tracking-widest text-zinc-50 sm:text-5xl"
        >
          {roomCode}
        </div>

        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <button
            type="button"
            onClick={handleCopyCode}
            data-testid="copy-code-btn"
            className="inline-flex items-center gap-2 rounded-xl border border-zinc-700 bg-zinc-800 px-4 py-2.5 text-sm font-medium text-zinc-100 transition hover:border-zinc-600 hover:bg-zinc-700"
          >
            {copiedCode ? (
              <>
                <Check className="h-4 w-4 text-emerald-400" />
                <span className="text-emerald-300">Code copié !</span>
              </>
            ) : (
              <>
                <Copy className="h-4 w-4 text-zinc-300" />
                <span>Copier le code</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={handleCopyInviteLink}
            data-testid="copy-link-btn"
            className="inline-flex items-center gap-2 rounded-xl bg-zinc-100 px-4 py-2.5 text-sm font-semibold text-zinc-950 transition hover:bg-white"
          >
            {copiedLink ? (
              <>
                <Check className="h-4 w-4 text-emerald-700" />
                <span className="text-emerald-800">Lien copié !</span>
              </>
            ) : (
              <>
                <Link2 className="h-4 w-4 text-zinc-800" />
                <span>Copier le lien d&apos;invitation</span>
              </>
            )}
          </button>
        </div>
      </section>

      {/* Liste des joueurs */}
      <section className="rounded-3xl border border-zinc-800 bg-zinc-900/70 p-6 shadow-xl">
        <div className="mb-4 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Users className="h-5 w-5 text-zinc-300" />
            <h2 className="text-lg font-bold text-zinc-100">Joueurs connectés</h2>
          </div>
          <span
            data-testid="lobby-player-count"
            className="rounded-full border border-zinc-800 bg-zinc-950 px-3 py-1 text-xs font-semibold text-zinc-300"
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
                    ? 'border-zinc-500 bg-zinc-800/60'
                    : 'border-zinc-800 bg-zinc-950/60'
                }`}
              >
                <div className="flex items-center gap-3 overflow-hidden">
                  <div
                    className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-zinc-700 bg-gradient-to-br ${player.avatarColor} text-sm font-bold text-zinc-100 shadow-sm`}
                  >
                    {player.pseudo.charAt(0).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate font-semibold text-zinc-100">{player.pseudo}</span>
                      {player.isHost && (
                        <span
                          title="Hôte de la salle"
                          className="inline-flex items-center gap-1 rounded-md border border-amber-500/30 bg-amber-500/15 px-1.5 py-0.5 text-[11px] font-semibold text-amber-300"
                        >
                          <Crown className="h-3 w-3" />
                          Hôte
                        </span>
                      )}
                      {isSelf && (
                        <span className="rounded-md bg-zinc-200 px-1.5 py-0.5 text-[11px] font-bold text-zinc-950">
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
        <div className="mt-6 border-t border-zinc-800 pt-5">
          {isHost ? (
            <div className="flex flex-col items-center gap-3">
              <button
                type="button"
                disabled={!canStart}
                onClick={onStartGame}
                data-testid="start-game-btn"
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-zinc-100 px-6 py-3.5 text-base font-bold text-zinc-950 shadow-sm transition hover:bg-white disabled:cursor-not-allowed disabled:opacity-40 sm:w-auto sm:min-w-[260px]"
              >
                <Play className="h-5 w-5 fill-current" />
                <span>Lancer la partie</span>
              </button>
              {!canStart && (
                <p className="text-xs text-zinc-400">
                  En attente d&apos;au moins 2 joueurs pour démarrer la partie...
                </p>
              )}
            </div>
          ) : (
            <div className="flex items-center justify-center gap-2.5 rounded-xl border border-zinc-800 bg-zinc-950/60 px-4 py-3 text-sm text-zinc-300">
              <span className="h-2.5 w-2.5 rounded-full bg-zinc-300 animate-ping" />
              <span>En attente que l&apos;hôte lance la partie...</span>
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
