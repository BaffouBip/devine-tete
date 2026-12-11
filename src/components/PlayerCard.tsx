import { useEffect, useState } from 'react';
import { Check, Crown, Flag, HelpCircle, Maximize2, WifiOff } from 'lucide-react';
import type { PublicPlayerView } from '../types/game';

interface PlayerCardProps {
  player: PublicPlayerView;
  viewerId: string;
  canViewerSurrender: boolean;
  onToggleFoundVote: (targetPlayerId: string) => void;
  onSurrenderCard: () => void;
  onZoomImage: (imageDataUrl: string, pseudo: string, label?: string) => void;
}

function getRankBadge(rank: number): string {
  if (rank === 1) return '🥇 1er';
  if (rank === 2) return '🥈 2ème';
  if (rank === 3) return '🥉 3ème';
  return `🏅 ${rank}ème`;
}

export function PlayerCard({
  player,
  viewerId,
  canViewerSurrender,
  onToggleFoundVote,
  onSurrenderCard,
  onZoomImage,
}: PlayerCardProps) {
  const isOwnCard = player.id === viewerId;
  const isResolved = player.status === 'found' || player.status === 'surrendered';
  const hasViewerVoted = player.foundVotes.includes(viewerId);
  const voteCount = player.foundVotes.length;

  // Animation 3D : part toujours du dos (0deg) tant que `player.card` est null,
  // puis déclenche le retournement fluide (180deg) lorsque la carte devient disponible.
  const [isFlipped, setIsFlipped] = useState<boolean>(false);
  const [confirmSurrender, setConfirmSurrender] = useState<boolean>(false);

  useEffect(() => {
    if (!isOwnCard) return;

    if (!player.card || player.status === 'guessing') {
      setIsFlipped(false);
      return;
    }

    let raf2 = 0;
    const raf1 = window.requestAnimationFrame(() => {
      raf2 = window.requestAnimationFrame(() => {
        setIsFlipped(true);
      });
    });

    return () => {
      window.cancelAnimationFrame(raf1);
      if (raf2) window.cancelAnimationFrame(raf2);
    };
  }, [isOwnCard, player.card, player.status]);

  useEffect(() => {
    if (!canViewerSurrender) {
      setConfirmSurrender(false);
    }
  }, [canViewerSurrender]);

  return (
    <article
      data-testid={isOwnCard ? 'own-player-card' : `player-card-${player.pseudo}`}
      className={`flex flex-col rounded-3xl border p-4 shadow-xl transition ${
        isOwnCard
          ? 'border-zinc-500/60 bg-zinc-900/90 ring-1 ring-white/10'
          : isResolved
            ? 'border-emerald-500/35 bg-zinc-900/80'
            : 'border-zinc-800 bg-zinc-900/70'
      } ${!player.connected ? 'opacity-65' : ''}`}
    >
      {/* En-tête du joueur */}
      <div className="mb-3 flex items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2.5">
          <div
            className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-zinc-700 bg-gradient-to-br ${player.avatarColor} text-sm font-bold text-zinc-100 shadow-sm`}
          >
            {player.pseudo.charAt(0).toUpperCase()}
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <span className="truncate text-sm font-bold text-zinc-100">{player.pseudo}</span>
              {player.isHost && (
                <Crown className="h-3.5 w-3.5 shrink-0 text-amber-400" aria-label="Hôte" />
              )}
              {isOwnCard && (
                <span className="shrink-0 rounded-md bg-zinc-100 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-zinc-950">
                  Toi
                </span>
              )}
            </div>
            {!player.connected && (
              <span className="inline-flex items-center gap-1 text-[11px] text-rose-300">
                <WifiOff className="h-3 w-3" />
                Déconnecté
              </span>
            )}
          </div>
        </div>

        {/* Badge de classement ou statut */}
        {player.status === 'found' && player.foundRank !== null && (
          <span
            data-testid={isOwnCard ? 'own-rank-badge' : `rank-badge-${player.pseudo}`}
            className="shrink-0 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 text-xs font-bold text-emerald-200"
          >
            {getRankBadge(player.foundRank)}
          </span>
        )}
        {player.status === 'surrendered' && (
          <span className="shrink-0 rounded-full border border-amber-500/40 bg-amber-500/15 px-2.5 py-1 text-xs font-semibold text-amber-200">
            Révélée
          </span>
        )}
      </div>

      {/* Zone Carte (3D pour sa propre carte, face ouverte pour les autres) */}
      {isOwnCard ? (
        <div className="perspective-1000 relative h-52 w-full sm:h-56">
          <div
            className={`transform-style-3d relative h-full w-full ${
              isFlipped ? 'rotate-y-180' : ''
            }`}
          >
            {/* Dos de carte mystère (0deg) */}
            <div
              style={{ transform: 'rotateY(0deg)' }}
              className="backface-hidden absolute inset-0 flex flex-col items-center justify-center overflow-hidden rounded-2xl border border-zinc-700 bg-gradient-to-b from-zinc-900 to-black p-4 text-center shadow-inner"
            >
              <div className="mb-2 flex h-16 w-16 items-center justify-center rounded-2xl border border-zinc-700 bg-zinc-900 shadow-sm">
                <HelpCircle className="h-8 w-8 text-zinc-200" />
              </div>
              <p className="text-sm font-bold text-zinc-100">Qui suis-je ?</p>
              <p className="mt-1 text-xs text-zinc-400">
                Pose tes questions aux autres joueurs !
              </p>
            </div>

            {/* Face révélée (180deg) — STRICTEMENT NON MONTÉE dans le DOM tant que player.card === null */}
            {player.card && (
              <div
                style={{ transform: 'rotateY(180deg)' }}
                className="backface-hidden absolute inset-0 flex flex-col overflow-hidden rounded-2xl border border-emerald-500/40 bg-zinc-950"
              >
                <button
                  type="button"
                  onClick={() =>
                    onZoomImage(player.card!.imageDataUrl, player.pseudo, player.card!.label)
                  }
                  className="group relative flex flex-1 items-center justify-center overflow-hidden bg-zinc-950 p-2"
                >
                  <img
                    src={player.card.imageDataUrl}
                    alt={`Votre carte révélée (${player.pseudo})`}
                    className="max-h-full max-w-full rounded-lg object-contain transition duration-300 group-hover:scale-105"
                  />
                  <span className="absolute right-2 top-2 rounded-lg bg-zinc-900/90 p-1.5 text-zinc-200 opacity-0 transition group-hover:opacity-100">
                    <Maximize2 className="h-3.5 w-3.5" />
                  </span>
                </button>
                {player.card.label && (
                  <div className="border-t border-zinc-800 bg-zinc-900 px-3 py-1.5 text-center text-xs font-semibold text-zinc-200">
                    {player.card.label}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      ) : (
        /* Cartes des autres joueurs : toujours face ouverte */
        <div className="flex h-52 w-full flex-col overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-950 sm:h-56">
          {player.card ? (
            <>
              <button
                type="button"
                onClick={() =>
                  onZoomImage(player.card!.imageDataUrl, player.pseudo, player.card!.label)
                }
                title="Cliquer pour agrandir"
                className="group relative flex flex-1 items-center justify-center overflow-hidden bg-zinc-950 p-2"
              >
                <img
                  src={player.card.imageDataUrl}
                  alt={`Carte de ${player.pseudo}`}
                  className="max-h-full max-w-full rounded-lg object-contain transition duration-300 group-hover:scale-[1.03]"
                />
                <span className="absolute right-2 top-2 rounded-lg bg-zinc-900/90 p-1.5 text-zinc-200 opacity-75 transition group-hover:opacity-100">
                  <Maximize2 className="h-3.5 w-3.5" />
                </span>
              </button>
              {player.card.label && (
                <div className="border-t border-zinc-800 bg-zinc-900 px-3 py-1.5 text-center text-xs font-semibold text-zinc-200">
                  {player.card.label}
                </div>
              )}
            </>
          ) : (
            <div className="flex flex-1 items-center justify-center text-xs text-zinc-500">
              Carte indisponible
            </div>
          )}
        </div>
      )}

      {/* Pied de carte : Votes & Interactions */}
      <div className="mt-3.5 flex flex-col gap-2.5">
        {player.status === 'guessing' && player.connected && (
          <>
            {/* Pastilles et compteur de validation */}
            <div className="flex items-center justify-between text-xs">
              <span
                data-testid={`vote-count-${player.id}`}
                className="font-medium text-zinc-300"
              >
                {voteCount} / {player.requiredVotes} ont validé
              </span>
              <div className="flex items-center gap-1">
                {Array.from({ length: player.requiredVotes }).map((_, idx) => (
                  <span
                    key={idx}
                    className={`h-2.5 w-2.5 rounded-full transition-all ${
                      idx < voteCount ? 'bg-emerald-400' : 'bg-zinc-700'
                    }`}
                  />
                ))}
              </div>
            </div>

            {/* Bouton "Trouvé !" uniquement pour les cartes des AUTRES joueurs */}
            {!isOwnCard && (
              <button
                type="button"
                onClick={() => onToggleFoundVote(player.id)}
                data-testid={`vote-btn-${player.pseudo}`}
                className={`flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-sm font-bold transition active:scale-[0.98] ${
                  hasViewerVoted
                    ? 'border border-emerald-500/40 bg-emerald-500/15 text-emerald-200 hover:bg-emerald-500/25'
                    : 'bg-zinc-100 text-zinc-950 shadow-sm hover:bg-white'
                }`}
              >
                <Check className="h-4 w-4" />
                <span>{hasViewerVoted ? 'Validé ✓ (annuler)' : 'Trouvé !'}</span>
              </button>
            )}

            {/* Bouton Abandonner uniquement pour le dernier joueur restant sur sa propre carte */}
            {isOwnCard && canViewerSurrender && (
              <div className="pt-1">
                {!confirmSurrender ? (
                  <button
                    type="button"
                    onClick={() => setConfirmSurrender(true)}
                    data-testid="surrender-btn"
                    className="flex w-full items-center justify-center gap-2 rounded-xl border border-amber-500/35 bg-amber-500/15 px-4 py-2.5 text-xs font-semibold text-amber-200 transition hover:bg-amber-500/25"
                  >
                    <Flag className="h-3.5 w-3.5" />
                    <span>Abandonner / Révéler ma carte</span>
                  </button>
                ) : (
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={onSurrenderCard}
                      data-testid="confirm-surrender-btn"
                      className="flex-1 rounded-xl bg-amber-500 px-3 py-2 text-xs font-bold text-zinc-950 hover:bg-amber-400"
                    >
                      Confirmer
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmSurrender(false)}
                      className="rounded-xl border border-zinc-700 bg-zinc-800 px-3 py-2 text-xs font-medium text-zinc-300 hover:bg-zinc-700"
                    >
                      Annuler
                    </button>
                  </div>
                )}
              </div>
            )}
          </>
        )}

        {player.status === 'found' && (
          <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/10 py-2 text-center text-xs font-semibold text-emerald-300">
            Carte trouvée !
          </div>
        )}

        {player.status === 'surrendered' && (
          <div className="rounded-xl border border-amber-500/25 bg-amber-500/10 py-2 text-center text-xs font-semibold text-amber-300">
            Carte révélée par abandon
          </div>
        )}
      </div>
    </article>
  );
}
