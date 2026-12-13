import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRightLeft, ChevronDown, ChevronUp, Clock, Coins, Trash2 } from 'lucide-react';
import {
  formatBetKeyFr,
  getPocketColor,
  ROULETTE_CHIPS,
  type RouletteChipValue,
} from '../game/rouletteRules';
import { ROULETTE_CANVAS_SIZE, RouletteWheelRenderer } from '../game/rouletteWheelCanvas';
import type { MiniGameScoreEntry, RouletteState } from '../types/game';
import { soundEffects } from '../utils/soundEffects';
import { MiniGameDrawerShell } from './MiniGameDrawerShell';

interface RouletteDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  rouletteState: RouletteState;
  viewerId: string;
  casinoChips: number;
  miniGamePoints: number;
  onConvertPoints: (amount?: number) => void;
  onPlaceBet: (betKey: string, amount: number) => void;
  onClearBets: () => void;
  roomLeaderboard: MiniGameScoreEntry[];
  inRoom: boolean;
}

const CHIP_STYLE: Record<RouletteChipValue, string> = {
  10: 'border-sky-300/70 bg-sky-600 text-white',
  25: 'border-emerald-300/70 bg-emerald-600 text-white',
  50: 'border-rose-300/70 bg-rose-600 text-white',
  100: 'border-zinc-300/80 bg-zinc-900 text-zinc-50',
  200: 'border-amber-300/80 bg-amber-500 text-zinc-950',
};

const OUTSIDE_BETS: Array<{ key: string; label: string; mult: string; toneClass: string }> = [
  {
    key: 'RED',
    label: 'Rouge',
    mult: '×2',
    toneClass: 'border-rose-500/40 bg-rose-950/55 hover:bg-rose-900/65 text-rose-100',
  },
  {
    key: 'BLACK',
    label: 'Noir',
    mult: '×2',
    toneClass: 'border-zinc-600 bg-zinc-900 hover:bg-zinc-800 text-zinc-100',
  },
  {
    key: 'EVEN',
    label: 'Pair',
    mult: '×2',
    toneClass: 'border-zinc-700 bg-zinc-900/80 hover:bg-zinc-800 text-zinc-100',
  },
  {
    key: 'ODD',
    label: 'Impair',
    mult: '×2',
    toneClass: 'border-zinc-700 bg-zinc-900/80 hover:bg-zinc-800 text-zinc-100',
  },
  {
    key: 'LOW',
    label: '1 – 18',
    mult: '×2',
    toneClass: 'border-zinc-700 bg-zinc-900/80 hover:bg-zinc-800 text-zinc-100',
  },
  {
    key: 'HIGH',
    label: '19 – 36',
    mult: '×2',
    toneClass: 'border-zinc-700 bg-zinc-900/80 hover:bg-zinc-800 text-zinc-100',
  },
  {
    key: 'DOZEN_1',
    label: '1ère 12',
    mult: '×3',
    toneClass: 'border-emerald-500/30 bg-emerald-950/35 hover:bg-emerald-900/45 text-emerald-100',
  },
  {
    key: 'DOZEN_2',
    label: '2ème 12',
    mult: '×3',
    toneClass: 'border-emerald-500/30 bg-emerald-950/35 hover:bg-emerald-900/45 text-emerald-100',
  },
  {
    key: 'DOZEN_3',
    label: '3ème 12',
    mult: '×3',
    toneClass: 'border-emerald-500/30 bg-emerald-950/35 hover:bg-emerald-900/45 text-emerald-100',
  },
];

function PocketPill({ num, large = false }: { num: number; large?: boolean }) {
  const color = getPocketColor(num);
  const colorCls =
    color === 'green'
      ? 'border-emerald-400/50 bg-emerald-700 text-white'
      : color === 'red'
        ? 'border-rose-400/50 bg-rose-700 text-white'
        : 'border-zinc-600 bg-zinc-900 text-zinc-100';

  return (
    <span
      className={`inline-flex items-center justify-center rounded-md border font-mono font-bold ${colorCls} ${
        large ? 'h-7 min-w-[2rem] px-2 text-sm' : 'h-5 min-w-[1.35rem] px-1 text-[10px]'
      }`}
    >
      {num}
    </span>
  );
}

export function RouletteDrawer({
  isOpen,
  onClose,
  rouletteState,
  viewerId,
  casinoChips,
  miniGamePoints,
  onConvertPoints,
  onPlaceBet,
  onClearBets,
  roomLeaderboard,
  inRoom,
}: RouletteDrawerProps) {
  const [isLarge, setIsLarge] = useState(false);
  const [selectedChip, setSelectedChip] = useState<RouletteChipValue>(25);
  const [showNumbersGrid, setShowNumbersGrid] = useState(false);
  const [remainingMs, setRemainingMs] = useState<number>(0);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const wheelRef = useRef<RouletteWheelRenderer | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const canvas = canvasRef.current;
    if (!canvas) return;

    const renderer = new RouletteWheelRenderer(canvas);
    wheelRef.current = renderer;

    return () => {
      renderer.destroy();
      wheelRef.current = null;
    };
  }, [isOpen]);

  useEffect(() => {
    wheelRef.current?.syncState(
      rouletteState.roundId,
      rouletteState.phase,
      rouletteState.phaseEndsAt,
      rouletteState.winningNumber
    );
  }, [
    rouletteState.roundId,
    rouletteState.phase,
    rouletteState.phaseEndsAt,
    rouletteState.winningNumber,
  ]);

  useEffect(() => {
    if (!isOpen) return;
    const updateTimer = () => {
      setRemainingMs(Math.max(0, rouletteState.phaseEndsAt - Date.now()));
    };
    updateTimer();
    const id = window.setInterval(updateTimer, 200);
    return () => window.clearInterval(id);
  }, [isOpen, rouletteState.phaseEndsAt]);

  const betTotalsByKey = useMemo(() => {
    const map = new Map<string, { total: number; mine: number }>();
    for (const bet of rouletteState.bets) {
      const entry = map.get(bet.betKey) ?? { total: 0, mine: 0 };
      entry.total += bet.amount;
      if (bet.playerId === viewerId) {
        entry.mine += bet.amount;
      }
      map.set(bet.betKey, entry);
    }
    return map;
  }, [rouletteState.bets, viewerId]);

  const myTotalBet = useMemo(
    () =>
      rouletteState.bets
        .filter((b) => b.playerId === viewerId)
        .reduce((acc, b) => acc + b.amount, 0),
    [rouletteState.bets, viewerId]
  );

  if (!isOpen) return null;

  const isBettingOpen = rouletteState.phase === 'BETTING' && remainingMs > 250;
  const remainingSec = Math.ceil(remainingMs / 1000);

  const handleBetClick = (betKey: string) => {
    if (!isBettingOpen) return;
    if (casinoChips < selectedChip) return;
    soundEffects.playChipPlace();
    onPlaceBet(betKey, selectedChip);
  };

  const phaseBadgeText =
    rouletteState.phase === 'BETTING'
      ? `Mises ${remainingSec}s`
      : rouletteState.phase === 'SPINNING'
        ? 'Roue en cours...'
        : rouletteState.winningNumber !== null
          ? `Tirage : ${rouletteState.winningNumber}`
          : 'Résultats';

  const widthClass = isLarge ? 'w-[440px]' : 'w-[356px] sm:w-[374px]';

  return (
    <MiniGameDrawerShell
      gameId="roulette"
      title="Roulette Casino"
      badgeText={phaseBadgeText}
      badgeTestId="roulette-phase-badge"
      subtitleLeft={
        <div className="inline-flex items-center gap-1.5 text-amber-300">
          <Coins className="h-3.5 w-3.5" />
          <span>{casinoChips} jetons</span>
        </div>
      }
      personalBest={casinoChips}
      isLarge={isLarge}
      onToggleLarge={() => setIsLarge((prev) => !prev)}
      onClose={onClose}
      roomLeaderboard={roomLeaderboard}
      viewerId={viewerId}
      inRoom={inRoom}
      controlsHint="Boucle 25s"
      emptyLeaderboardText="Gagne des jetons à la roulette pour apparaître ici !"
      panelTestId="roulette-drawer-panel"
      closeTestId="roulette-close-btn"
      customWidthClass={widthClass}
    >
      <div className="flex flex-col gap-2.5">
        {/* Convertisseur Points Mini-Jeux -> Jetons Casino */}
        <div className="flex items-center justify-between gap-2 rounded-xl border border-zinc-800 bg-zinc-900/90 px-3 py-2">
          <div className="min-w-0">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
              Points mini-jeux
            </div>
            <div data-testid="minigame-points-balance" className="text-xs font-bold text-zinc-100">
              {miniGamePoints} pts <span className="font-normal text-zinc-400">(1 pt = 1 jeton)</span>
            </div>
          </div>

          <button
            type="button"
            disabled={miniGamePoints <= 0}
            onClick={() => onConvertPoints()}
            data-testid="convert-points-btn"
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg bg-amber-400 px-2.5 py-1.5 text-[11px] font-bold text-zinc-950 transition hover:bg-amber-300 disabled:cursor-not-allowed disabled:bg-zinc-800 disabled:text-zinc-500"
          >
            <ArrowRightLeft className="h-3 w-3" />
            <span>Convertir</span>
          </button>
        </div>

        {/* Historique des derniers tirages */}
        {rouletteState.history.length > 0 && (
          <div className="flex items-center gap-1 overflow-x-auto rounded-xl border border-zinc-800/80 bg-zinc-900/50 px-2.5 py-1.5">
            <span className="mr-1 shrink-0 text-[10px] font-semibold uppercase text-zinc-500">
              Derniers :
            </span>
            {rouletteState.history.map((num, idx) => (
              <PocketPill key={`${idx}_${num}`} num={num} />
            ))}
          </div>
        )}

        {/* Roue animée + État du tour */}
        <div className="relative flex flex-col items-center rounded-2xl border border-emerald-500/20 bg-gradient-to-b from-emerald-950/35 to-zinc-950 p-2.5">
          <div className="mb-1.5 flex w-full items-center justify-between text-xs">
            <span className="font-semibold text-zinc-300">Tour #{rouletteState.roundId}</span>
            <span
              data-testid="roulette-countdown"
              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-bold ${
                rouletteState.phase === 'BETTING'
                  ? remainingSec <= 5
                    ? 'border-rose-500/50 bg-rose-500/20 text-rose-200 animate-pulse'
                    : 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200'
                  : rouletteState.phase === 'SPINNING'
                    ? 'border-amber-400/50 bg-amber-500/15 text-amber-200'
                    : 'border-zinc-700 bg-zinc-900 text-zinc-200'
              }`}
            >
              <Clock className="h-3 w-3" />
              <span>
                {rouletteState.phase === 'BETTING'
                  ? `${remainingSec}s pour miser`
                  : rouletteState.phase === 'SPINNING'
                    ? 'Rien ne va plus !'
                    : `Prochain tour ${remainingSec}s`}
              </span>
            </span>
          </div>

          <canvas
            ref={canvasRef}
            data-testid="roulette-wheel-canvas"
            style={{ width: `${ROULETTE_CANVAS_SIZE}px`, height: `${ROULETTE_CANVAS_SIZE}px` }}
            className="block select-none"
          />

          {/* Annonce des résultats en fin de rotation */}
          {rouletteState.phase === 'RESULT' && rouletteState.winningNumber !== null && (
            <div
              data-testid="roulette-result-banner"
              className="mt-2 w-full rounded-xl border border-amber-400/35 bg-zinc-900/95 p-2.5 text-center shadow-lg"
            >
              <div className="flex items-center justify-center gap-2 text-xs font-bold text-zinc-100">
                <span>Numéro gagnant :</span>
                <PocketPill num={rouletteState.winningNumber} large />
              </div>

              {rouletteState.results.length === 0 ? (
                <p className="mt-1 text-[11px] text-zinc-400">
                  Aucune mise placée sur ce tour.
                </p>
              ) : (
                <div className="mt-2 flex flex-col gap-1 text-[11px]">
                  {rouletteState.results.map((res) => (
                    <div
                      key={res.playerId}
                      className="flex items-center justify-between rounded-lg bg-zinc-950/80 px-2.5 py-1"
                    >
                      <span className="truncate font-semibold text-zinc-200">{res.pseudo}</span>
                      <span
                        className={`font-mono font-bold ${
                          res.totalWon > 0 ? 'text-emerald-400' : 'text-zinc-500'
                        }`}
                      >
                        {res.totalWon > 0
                          ? `+${res.totalWon} jetons`
                          : `-${res.totalBet} jetons`}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Sélecteur de jetons 10 - 25 - 50 - 100 - 200 */}
        <div className="flex items-center justify-between gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900/80 p-2">
          <div className="flex items-center gap-1.5">
            {ROULETTE_CHIPS.map((chip) => {
              const selected = selectedChip === chip;
              const canAfford = casinoChips >= chip;
              return (
                <button
                  key={chip}
                  type="button"
                  data-testid={`chip-btn-${chip}`}
                  onClick={() => setSelectedChip(chip)}
                  className={`flex h-8 w-8 items-center justify-center rounded-full border-2 border-dashed text-[10px] font-extrabold shadow transition sm:h-9 sm:w-9 sm:text-[11px] ${CHIP_STYLE[chip]} ${
                    selected
                      ? 'scale-110 ring-2 ring-white ring-offset-1 ring-offset-zinc-950'
                      : 'opacity-75 hover:opacity-100'
                  } ${!canAfford ? 'grayscale opacity-45' : ''}`}
                  title={`Jeton ${chip}`}
                >
                  {chip}
                </button>
              );
            })}
          </div>

          {myTotalBet > 0 && isBettingOpen && (
            <button
              type="button"
              onClick={onClearBets}
              data-testid="roulette-clear-bets-btn"
              title="Annuler mes mises de ce tour"
              className="inline-flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-950 px-2 py-1 text-[10px] font-semibold text-zinc-300 transition hover:border-rose-500/40 hover:text-rose-200"
            >
              <Trash2 className="h-3 w-3" />
              <span>Annuler</span>
            </button>
          )}
        </div>

        {/* Tapis de mise interactif avec affichage en direct des jetons posés */}
        <div
          data-testid="roulette-bet-table"
          className="flex flex-col gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900/70 p-2"
        >
          {/* Bouton 0 Vert plein */}
          {(() => {
            const info0 = betTotalsByKey.get('NUM_0');
            return (
              <button
                type="button"
                disabled={!isBettingOpen || casinoChips < selectedChip}
                data-testid="bet-cell-NUM_0"
                onClick={() => handleBetClick('NUM_0')}
                className="flex items-center justify-between rounded-lg border border-emerald-500/40 bg-emerald-950/60 px-3 py-1.5 text-xs font-bold text-emerald-100 transition hover:bg-emerald-900/70 disabled:cursor-not-allowed disabled:opacity-55"
              >
                <span>0 Vert (×36)</span>
                {info0 && info0.total > 0 && (
                  <span className="rounded-full bg-amber-400 px-2 py-0.5 font-mono text-[10px] font-extrabold text-zinc-950">
                    {info0.total}
                    {info0.mine > 0 ? ` (Toi: ${info0.mine})` : ''}
                  </span>
                )}
              </button>
            );
          })()}

          {/* Mises extérieures Rouge/Noir, Pair/Impair, 1-18/19-36, Douzaines */}
          <div className="grid grid-cols-2 gap-1.5">
            {OUTSIDE_BETS.slice(0, 6).map((cell) => {
              const info = betTotalsByKey.get(cell.key);
              return (
                <button
                  key={cell.key}
                  type="button"
                  disabled={!isBettingOpen || casinoChips < selectedChip}
                  data-testid={`bet-cell-${cell.key}`}
                  onClick={() => handleBetClick(cell.key)}
                  className={`flex items-center justify-between gap-1 rounded-lg border px-2.5 py-2 text-xs font-bold transition disabled:cursor-not-allowed disabled:opacity-55 ${cell.toneClass}`}
                >
                  <span>
                    {cell.label} <span className="text-[10px] opacity-70">{cell.mult}</span>
                  </span>
                  {info && info.total > 0 && (
                    <span
                      data-testid={`bet-badge-${cell.key}`}
                      className="rounded-full bg-amber-400 px-1.5 py-0.5 font-mono text-[10px] font-extrabold text-zinc-950"
                    >
                      {info.total}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-3 gap-1.5">
            {OUTSIDE_BETS.slice(6).map((cell) => {
              const info = betTotalsByKey.get(cell.key);
              return (
                <button
                  key={cell.key}
                  type="button"
                  disabled={!isBettingOpen || casinoChips < selectedChip}
                  data-testid={`bet-cell-${cell.key}`}
                  onClick={() => handleBetClick(cell.key)}
                  className={`flex flex-col items-center justify-center rounded-lg border px-1.5 py-1.5 text-[11px] font-bold transition disabled:cursor-not-allowed disabled:opacity-55 ${cell.toneClass}`}
                >
                  <span>
                    {cell.label} <span className="text-[9px] opacity-75">{cell.mult}</span>
                  </span>
                  {info && info.total > 0 && (
                    <span className="mt-0.5 rounded-full bg-amber-400 px-1.5 py-0.2 font-mono text-[9px] font-extrabold text-zinc-950">
                      {info.total}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Tiroir dépliable des 36 numéros pleins */}
          <button
            type="button"
            onClick={() => setShowNumbersGrid((prev) => !prev)}
            className="mt-0.5 flex items-center justify-center gap-1 rounded-lg border border-zinc-800 bg-zinc-950/70 py-1 text-[11px] font-semibold text-zinc-300 transition hover:border-zinc-700 hover:text-white"
          >
            {showNumbersGrid ? (
              <ChevronUp className="h-3.5 w-3.5" />
            ) : (
              <ChevronDown className="h-3.5 w-3.5" />
            )}
            <span>Numéros pleins 1–36 (×36)</span>
          </button>

          {showNumbersGrid && (
            <div className="grid grid-cols-6 gap-1 pt-1">
              {Array.from({ length: 36 }, (_, idx) => idx + 1).map((num) => {
                const key = `NUM_${num}`;
                const info = betTotalsByKey.get(key);
                const isRed = getPocketColor(num) === 'red';
                return (
                  <button
                    key={key}
                    type="button"
                    disabled={!isBettingOpen || casinoChips < selectedChip}
                    data-testid={`bet-cell-${key}`}
                    onClick={() => handleBetClick(key)}
                    className={`relative flex h-8 items-center justify-center rounded-md border font-mono text-xs font-bold transition disabled:cursor-not-allowed disabled:opacity-50 ${
                      isRed
                        ? 'border-rose-500/40 bg-rose-950/60 text-rose-100 hover:bg-rose-900'
                        : 'border-zinc-700 bg-zinc-900 text-zinc-100 hover:bg-zinc-800'
                    }`}
                  >
                    <span>{num}</span>
                    {info && info.total > 0 && (
                      <span className="absolute -right-1 -top-1 rounded-full bg-amber-400 px-1 text-[8px] font-extrabold text-zinc-950">
                        {info.total}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Flux en direct des jetons posés par tous les joueurs */}
        <div
          data-testid="roulette-live-bets"
          className="rounded-xl border border-zinc-800 bg-zinc-900/50 p-2"
        >
          <div className="mb-1 flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
            <span>Mises en direct</span>
            <span>{rouletteState.bets.length} mise(s)</span>
          </div>

          {rouletteState.bets.length === 0 ? (
            <p className="text-[11px] text-zinc-500">
              Pose un jeton sur le tapis pour lancer les mises !
            </p>
          ) : (
            <div className="flex max-h-20 flex-wrap gap-1 overflow-y-auto">
              {rouletteState.bets.map((bet, idx) => (
                <span
                  key={`${bet.playerId}_${bet.betKey}_${idx}`}
                  className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] ${
                    bet.playerId === viewerId
                      ? 'border-amber-400/50 bg-amber-400/15 font-semibold text-amber-200'
                      : 'border-zinc-700 bg-zinc-900 text-zinc-200'
                  }`}
                >
                  <span className="max-w-[72px] truncate">{bet.pseudo}</span>
                  <span className="font-mono font-bold text-amber-300">{bet.amount}</span>
                  <span className="text-zinc-400">→ {formatBetKeyFr(bet.betKey)}</span>
                </span>
              ))}
            </div>
          )}
        </div>
      </div>
    </MiniGameDrawerShell>
  );
}
