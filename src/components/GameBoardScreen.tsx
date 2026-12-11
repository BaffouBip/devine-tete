import { useState } from 'react';
import { Award, HelpCircle, Trophy } from 'lucide-react';
import type { PublicPlayerView } from '../types/game';
import { ImageLightbox } from './ImageLightbox';
import { NotesDrawer } from './NotesDrawer';
import { PlayerCard } from './PlayerCard';

interface GameBoardScreenProps {
  roomCode: string;
  roundNumber: number;
  viewerId: string;
  hostId: string;
  players: PublicPlayerView[];
  canViewerSurrender: boolean;
  canHostEndRound: boolean;
  onToggleFoundVote: (targetPlayerId: string) => void;
  onSurrenderCard: () => void;
  onEndRoundToResults: () => void;
}

export function GameBoardScreen({
  roomCode,
  roundNumber,
  viewerId,
  hostId,
  players,
  canViewerSurrender,
  canHostEndRound,
  onToggleFoundVote,
  onSurrenderCard,
  onEndRoundToResults,
}: GameBoardScreenProps) {
  const [zoomedCard, setZoomedCard] = useState<{
    imageDataUrl: string;
    pseudo: string;
    label?: string;
  } | null>(null);

  const isHost = viewerId === hostId;
  const connectedPlayers = players.filter((p) => p.connected);
  const resolvedCount = connectedPlayers.filter((p) => p.status !== 'guessing').length;

  // Place sa propre carte en premier, suivie des autres joueurs connectés puis déconnectés
  const sortedPlayers = [...players].sort((a, b) => {
    if (a.id === viewerId) return -1;
    if (b.id === viewerId) return 1;
    if (a.connected !== b.connected) return a.connected ? -1 : 1;
    return 0;
  });

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-6 px-4 py-6 pb-20 sm:px-6">
      {/* Bandeau d'état de la manche */}
      <section className="flex flex-col justify-between gap-4 rounded-3xl border border-white/10 bg-slate-900/70 p-4 shadow-lg backdrop-blur-xl sm:flex-row sm:items-center sm:px-6">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-cyan-500/15 text-cyan-300">
            <HelpCircle className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-base font-bold text-white sm:text-lg">
              À vous de deviner !
            </h1>
            <p className="text-xs text-slate-300 sm:text-sm">
              Posez des questions à voix haute. Cliquez sur{' '}
              <strong className="text-emerald-300">« Trouvé ! »</strong> quand un joueur devine sa
              carte (cliquez sur une image pour l&apos;agrandir).
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-slate-950/70 px-3.5 py-2 text-xs font-semibold text-slate-200">
            <Award className="h-4 w-4 text-amber-400" />
            <span>
              {resolvedCount} / {connectedPlayers.length} cartes trouvées
            </span>
          </div>

          {isHost && canHostEndRound && (
            <button
              type="button"
              onClick={onEndRoundToResults}
              data-testid="end-round-btn"
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 px-4 py-2 text-xs font-bold text-slate-950 shadow-lg shadow-amber-500/20 transition hover:from-amber-400 hover:to-orange-400"
            >
              <Trophy className="h-4 w-4" />
              <span>Clôturer la manche</span>
            </button>
          )}
        </div>
      </section>

      {/* Grille responsive des joueurs (2 à 5 colonnes selon la taille d'écran) */}
      <section
        data-testid="game-board-grid"
        className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4"
      >
        {sortedPlayers.map((player) => (
          <PlayerCard
            key={player.id}
            player={player}
            viewerId={viewerId}
            canViewerSurrender={canViewerSurrender && player.id === viewerId}
            onToggleFoundVote={onToggleFoundVote}
            onSurrenderCard={onSurrenderCard}
            onZoomImage={(imageDataUrl, pseudo, label) =>
              setZoomedCard({ imageDataUrl, pseudo, label })
            }
          />
        ))}
      </section>

      {/* Outil bonus local : Mes notes */}
      <NotesDrawer roomCode={roomCode} roundNumber={roundNumber} />

      {/* Lightbox plein écran */}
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
