import { useState } from 'react';
import { Maximize2, RotateCcw, Sparkles, Trophy, UserCheck } from 'lucide-react';
import type { PublicPlayerView } from '../types/game';
import { ImageLightbox } from './ImageLightbox';

interface ResultsScreenProps {
  roundNumber: number;
  viewerId: string;
  hostId: string;
  players: PublicPlayerView[];
  onStartNewRound: () => void;
}

function getRankBadge(rank: number | null, status: PublicPlayerView['status']): string {
  if (status === 'found' && rank !== null) {
    if (rank === 1) return '🥇 1er';
    if (rank === 2) return '🥈 2ème';
    if (rank === 3) return '🥉 3ème';
    return `🏅 ${rank}ème`;
  }
  if (status === 'surrendered') return '🏳️ Abandon';
  return '⏳ Non trouvée';
}

export function ResultsScreen({
  roundNumber,
  viewerId,
  hostId,
  players,
  onStartNewRound,
}: ResultsScreenProps) {
  const [zoomedCard, setZoomedCard] = useState<{
    imageDataUrl: string;
    pseudo: string;
    label?: string;
  } | null>(null);

  const isHost = viewerId === hostId;

  const rankedPlayers = [...players].sort((a, b) => {
    if (a.foundRank !== null && b.foundRank !== null) {
      return a.foundRank - b.foundRank;
    }
    if (a.foundRank !== null) return -1;
    if (b.foundRank !== null) return 1;
    if (a.status === 'surrendered' && b.status !== 'surrendered') return -1;
    if (b.status === 'surrendered' && a.status !== 'surrendered') return 1;
    return 0;
  });

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-8 px-4 py-8 sm:px-6">
      {/* Bannière Podium */}
      <section className="rounded-3xl border border-amber-400/30 bg-gradient-to-br from-slate-900/90 via-violet-950/35 to-slate-900/90 p-6 text-center shadow-2xl backdrop-blur-xl sm:p-8">
        <div className="mx-auto mb-3 flex h-14 w-14 items-center justify-center rounded-2xl bg-amber-500/20 text-amber-300 shadow-lg shadow-amber-500/15">
          <Trophy className="h-8 w-8" />
        </div>
        <h1 className="text-2xl font-extrabold text-white sm:text-3xl">
          Fin de la manche {roundNumber} — Récapitulatif
        </h1>
        <p className="mt-1.5 text-sm text-slate-300">
          Voici le classement et la révélation des auteurs de chaque carte !
        </p>

        <div className="mt-6 flex justify-center">
          {isHost ? (
            <button
              type="button"
              onClick={onStartNewRound}
              data-testid="new-round-btn"
              className="inline-flex items-center gap-2 rounded-2xl bg-gradient-to-r from-violet-600 via-cyan-600 to-emerald-600 px-7 py-3.5 text-base font-bold text-white shadow-xl shadow-cyan-500/20 transition hover:scale-[1.02] hover:brightness-110"
            >
              <RotateCcw className="h-5 w-5" />
              <span>Nouvelle manche</span>
            </button>
          ) : (
            <div className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-white/5 px-4 py-2.5 text-sm text-slate-300">
              <Sparkles className="h-4 w-4 text-violet-300 animate-pulse" />
              <span>En attente que l&apos;hôte lance une nouvelle manche...</span>
            </div>
          )}
        </div>
      </section>

      {/* Galerie complète avec mention "Proposée par [Pseudo]" */}
      <section data-testid="results-gallery" className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
        {rankedPlayers.map((player) => {
          const isSelf = player.id === viewerId;
          return (
            <article
              key={player.id}
              data-testid={`result-card-${player.pseudo}`}
              className={`flex flex-col overflow-hidden rounded-3xl border p-4 shadow-xl backdrop-blur-xl ${
                player.foundRank === 1
                  ? 'border-amber-400/50 bg-slate-900/80 ring-1 ring-amber-400/25'
                  : 'border-white/10 bg-slate-900/70'
              }`}
            >
              <div className="mb-3 flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2.5">
                  <div
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br ${player.avatarColor} text-sm font-bold text-white`}
                  >
                    {player.pseudo.charAt(0).toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate font-bold text-white">{player.pseudo}</span>
                      {isSelf && (
                        <span className="rounded bg-violet-500/25 px-1.5 py-0.5 text-[10px] font-bold text-violet-200">
                          Toi
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <span className="shrink-0 rounded-full border border-white/15 bg-white/5 px-3 py-1 text-xs font-bold text-amber-200">
                  {getRankBadge(player.foundRank, player.status)}
                </span>
              </div>

              {player.card ? (
                <div className="flex flex-1 flex-col overflow-hidden rounded-2xl border border-white/10 bg-slate-950/80">
                  <button
                    type="button"
                    onClick={() =>
                      setZoomedCard({
                        imageDataUrl: player.card!.imageDataUrl,
                        pseudo: player.pseudo,
                        label: player.card!.label,
                      })
                    }
                    className="group relative flex h-52 items-center justify-center overflow-hidden p-2"
                  >
                    <img
                      src={player.card.imageDataUrl}
                      alt={`Carte de ${player.pseudo}`}
                      className="max-h-full max-w-full rounded-lg object-contain transition duration-300 group-hover:scale-105"
                    />
                    <span className="absolute right-2 top-2 rounded-lg bg-slate-900/85 p-1.5 text-slate-200 opacity-75 group-hover:opacity-100">
                      <Maximize2 className="h-3.5 w-3.5" />
                    </span>
                  </button>

                  {player.card.label && (
                    <div className="border-t border-white/10 bg-slate-900/90 px-3 py-1.5 text-center text-xs font-semibold text-cyan-200">
                      {player.card.label}
                    </div>
                  )}

                  {player.card.proposedByPseudo && (
                    <div
                      data-testid={`proposed-by-${player.pseudo}`}
                      className="flex items-center justify-center gap-1.5 border-t border-white/10 bg-violet-500/10 px-3 py-2 text-xs font-medium text-violet-200"
                    >
                      <UserCheck className="h-3.5 w-3.5 text-violet-300" />
                      <span>
                        Proposée par{' '}
                        <strong className="text-white">{player.card.proposedByPseudo}</strong>
                      </span>
                    </div>
                  )}
                </div>
              ) : (
                <div className="flex h-52 items-center justify-center rounded-2xl border border-white/10 bg-slate-950/60 text-xs text-slate-500">
                  Aucune carte attribuée
                </div>
              )}
            </article>
          );
        })}
      </section>

      {zoomedCard && (
        <ImageLightbox
          imageDataUrl={zoomedCard.imageDataUrl}
          pseudo={zoomedCard.pseudo}
          label={zoomedCard.label}
          onClose={() => setZoomedCard(null)}
        />
      )}
    </div>
  );
}
