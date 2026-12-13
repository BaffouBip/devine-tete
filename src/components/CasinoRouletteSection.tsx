import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRightLeft,
  Clock,
  Coins,
  RotateCcw,
  Trash2,
  Trophy,
} from 'lucide-react';
import {
  formatBetKeyFr,
  getPocketColor,
  ROULETTE_CHIPS,
  type RouletteChipValue,
} from '../game/rouletteRules';
import { ROULETTE_CANVAS_SIZE, RouletteWheelRenderer } from '../game/rouletteWheelCanvas';
import type {
  BlackjackActionKind,
  BlackjackState,
  MiniGameScoreEntry,
  RouletteState,
} from '../types/game';
import { soundEffects } from '../utils/soundEffects';
import { BlackjackTablePanel } from './BlackjackTablePanel';

interface CasinoRouletteSectionProps {
  rouletteState: RouletteState;
  blackjackState: BlackjackState;
  viewerId: string;
  casinoChips: number;
  miniGamePoints: number;
  onConvertPoints: (amount?: number) => void;
  onPlaceBet: (betKey: string, amount: number) => void;
  onClearBets: () => void;
  onRebet?: () => void;
  canRebet?: boolean;
  onPlaceBlackjackBet: (amount: number) => void;
  onClearBlackjackBet: () => void;
  onStartBlackjackNow: () => void;
  onBlackjackAction: (action: BlackjackActionKind) => void;
  roomLeaderboard: MiniGameScoreEntry[];
  inRoom: boolean;
}

const CHIP_STYLE: Record<RouletteChipValue, string> = {
  10: 'border-sky-200 bg-sky-600 text-white',
  25: 'border-emerald-200 bg-emerald-600 text-white',
  50: 'border-rose-200 bg-rose-600 text-white',
  100: 'border-zinc-200 bg-zinc-900 text-zinc-50',
  200: 'border-amber-200 bg-amber-500 text-zinc-950',
};

const TABLE_ROWS = [
  [3, 6, 9, 12, 15, 18, 21, 24, 27, 30, 33, 36],
  [2, 5, 8, 11, 14, 17, 20, 23, 26, 29, 32, 35],
  [1, 4, 7, 10, 13, 16, 19, 22, 25, 28, 31, 34],
] as const;

const COL_KEYS = ['COL_3', 'COL_2', 'COL_1'] as const;

function PocketPill({ num, large = false }: { num: number; large?: boolean }) {
  const color = getPocketColor(num);
  const colorCls =
    color === 'green'
      ? 'border-emerald-400/60 bg-emerald-700 text-white'
      : color === 'red'
        ? 'border-rose-400/60 bg-rose-700 text-white'
        : 'border-zinc-500 bg-zinc-900 text-zinc-100';

  return (
    <span
      className={`inline-flex items-center justify-center rounded-full border font-mono font-bold shadow-sm ${colorCls} ${
        large ? 'h-7 min-w-[2rem] px-2 text-xs' : 'h-5 min-w-[1.35rem] px-1 text-[10px]'
      }`}
    >
      {num}
    </span>
  );
}

interface CellBetInfo {
  total: number;
  mine: number;
  summary: string;
}

function formatChipAmount(val: number): string {
  if (val >= 1000) {
    const k = val / 1000;
    return Number.isInteger(k) ? `${k}k` : `${k.toFixed(1)}k`;
  }
  return String(val);
}

function getStackColorClass(total: number): string {
  if (total >= 200) return 'border-amber-200 bg-amber-500 text-zinc-950';
  if (total >= 100) return 'border-zinc-200 bg-zinc-900 text-white';
  if (total >= 50) return 'border-rose-200 bg-rose-600 text-white';
  if (total >= 25) return 'border-emerald-200 bg-emerald-600 text-white';
  return 'border-sky-200 bg-sky-600 text-white';
}

function ChipStack({ info }: { info: CellBetInfo | undefined }) {
  if (!info || info.total <= 0) return null;
  const colorCls = getStackColorClass(info.total);
  return (
    <span
      title={info.summary}
      className={`pointer-events-none absolute left-1/2 top-1/2 z-10 flex h-6 w-6 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-dashed font-mono text-[9px] font-black shadow-[0_3px_0_rgba(0,0,0,0.55)] ${colorCls} ${
        info.mine > 0 ? 'ring-2 ring-cyan-300 ring-offset-1 ring-offset-emerald-950' : ''
      }`}
    >
      {formatChipAmount(info.total)}
    </span>
  );
}

function WinningDolly() {
  return (
    <span
      data-testid="roulette-winning-dolly"
      title="Numéro gagnant"
      className="pointer-events-none absolute right-1 top-1 z-20 h-3.5 w-3.5 rounded-full border border-amber-100 bg-gradient-to-b from-amber-200 via-amber-400 to-amber-700 shadow-[0_2px_6px_rgba(0,0,0,0.8)] animate-bounce"
    />
  );
}

export function CasinoRouletteSection({
  rouletteState,
  blackjackState,
  viewerId,
  casinoChips,
  miniGamePoints,
  onConvertPoints,
  onPlaceBet,
  onClearBets,
  onRebet,
  canRebet = false,
  onPlaceBlackjackBet,
  onClearBlackjackBet,
  onStartBlackjackNow,
  onBlackjackAction,
  roomLeaderboard,
  inRoom,
}: CasinoRouletteSectionProps) {
  const [activeTab, setActiveTab] = useState<'roulette' | 'blackjack'>('roulette');
  const [selectedChip, setSelectedChip] = useState<RouletteChipValue>(25);
  const [remainingMs, setRemainingMs] = useState<number>(0);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const wheelRef = useRef<RouletteWheelRenderer | null>(null);

  useEffect(() => {
    if (activeTab !== 'roulette') return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const renderer = new RouletteWheelRenderer(canvas);
    wheelRef.current = renderer;
    renderer.syncState(
      rouletteState.roundId,
      rouletteState.phase,
      rouletteState.phaseEndsAt,
      rouletteState.winningNumber
    );
    return () => {
      renderer.destroy();
      wheelRef.current = null;
    };
  }, [activeTab]);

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
    const updateTimer = () => {
      setRemainingMs(Math.max(0, rouletteState.phaseEndsAt - Date.now()));
    };
    updateTimer();
    const id = window.setInterval(updateTimer, 200);
    return () => window.clearInterval(id);
  }, [rouletteState.phaseEndsAt]);

  const betInfoByKey = useMemo(() => {
    const grouped = new Map<
      string,
      { total: number; mine: number; entries: string[] }
    >();
    for (const bet of rouletteState.bets) {
      const curr = grouped.get(bet.betKey) ?? { total: 0, mine: 0, entries: [] };
      curr.total += bet.amount;
      if (bet.playerId === viewerId) {
        curr.mine += bet.amount;
      }
      curr.entries.push(`${bet.pseudo}: ${bet.amount}`);
      grouped.set(bet.betKey, curr);
    }
    const result = new Map<string, CellBetInfo>();
    for (const [k, v] of grouped.entries()) {
      result.set(k, {
        total: v.total,
        mine: v.mine,
        summary: v.entries.join(' • '),
      });
    }
    return result;
  }, [rouletteState.bets, viewerId]);

  const totalTableBet = useMemo(
    () => rouletteState.bets.reduce((sum, b) => sum + b.amount, 0),
    [rouletteState.bets]
  );

  const blackjackTableBet = useMemo(
    () => blackjackState.seats.reduce((sum, s) => sum + s.bet, 0),
    [blackjackState.seats]
  );

  const myTotalBet = useMemo(
    () =>
      rouletteState.bets
        .filter((b) => b.playerId === viewerId)
        .reduce((sum, b) => sum + b.amount, 0),
    [rouletteState.bets, viewerId]
  );

  const isBettingOpen = rouletteState.phase === 'BETTING' && remainingMs > 250;
  const remainingSec = Math.ceil(remainingMs / 1000);

  const handleCellClick = (betKey: string) => {
    if (!isBettingOpen) return;
    if (casinoChips < selectedChip) return;
    soundEffects.playChipPlace();
    onPlaceBet(betKey, selectedChip);
  };

  return (
    <section
      data-testid="casino-roulette-section"
      aria-label="Espace Casino en direct (Roulette et Blackjack)"
      className="mx-auto w-full max-w-7xl px-4 pb-20 pt-2 sm:px-6 lg:pr-16"
    >
      {/* Onglets en haut à gauche fidèles au croquis : Roulette | Blackjack */}
      <div className="flex items-end gap-1.5 pl-4">
        <button
          type="button"
          data-testid="casino-tab-roulette"
          onClick={() => setActiveTab('roulette')}
          className={`rounded-t-2xl border border-b-0 px-4 py-1.5 text-xs font-extrabold uppercase tracking-wider transition ${
            activeTab === 'roulette'
              ? 'border-amber-500/40 bg-[#0b1811] text-amber-200 shadow-[0_-2px_10px_rgba(245,158,11,0.12)]'
              : 'border-zinc-800 bg-zinc-950/70 text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200'
          }`}
        >
          🎡 Roulette
        </button>
        <button
          type="button"
          data-testid="casino-tab-blackjack"
          onClick={() => setActiveTab('blackjack')}
          className={`inline-flex items-center gap-1.5 rounded-t-2xl border border-b-0 px-4 py-1.5 text-xs font-extrabold uppercase tracking-wider transition ${
            activeTab === 'blackjack'
              ? 'border-amber-500/40 bg-[#0b1811] text-amber-200 shadow-[0_-2px_10px_rgba(245,158,11,0.12)]'
              : 'border-zinc-800 bg-zinc-950/70 text-zinc-400 hover:bg-zinc-900 hover:text-zinc-200'
          }`}
        >
          <span>🃏 Blackjack</span>
          {blackjackState.seats.some((s) => s.bet > 0) && (
            <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" />
          )}
        </button>
      </div>

      <div className="overflow-hidden rounded-3xl rounded-tl-xl border border-amber-500/30 bg-gradient-to-b from-[#0b1811] to-[#070b09] shadow-2xl">
        {/* Bandeau supérieur : titre, chrono, historique, mise totale, jetons & convertisseur */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-amber-500/20 bg-zinc-950/70 px-4 py-3 sm:px-5">
          {activeTab === 'roulette' ? (
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-full bg-emerald-400 animate-pulse" />
                <h2 className="text-xs font-extrabold uppercase tracking-widest text-amber-200 sm:text-sm">
                  Casino Roulette
                </h2>
                <span className="rounded-full border border-zinc-800 bg-zinc-900 px-2 py-0.5 font-mono text-[11px] font-semibold text-zinc-400">
                  Tour #{rouletteState.roundId}
                </span>
              </div>

              <span
                data-testid="roulette-countdown"
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-mono text-xs font-bold ${
                  rouletteState.phase === 'BETTING'
                    ? remainingSec <= 5
                      ? 'border-rose-500/50 bg-rose-500/20 text-rose-200 animate-pulse'
                      : 'border-emerald-500/45 bg-emerald-500/15 text-emerald-200'
                    : rouletteState.phase === 'SPINNING'
                      ? 'border-amber-400/50 bg-amber-500/20 text-amber-200'
                      : 'border-zinc-700 bg-zinc-900 text-zinc-100'
                }`}
              >
                <Clock className="h-3.5 w-3.5" />
                <span>
                  {rouletteState.phase === 'BETTING'
                    ? `${remainingSec}s pour miser`
                    : rouletteState.phase === 'SPINNING'
                      ? 'La roue tourne...'
                      : `Résultats (${remainingSec}s)`}
                </span>
              </span>

              {rouletteState.history.length > 0 && (
                <div className="hidden items-center gap-1 xl:flex">
                  {rouletteState.history.slice(0, 8).map((num, idx) => (
                    <PocketPill key={`${idx}_${num}`} num={num} />
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="flex items-center gap-2">
                <span className="h-2.5 w-2.5 rounded-full bg-emerald-400 animate-pulse" />
                <h2 className="text-xs font-extrabold uppercase tracking-widest text-amber-200 sm:text-sm">
                  Casino Blackjack
                </h2>
                <span className="rounded-full border border-zinc-800 bg-zinc-900 px-2 py-0.5 font-mono text-[11px] font-semibold text-zinc-400">
                  Main #{blackjackState.roundId}
                </span>
                <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-200">
                  {blackjackState.seats.length} place
                  {blackjackState.seats.length > 1 ? 's' : ''} active
                  {blackjackState.seats.length > 1 ? 's' : ''}
                </span>
              </div>
            </div>
          )}

          {/* Soldes & conversion points mini-jeux -> jetons */}
          <div className="flex flex-wrap items-center gap-2 sm:gap-3">
            <div className="rounded-xl border border-amber-500/25 bg-zinc-900/90 px-3 py-1 text-right">
              <div className="text-[9px] font-bold uppercase tracking-wider text-zinc-400">
                Mise table
              </div>
              <div className="font-mono text-xs font-extrabold text-amber-300">
                {activeTab === 'roulette' ? totalTableBet : blackjackTableBet} jetons
              </div>
            </div>

            <div className="rounded-xl border border-emerald-500/30 bg-emerald-950/40 px-3 py-1 text-right">
              <div className="text-[9px] font-bold uppercase tracking-wider text-emerald-300/80">
                Tes jetons
              </div>
              <div
                data-testid="casino-chips-balance"
                className="flex items-center gap-1 font-mono text-xs font-extrabold text-emerald-200"
              >
                <Coins className="h-3 w-3 text-amber-300" />
                <span>{casinoChips}</span>
              </div>
            </div>

            <div className="flex items-center gap-2 rounded-xl border border-zinc-800 bg-zinc-900/90 px-2.5 py-1">
              <div className="text-right">
                <div className="text-[9px] font-bold uppercase tracking-wider text-zinc-400">
                  Pts mini-jeux
                </div>
                <div
                  data-testid="minigame-points-balance"
                  className="font-mono text-xs font-bold text-zinc-100"
                >
                  {miniGamePoints} pts
                </div>
              </div>
              <button
                type="button"
                disabled={miniGamePoints <= 0}
                onClick={() => onConvertPoints()}
                data-testid="convert-points-btn"
                title="Convertir tes points mini-jeux en jetons (1 pt = 1 jeton)"
                className="inline-flex items-center gap-1 rounded-lg bg-amber-400 px-2.5 py-1.5 text-[11px] font-bold text-zinc-950 transition hover:bg-amber-300 disabled:cursor-not-allowed disabled:bg-zinc-800 disabled:text-zinc-500"
              >
                <ArrowRightLeft className="h-3 w-3" />
                <span>Convertir</span>
              </button>
            </div>
          </div>
        </div>

        {activeTab === 'blackjack' ? (
          <BlackjackTablePanel
            blackjackState={blackjackState}
            viewerId={viewerId}
            casinoChips={casinoChips}
            onPlaceBet={onPlaceBlackjackBet}
            onClearBet={onClearBlackjackBet}
            onStartNow={onStartBlackjackNow}
            onAction={onBlackjackAction}
          />
        ) : (
          <>
            {/* Corps principal fidèle au croquis : Roue à gauche + Grand Tapis Vert Robrun à droite */}
            <div className="flex flex-col items-center gap-5 p-4 sm:p-5 lg:flex-row lg:items-center">
          {/* Roue Européenne à gauche */}
          <div className="flex shrink-0 flex-col items-center justify-center rounded-2xl border border-amber-500/25 bg-[#09140e] p-3 shadow-inner">
            <canvas
              ref={canvasRef}
              data-testid="roulette-wheel-canvas"
              style={{ width: `${ROULETTE_CANVAS_SIZE}px`, height: `${ROULETTE_CANVAS_SIZE}px` }}
              className="block select-none"
            />
            <span className="mt-1.5 text-[10px] font-semibold uppercase tracking-wider text-amber-200/70">
              {rouletteState.phase === 'BETTING'
                ? 'Faites vos jeux'
                : rouletteState.phase === 'SPINNING'
                  ? 'Rien ne va plus !'
                  : rouletteState.winningNumber !== null
                    ? `Numéro ${rouletteState.winningNumber}`
                    : 'Résultat'}
            </span>
          </div>

          {/* Tapis vert horizontal style Robrun à droite */}
          <div className="w-full min-w-0 flex-1 overflow-x-auto">
            <div
              data-testid="roulette-bet-table"
              className="relative min-w-[640px] select-none rounded-2xl border-2 border-[#d4af37]/70 bg-gradient-to-br from-[#1b6439] via-[#134c2b] to-[#0b331c] p-2.5 shadow-[inset_0_0_40px_rgba(0,0,0,0.45)]"
            >
              {/* Grille principale : 0 (col 1, 3 lignes) + 12x3 numéros + 3 colonnes 2 à 1 */}
              <div
                className="grid gap-0"
                style={{ gridTemplateColumns: '44px repeat(12, minmax(0, 1fr)) 46px' }}
              >
                {/* Case 0 verticale sur les 3 lignes */}
                {(() => {
                  const info0 = betInfoByKey.get('NUM_0');
                  const isWin0 =
                    rouletteState.phase === 'RESULT' && rouletteState.winningNumber === 0;
                  return (
                    <button
                      type="button"
                      disabled={!isBettingOpen || casinoChips < selectedChip}
                      data-testid="bet-cell-NUM_0"
                      onClick={() => handleCellClick('NUM_0')}
                      className={`relative row-span-3 flex items-center justify-center rounded-l-xl border border-[#d4af37]/55 bg-emerald-700/60 font-mono text-base font-extrabold text-amber-100 transition hover:bg-emerald-600/70 disabled:cursor-not-allowed ${
                        isWin0 ? 'ring-2 ring-inset ring-amber-300' : ''
                      }`}
                    >
                      <span>0</span>
                      <ChipStack info={info0} />
                      {isWin0 && <WinningDolly />}
                    </button>
                  );
                })()}

                {/* 3 lignes x 12 colonnes de numéros */}
                {TABLE_ROWS.map((rowNums, rowIdx) => (
                  <div key={rowIdx} className="contents">
                    {rowNums.map((num) => {
                      const betKey = `NUM_${num}`;
                      const info = betInfoByKey.get(betKey);
                      const isRed = getPocketColor(num) === 'red';
                      const isWin =
                        rouletteState.phase === 'RESULT' &&
                        rouletteState.winningNumber === num;

                      return (
                        <button
                          key={betKey}
                          type="button"
                          disabled={!isBettingOpen || casinoChips < selectedChip}
                          data-testid={`bet-cell-${betKey}`}
                          onClick={() => handleCellClick(betKey)}
                          className={`relative flex h-11 items-center justify-center border border-[#d4af37]/50 transition hover:bg-white/10 disabled:cursor-not-allowed ${
                            isWin ? 'bg-amber-400/25 ring-2 ring-inset ring-amber-300' : ''
                          }`}
                        >
                          <span
                            className={`flex h-8 w-[84%] items-center justify-center rounded-full font-mono text-xs font-extrabold shadow-inner ${
                              isRed
                                ? 'bg-[#b91c1c] text-white'
                                : 'bg-[#18181b] text-zinc-100'
                            }`}
                          >
                            {num}
                          </span>
                          <ChipStack info={info} />
                          {isWin && <WinningDolly />}
                        </button>
                      );
                    })}

                    {/* Case 2 à 1 en fin de ligne */}
                    {(() => {
                      const colKey = COL_KEYS[rowIdx];
                      const colInfo = betInfoByKey.get(colKey);
                      return (
                        <button
                          type="button"
                          disabled={!isBettingOpen || casinoChips < selectedChip}
                          data-testid={`bet-cell-${colKey}`}
                          onClick={() => handleCellClick(colKey)}
                          className={`relative flex h-11 items-center justify-center border border-[#d4af37]/50 text-[11px] font-extrabold text-amber-100 transition hover:bg-white/10 disabled:cursor-not-allowed ${
                            rowIdx === 0 ? 'rounded-tr-xl' : rowIdx === 2 ? 'rounded-br-xl' : ''
                          }`}
                        >
                          <span>2 à 1</span>
                          <ChipStack info={colInfo} />
                        </button>
                      );
                    })()}
                  </div>
                ))}

                {/* Ligne 4 : 3 Douzaines alignées sous les 12 colonnes de numéros */}
                <div aria-hidden="true" />
                {(['DOZEN_1', 'DOZEN_2', 'DOZEN_3'] as const).map((dzKey, i) => {
                  const dzInfo = betInfoByKey.get(dzKey);
                  const dzLabel = i === 0 ? '1ère 12' : i === 1 ? '2ème 12' : '3ème 12';
                  return (
                    <button
                      key={dzKey}
                      type="button"
                      disabled={!isBettingOpen || casinoChips < selectedChip}
                      data-testid={`bet-cell-${dzKey}`}
                      onClick={() => handleCellClick(dzKey)}
                      className="relative col-span-4 flex h-9 items-center justify-center border border-[#d4af37]/50 text-xs font-extrabold tracking-wide text-amber-100 transition hover:bg-white/10 disabled:cursor-not-allowed"
                    >
                      <span>{dzLabel}</span>
                      <ChipStack info={dzInfo} />
                    </button>
                  );
                })}
                <div aria-hidden="true" />

                {/* Ligne 5 : 1-18, PAIR, ROUGE, NOIR, IMPAIR, 19-36 */}
                <div aria-hidden="true" />
                {(
                  [
                    { key: 'LOW', label: '1 - 18', kind: 'text' },
                    { key: 'EVEN', label: 'Pair', kind: 'text' },
                    { key: 'RED', label: 'Rouge', kind: 'red' },
                    { key: 'BLACK', label: 'Noir', kind: 'black' },
                    { key: 'ODD', label: 'Impair', kind: 'text' },
                    { key: 'HIGH', label: '19 - 36', kind: 'text' },
                  ] as const
                ).map((cell, idx) => {
                  const cInfo = betInfoByKey.get(cell.key);
                  return (
                    <button
                      key={cell.key}
                      type="button"
                      disabled={!isBettingOpen || casinoChips < selectedChip}
                      data-testid={`bet-cell-${cell.key}`}
                      onClick={() => handleCellClick(cell.key)}
                      aria-label={cell.label}
                      className={`relative col-span-2 flex h-10 items-center justify-center border border-[#d4af37]/50 text-xs font-extrabold tracking-wide text-amber-100 transition hover:bg-white/10 disabled:cursor-not-allowed ${
                        idx === 0 ? 'rounded-bl-xl' : idx === 5 ? 'rounded-br-xl' : ''
                      }`}
                    >
                      {cell.kind === 'red' ? (
                        <span className="flex items-center gap-1.5">
                          <span className="h-4 w-5 rotate-45 rounded-sm border border-amber-200/70 bg-[#b91c1c] shadow" />
                        </span>
                      ) : cell.kind === 'black' ? (
                        <span className="flex items-center gap-1.5">
                          <span className="h-4 w-5 rotate-45 rounded-sm border border-amber-200/70 bg-[#18181b] shadow" />
                        </span>
                      ) : (
                        <span>{cell.label}</span>
                      )}
                      <ChipStack info={cInfo} />
                    </button>
                  );
                })}
                <div aria-hidden="true" />
              </div>

              {/* Bandeau translucide GAGNANTS au milieu du tapis comme dans Robrun */}
              {rouletteState.phase === 'RESULT' && rouletteState.winningNumber !== null && (
                <div
                  data-testid="roulette-result-banner"
                  className="pointer-events-none absolute inset-x-0 top-1/2 z-30 flex -translate-y-1/2 flex-col items-center justify-center border-y border-amber-400/50 bg-zinc-950/80 px-4 py-3 text-center backdrop-blur-[3px]"
                >
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-black uppercase tracking-[0.2em] text-zinc-100">
                      Gagnants
                    </span>
                    <PocketPill num={rouletteState.winningNumber} large />
                  </div>

                  {rouletteState.results.length === 0 ? (
                    <p className="mt-1 text-xs text-zinc-300">Aucune mise sur ce tour</p>
                  ) : (
                    <div className="mt-1.5 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-xs">
                      {rouletteState.results.map((res) => (
                        <span
                          key={res.playerId}
                          className={
                            res.totalWon > 0
                              ? 'font-bold text-amber-300'
                              : 'text-zinc-400'
                          }
                        >
                          {res.pseudo} —{' '}
                          {res.totalWon > 0
                            ? `+${res.totalWon} jetons`
                            : `-${res.totalBet} jetons`}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Barre inférieure : Jetons 10-25-50-100-200, Annuler/Remiser, Mises en direct & Classement */}
        <div className="flex flex-col gap-3 border-t border-amber-500/20 bg-zinc-950/75 px-4 py-3 sm:px-5 lg:flex-row lg:items-center lg:justify-between">
          {/* Jetons & actions */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="mr-1 text-[10px] font-bold uppercase tracking-wider text-zinc-400">
              Jetons :
            </span>
            {ROULETTE_CHIPS.map((chip) => {
              const selected = selectedChip === chip;
              const canAfford = casinoChips >= chip;
              return (
                <button
                  key={chip}
                  type="button"
                  data-testid={`chip-btn-${chip}`}
                  onClick={() => setSelectedChip(chip)}
                  className={`flex h-9 w-9 items-center justify-center rounded-full border-2 border-dashed text-[11px] font-extrabold shadow transition ${CHIP_STYLE[chip]} ${
                    selected
                      ? 'scale-110 ring-2 ring-white ring-offset-1 ring-offset-zinc-950'
                      : 'opacity-75 hover:opacity-100'
                  } ${!canAfford ? 'grayscale opacity-40' : ''}`}
                  title={`Jeton ${chip}`}
                >
                  {chip}
                </button>
              );
            })}

            {myTotalBet > 0 && isBettingOpen && (
              <button
                type="button"
                onClick={onClearBets}
                data-testid="roulette-clear-bets-btn"
                className="ml-1 inline-flex items-center gap-1 rounded-xl border border-zinc-700 bg-zinc-900 px-3 py-1.5 text-xs font-semibold text-zinc-200 transition hover:border-rose-500/40 hover:text-rose-200"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>Annuler</span>
              </button>
            )}

            {canRebet && myTotalBet === 0 && isBettingOpen && onRebet && (
              <button
                type="button"
                onClick={onRebet}
                data-testid="roulette-rebet-btn"
                className="ml-1 inline-flex items-center gap-1 rounded-xl border border-amber-400/40 bg-amber-400/15 px-3 py-1.5 text-xs font-semibold text-amber-200 transition hover:bg-amber-400/25"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                <span>Remiser</span>
              </button>
            )}
          </div>

          {/* Flux live des jetons posés & classement Casino */}
          <div className="flex flex-1 flex-wrap items-center justify-between gap-3 lg:justify-end">
            <div
              data-testid="roulette-live-bets"
              className="flex flex-wrap items-center gap-1.5 text-xs"
            >
              <span className="text-[10px] font-bold uppercase tracking-wider text-zinc-500">
                En direct :
              </span>
              {rouletteState.bets.length === 0 ? (
                <span className="text-[11px] text-zinc-500">
                  Clique sur le tapis pour poser un jeton
                </span>
              ) : (
                rouletteState.bets.slice(0, 6).map((bet, idx) => (
                  <span
                    key={`${bet.playerId}_${bet.betKey}_${idx}`}
                    className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] ${
                      bet.playerId === viewerId
                        ? 'border-amber-400/50 bg-amber-400/15 font-semibold text-amber-200'
                        : 'border-zinc-700 bg-zinc-900 text-zinc-200'
                    }`}
                  >
                    <span className="max-w-[70px] truncate">{bet.pseudo}</span>
                    <span className="font-mono font-bold text-amber-300">{bet.amount}</span>
                    <span className="text-zinc-400">→ {formatBetKeyFr(bet.betKey)}</span>
                  </span>
                ))
              )}
            </div>

            {inRoom && roomLeaderboard.length > 0 && (
              <div
                data-testid="minigame-leaderboard-roulette"
                className="flex items-center gap-1.5 rounded-full border border-zinc-800 bg-zinc-900/90 px-2.5 py-1 text-[11px]"
              >
                <Trophy className="h-3.5 w-3.5 text-amber-300" />
                {roomLeaderboard.slice(0, 3).map((entry, idx) => (
                  <span key={entry.playerId} className="inline-flex items-center gap-1 text-zinc-200">
                    <span>{idx === 0 ? '🥇' : idx === 1 ? '🥈' : '🥉'}</span>
                    <span className="max-w-[68px] truncate font-medium">{entry.pseudo}</span>
                    <span className="font-mono font-bold text-amber-300">{entry.bestScore}</span>
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>
          </>
        )}
      </div>
    </section>
  );
}
