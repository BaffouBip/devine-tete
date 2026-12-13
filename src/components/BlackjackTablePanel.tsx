import { useEffect, useState } from 'react';
import { Clock, Play, RotateCcw, Shield, Spade, Trash2 } from 'lucide-react';
import { ROULETTE_CHIPS, type RouletteChipValue } from '../game/rouletteRules';
import type {
  BlackjackActionKind,
  BlackjackState,
  CardSuit,
  PlayingCard,
} from '../types/game';
import { soundEffects } from '../utils/soundEffects';

interface BlackjackTablePanelProps {
  blackjackState: BlackjackState;
  viewerId: string;
  casinoChips: number;
  onPlaceBet: (amount: number) => void;
  onClearBet: () => void;
  onStartNow: () => void;
  onAction: (action: BlackjackActionKind) => void;
}

const CHIP_STYLE: Record<RouletteChipValue, string> = {
  10: 'border-sky-200 bg-sky-600 text-white',
  25: 'border-emerald-200 bg-emerald-600 text-white',
  50: 'border-rose-200 bg-rose-600 text-white',
  100: 'border-zinc-200 bg-zinc-900 text-zinc-50',
  200: 'border-amber-200 bg-amber-500 text-zinc-950',
};

function suitSymbol(suit: CardSuit): string {
  switch (suit) {
    case 'hearts':
      return '♥';
    case 'diamonds':
      return '♦';
    case 'clubs':
      return '♣';
    case 'spades':
      return '♠';
  }
}

function CardView({ card }: { card: PlayingCard }) {
  if (card.hidden) {
    return (
      <div className="flex h-14 w-10 items-center justify-center rounded-lg border border-amber-300/50 bg-gradient-to-br from-zinc-800 to-zinc-950 text-xs font-black text-amber-300/80 shadow-md">
        ?
      </div>
    );
  }

  const isRed = card.suit === 'hearts' || card.suit === 'diamonds';
  const symbol = suitSymbol(card.suit);

  return (
    <div
      className={`flex h-14 w-10 flex-col justify-between rounded-lg border border-zinc-300 bg-zinc-50 p-1 font-mono leading-none shadow-md ${
        isRed ? 'text-rose-600' : 'text-zinc-900'
      }`}
    >
      <span className="text-[10px] font-black">{card.rank}</span>
      <span className="self-center text-sm">{symbol}</span>
      <span className="self-end text-[10px] font-black">{card.rank}</span>
    </div>
  );
}

export function BlackjackTablePanel({
  blackjackState,
  viewerId,
  casinoChips,
  onPlaceBet,
  onClearBet,
  onStartNow,
  onAction,
}: BlackjackTablePanelProps) {
  const [selectedChip, setSelectedChip] = useState<RouletteChipValue>(25);
  const [remainingSec, setRemainingSec] = useState<number>(0);

  useEffect(() => {
    if (blackjackState.phaseEndsAt === null) {
      setRemainingSec(0);
      return;
    }
    const update = () => {
      setRemainingSec(
        Math.max(0, Math.ceil(((blackjackState.phaseEndsAt ?? 0) - Date.now()) / 1000))
      );
    };
    update();
    const id = window.setInterval(update, 200);
    return () => window.clearInterval(id);
  }, [blackjackState.phaseEndsAt, blackjackState.phase]);

  const mySeat = blackjackState.seats.find((s) => s.playerId === viewerId);
  const isMyTurn =
    blackjackState.phase === 'PLAYER_TURNS' &&
    blackjackState.activeTurnPlayerId === viewerId &&
    mySeat?.status === 'playing';
  const canBet = blackjackState.phase === 'BETTING' && casinoChips >= selectedChip;
  const anyBetPlaced = blackjackState.seats.some((s) => s.bet > 0);
  const canDouble =
    isMyTurn &&
    mySeat !== undefined &&
    mySeat.cards.length === 2 &&
    !mySeat.doubled &&
    casinoChips >= mySeat.bet;

  // Ajuste dynamiquement le nombre de colonnes de sièges selon le nombre de joueurs actifs
  const seatCount = blackjackState.seats.length;
  const gridColsClass =
    seatCount <= 1
      ? 'grid-cols-1 max-w-sm mx-auto'
      : seatCount === 2
        ? 'grid-cols-1 sm:grid-cols-2'
        : seatCount === 3
          ? 'grid-cols-1 sm:grid-cols-3'
          : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4';

  return (
    <div data-testid="blackjack-table-panel" className="flex flex-col">
      <div className="p-4 sm:p-5">
        {/* Tapis vert casino Blackjack */}
        <div className="relative flex flex-col gap-5 rounded-2xl border-2 border-[#d4af37]/70 bg-gradient-to-br from-[#1b6439] via-[#134c2b] to-[#0b331c] p-4 shadow-[inset_0_0_40px_rgba(0,0,0,0.45)]">
          {/* Statut & Croupier en haut du tapis */}
          <div className="flex flex-col items-center gap-2">
            <div className="flex flex-wrap items-center justify-center gap-2 text-xs">
              <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/40 bg-zinc-950/70 px-3 py-0.5 font-bold text-amber-200">
                <Spade className="h-3 w-3" />
                <span>Croupier</span>
                {blackjackState.dealerCards.length > 0 && (
                  <span className="ml-1 font-mono text-white">
                    ({blackjackState.dealerTotal})
                  </span>
                )}
              </span>

              {blackjackState.phaseEndsAt !== null && (
                <span
                  data-testid="bj-countdown"
                  className="inline-flex items-center gap-1 rounded-full border border-emerald-400/40 bg-zinc-950/75 px-2.5 py-0.5 font-mono text-[11px] font-bold text-emerald-200"
                >
                  <Clock className="h-3 w-3" />
                  <span>
                    {blackjackState.phase === 'BETTING'
                      ? `Départ ${remainingSec}s`
                      : blackjackState.phase === 'PLAYER_TURNS'
                        ? `Tour ${remainingSec}s`
                        : `${remainingSec}s`}
                  </span>
                </span>
              )}
            </div>

            {blackjackState.dealerCards.length > 0 ? (
              <div className="flex flex-wrap items-center justify-center gap-1.5">
                {blackjackState.dealerCards.map((card, i) => (
                  <CardView key={i} card={card} />
                ))}
              </div>
            ) : (
              <div className="flex h-14 items-center justify-center rounded-xl border border-dashed border-amber-300/30 px-5 text-xs text-amber-100/75">
                Posez vos jetons pour lancer la distribution !
              </div>
            )}
          </div>

          {/* Sièges dynamiques pour TOUS les joueurs actifs de la partie */}
          <div className={`grid gap-3 ${gridColsClass}`}>
            {blackjackState.seats.map((seat) => {
              const isSelf = seat.playerId === viewerId;
              const isTurn =
                blackjackState.phase === 'PLAYER_TURNS' &&
                blackjackState.activeTurnPlayerId === seat.playerId;

              return (
                <article
                  key={seat.playerId}
                  data-testid="bj-seat-card"
                  className={`flex flex-col items-center gap-2 rounded-2xl border p-3 transition ${
                    isTurn
                      ? 'border-amber-300 bg-zinc-950/75 ring-2 ring-amber-300/45 shadow-lg'
                      : isSelf
                        ? 'border-amber-400/45 bg-zinc-950/55'
                        : 'border-[#d4af37]/35 bg-zinc-950/45'
                  }`}
                >
                  <div className="flex w-full items-center justify-between gap-1.5 text-xs">
                    <span className="truncate font-bold text-zinc-100">
                      {seat.pseudo}
                      {isSelf && (
                        <span className="ml-1 rounded bg-zinc-800 px-1 py-0.5 text-[9px] text-zinc-300">
                          Toi
                        </span>
                      )}
                    </span>

                    {seat.bet > 0 ? (
                      <span className="rounded-full bg-amber-400 px-2 py-0.5 font-mono text-[10px] font-black text-zinc-950">
                        {seat.bet} jetons
                      </span>
                    ) : (
                      <span className="text-[10px] text-zinc-400">Sans mise</span>
                    )}
                  </div>

                  {/* Cartes du siège */}
                  {seat.cards.length > 0 ? (
                    <div className="flex flex-wrap items-center justify-center gap-1">
                      {seat.cards.map((card, cIdx) => (
                        <CardView key={cIdx} card={card} />
                      ))}
                    </div>
                  ) : (
                    <div className="flex h-14 w-full items-center justify-center rounded-lg border border-dashed border-white/15 text-[10px] text-zinc-300/70">
                      {seat.bet > 0 ? 'Prêt' : 'En attente'}
                    </div>
                  )}

                  {/* Total & statut */}
                  <div className="flex w-full items-center justify-between text-[11px]">
                    <span className="font-mono font-bold text-zinc-200">
                      {seat.cards.length > 0 ? `Total : ${seat.total}` : 'Place ouverte'}
                    </span>

                    {seat.outcome ? (
                      <span
                        className={`rounded-full px-2 py-0.5 font-bold ${
                          seat.outcome === 'blackjack' || seat.outcome === 'win'
                            ? 'bg-emerald-500/20 text-emerald-300'
                            : seat.outcome === 'push'
                              ? 'bg-zinc-700/70 text-zinc-200'
                              : 'bg-rose-500/20 text-rose-300'
                        }`}
                      >
                        {seat.outcome === 'blackjack'
                          ? `BLACKJACK +${seat.payout}`
                          : seat.outcome === 'win'
                            ? `Gagné +${seat.payout}`
                            : seat.outcome === 'push'
                              ? `Égalité +${seat.payout}`
                              : `Perdu`}
                      </span>
                    ) : (
                      <span className="text-[10px] font-semibold text-amber-200/90">
                        {seat.status === 'blackjack'
                          ? 'BLACKJACK !'
                          : seat.status === 'busted'
                            ? 'Sauté (>21)'
                            : seat.status === 'stood'
                              ? 'Reste'
                              : isTurn
                                ? 'À jouer...'
                                : ''}
                      </span>
                    )}
                  </div>
                </article>
              );
            })}
          </div>

          {/* Bandeau translucide GAGNANTS en fin de main */}
          {blackjackState.phase === 'RESULT' && (
            <div
              data-testid="bj-result-banner"
              className="pointer-events-none rounded-xl border border-amber-400/45 bg-zinc-950/85 px-4 py-2 text-center text-xs font-bold text-amber-200 backdrop-blur-sm"
            >
              {blackjackState.announcement ?? 'Fin de la main'}
            </div>
          )}
        </div>
      </div>

      {/* Contrôles bas : Jetons & Miser/Distribuer OU Tirer/Rester/Doubler */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 border-t border-amber-500/20 bg-zinc-950/75 px-4 py-3 sm:px-5">
        {blackjackState.phase === 'BETTING' ? (
          <>
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 text-[10px] font-bold uppercase tracking-wider text-zinc-400">
                Jetons :
              </span>
              {ROULETTE_CHIPS.map((chip) => {
                const selected = selectedChip === chip;
                const affordable = casinoChips >= chip;
                return (
                  <button
                    key={chip}
                    type="button"
                    data-testid={`bj-chip-btn-${chip}`}
                    onClick={() => setSelectedChip(chip)}
                    className={`flex h-9 w-9 items-center justify-center rounded-full border-2 border-dashed text-[11px] font-extrabold shadow transition ${CHIP_STYLE[chip]} ${
                      selected
                        ? 'scale-110 ring-2 ring-white ring-offset-1 ring-offset-zinc-950'
                        : 'opacity-75 hover:opacity-100'
                    } ${!affordable ? 'grayscale opacity-40' : ''}`}
                  >
                    {chip}
                  </button>
                );
              })}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={!canBet}
                data-testid="bj-bet-btn"
                onClick={() => {
                  soundEffects.playChipPlace();
                  onPlaceBet(selectedChip);
                }}
                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-3.5 py-2 text-xs font-bold text-zinc-950 transition hover:bg-amber-300 disabled:cursor-not-allowed disabled:bg-zinc-800 disabled:text-zinc-500"
              >
                <span>Miser +{selectedChip}</span>
              </button>

              {mySeat && mySeat.bet > 0 && (
                <button
                  type="button"
                  onClick={onClearBet}
                  data-testid="bj-clear-bet-btn"
                  className="inline-flex items-center gap-1 rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-2 text-xs font-semibold text-zinc-200 hover:border-rose-500/40 hover:text-rose-200"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>Annuler</span>
                </button>
              )}

              {anyBetPlaced && (mySeat?.bet ?? 0) > 0 && (
                <button
                  type="button"
                  onClick={onStartNow}
                  data-testid="bj-deal-btn"
                  className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-400 px-3.5 py-2 text-xs font-bold text-zinc-950 transition hover:bg-emerald-300"
                >
                  <Play className="h-3.5 w-3.5" />
                  <span>Distribuer</span>
                </button>
              )}
            </div>
          </>
        ) : isMyTurn ? (
          <div className="flex w-full flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold text-amber-200">
              C&apos;est ton tour ({mySeat?.total} pts) — Choisis ton action :
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  soundEffects.playChipPlace();
                  onAction('hit');
                }}
                data-testid="bj-hit-btn"
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-400 px-4 py-2 text-xs font-bold text-zinc-950 transition hover:bg-emerald-300"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Tirer</span>
              </button>
              <button
                type="button"
                onClick={() => onAction('stand')}
                data-testid="bj-stand-btn"
                className="inline-flex items-center gap-1.5 rounded-xl bg-zinc-100 px-4 py-2 text-xs font-bold text-zinc-950 transition hover:bg-white"
              >
                <Shield className="h-3.5 w-3.5" />
                <span>Rester</span>
              </button>
              <button
                type="button"
                disabled={!canDouble}
                onClick={() => {
                  soundEffects.playChipPlace();
                  onAction('double');
                }}
                data-testid="bj-double-btn"
                className="inline-flex items-center gap-1.5 rounded-xl border border-amber-400/50 bg-amber-400/20 px-3.5 py-2 text-xs font-bold text-amber-200 transition hover:bg-amber-400/30 disabled:cursor-not-allowed disabled:opacity-40"
              >
                <span>Doubler (×2)</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="flex w-full items-center justify-between text-xs text-zinc-400">
            <span>
              {blackjackState.phase === 'PLAYER_TURNS'
                ? 'Tour des autres joueurs en cours...'
                : blackjackState.phase === 'DEALER_TURN'
                  ? 'Le croupier joue sa main...'
                  : 'Nouvelle donne imminente...'}
            </span>
            <span className="font-mono text-[11px] text-zinc-500">
              {blackjackState.seats.length} joueur(s) à table
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
