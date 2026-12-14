import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Coins, Info, Loader2, PartyPopper } from 'lucide-react';
import { AdminPanel } from './components/AdminPanel';
import { AimTrainerDrawer } from './components/AimTrainerDrawer';
import { AxoTetrisDrawer } from './components/AxoTetrisDrawer';
import { ChatDrawer } from './components/ChatDrawer';
import { DodgeArenaDrawer } from './components/DodgeArenaDrawer';
import { FlappyAxolotlDrawer } from './components/FlappyAxolotlDrawer';
import { FloatingReactions } from './components/FloatingReactions';
import { GameBoardScreen } from './components/GameBoardScreen';
import { Header } from './components/Header';
import { HomeScreen } from './components/HomeScreen';
import { HostDisconnectedModal } from './components/HostDisconnectedModal';
import { LobbyScreen } from './components/LobbyScreen';
import { PollWidget } from './components/PollWidget';
import { ResultsScreen } from './components/ResultsScreen';
import { CasinoRouletteSection } from './components/CasinoRouletteSection';
import { SubmissionScreen } from './components/SubmissionScreen';
import { UndercoverScreen } from './components/UndercoverScreen';
import { BlackjackLoopController } from './game/blackjackLoop';
import { RouletteLoopController } from './game/rouletteLoop';
import { calculateMiniGameEarnedPoints } from './game/rouletteRules';
import { useGameManager } from './hooks/useGameManager';
import { SiteVisitorBeacon } from './services/adminTelemetry';
import type {
  BlackjackActionKind,
  BlackjackState,
  MiniGameId,
  RouletteState,
} from './types/game';
import { createBackgroundInterval } from './utils/backgroundTimer';
import { soundEffects } from './utils/soundEffects';

const MINIGAME_STORAGE_KEYS: Record<MiniGameId, string> = {
  flappy: 'devinetete_flappy_best',
  aim: 'devinetete_aim_best',
  dodge: 'devinetete_dodge_best',
  tetris: 'devinetete_tetris_best',
  roulette: 'devinetete_roulette_best',
};
const MINIGAME_POINTS_STORAGE_KEY = 'devinetete_minigame_points';
const CASINO_CHIPS_STORAGE_KEY = 'devinetete_casino_chips';

function loadSingleBest(key: string): number {
  if (typeof window === 'undefined') return 0;
  try {
    const raw = Number(window.localStorage.getItem(key) || '0');
    return Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : 0;
  } catch {
    return 0;
  }
}

function loadCasinoChips(): number {
  if (typeof window === 'undefined') return 50;
  try {
    const raw = window.localStorage.getItem(CASINO_CHIPS_STORAGE_KEY);
    if (raw === null) return 50;
    const parsed = Number(raw);
    return Number.isFinite(parsed) && parsed >= 0 ? Math.floor(parsed) : 50;
  } catch {
    return 50;
  }
}

function loadAllMiniGameBests(): Record<MiniGameId, number> {
  return {
    flappy: loadSingleBest(MINIGAME_STORAGE_KEYS.flappy),
    aim: loadSingleBest(MINIGAME_STORAGE_KEYS.aim),
    dodge: loadSingleBest(MINIGAME_STORAGE_KEYS.dodge),
    tetris: loadSingleBest(MINIGAME_STORAGE_KEYS.tetris),
    roulette: loadSingleBest(MINIGAME_STORAGE_KEYS.roulette),
  };
}

function isAdminRoute(): boolean {
  if (typeof window === 'undefined') return false;
  const p = window.location.pathname;
  if (p.endsWith('/admin') || p.endsWith('/admin/')) {
    const base = p.endsWith('/admin/') ? '../#/admin' : './#/admin';
    window.location.replace(base);
    return true;
  }
  if (window.location.hash.startsWith('#/admin')) return true;
  return new URLSearchParams(window.location.search).get('admin') === '1';
}

function GameView() {
  const {
    gameState,
    chatMessages,
    floatingReactions,
    miniGameLeaderboards,
    rouletteState,
    blackjackState,
    pollState,
    isConnecting,
    isReconnecting,
    connectionStatusText,
    errorMessage,
    toastEvent,
    hostClosedReason,
    isMuted,
    isReactionsMuted,
    restorableSession,
    defaultPseudo,
    createRoom,
    joinRoom,
    setLobbyGameMode,
    startGame,
    startNewRound,
    endRoundToResults,
    submitProposal,
    voteProposal,
    toggleFoundVote,
    surrenderCard,
    undercoverNextSpeaker,
    undercoverSkipDiscussion,
    undercoverCastVote,
    undercoverCloseVoting,
    sendChatMessage,
    sendReaction,
    reportMiniGameScore,
    placeRouletteBet,
    clearRouletteBets,
    createPoll,
    votePoll,
    placeBlackjackBet,
    clearBlackjackBet,
    startBlackjackNow,
    performBlackjackAction,
    leaveRoom,
    toggleMute,
    toggleReactionsMute,
    dismissRestorableSession,
    clearError,
    acknowledgeHostClosed,
  } = useGameManager();

  const [activeMiniGame, setActiveMiniGame] = useState<MiniGameId | null>(null);
  const [miniGameBests, setMiniGameBests] = useState<Record<MiniGameId, number>>(() =>
    loadAllMiniGameBests()
  );
  const [miniGamePoints, setMiniGamePoints] = useState<number>(() =>
    loadSingleBest(MINIGAME_POINTS_STORAGE_KEY)
  );
  const [casinoChips, setCasinoChips] = useState<number>(() => loadCasinoChips());
  const [rouletteToast, setRouletteToast] = useState<string | null>(null);

  const soloRouletteRef = useRef<RouletteLoopController>(new RouletteLoopController());
  const [soloRouletteState, setSoloRouletteState] = useState<RouletteState>(() =>
    soloRouletteRef.current.getState()
  );
  const lastSettledRouletteKeyRef = useRef<string | null>(null);
  const rouletteToastTimerRef = useRef<number | null>(null);
  const lastRoundBetsRef = useRef<Array<{ betKey: string; amount: number }>>([]);
  const [canRebet, setCanRebet] = useState(false);

  const soloBlackjackRef = useRef<BlackjackLoopController | null>(null);
  if (!soloBlackjackRef.current) {
    const ctrl = new BlackjackLoopController();
    ctrl.syncActivePlayers([{ id: 'solo_player', pseudo: defaultPseudo.trim() || 'Toi' }]);
    soloBlackjackRef.current = ctrl;
  }
  const [soloBlackjackState, setSoloBlackjackState] = useState<BlackjackState>(() =>
    soloBlackjackRef.current!.getState()
  );
  const lastSettledBlackjackKeyRef = useRef<string | null>(null);

  // Boucle locale hors salle pour que Roulette et Blackjack tournent en continu même sur l'accueil
  useEffect(() => {
    if (gameState) return;
    const pseudo = defaultPseudo.trim() || 'Toi';
    const ctrl = soloBlackjackRef.current!;
    ctrl.syncActivePlayers([{ id: 'solo_player', pseudo }]);
    setSoloRouletteState(soloRouletteRef.current.getState());
    setSoloBlackjackState(ctrl.getState());
    const stop = createBackgroundInterval(() => {
      if (soloRouletteRef.current.tick()) {
        setSoloRouletteState(soloRouletteRef.current.getState());
      }
      if (ctrl.tick()) {
        setSoloBlackjackState(ctrl.getState());
      }
    }, 250);
    return stop;
  }, [gameState, defaultPseudo]);

  const activeRouletteState = gameState && rouletteState ? rouletteState : soloRouletteState;
  const activeBlackjackState =
    gameState && blackjackState ? blackjackState : soloBlackjackState;
  const activeRouletteViewerId = gameState ? gameState.viewerId : 'solo_player';

  const updateChips = (updater: (prev: number) => number) => {
    setCasinoChips((prev) => {
      const next = Math.max(0, Math.floor(updater(prev)));
      try {
        window.localStorage.setItem(CASINO_CHIPS_STORAGE_KEY, String(next));
      } catch {
        // Ignorer
      }
      return next;
    });
  };

  const updatePoints = (updater: (prev: number) => number) => {
    setMiniGamePoints((prev) => {
      const next = Math.max(0, Math.floor(updater(prev)));
      try {
        window.localStorage.setItem(MINIGAME_POINTS_STORAGE_KEY, String(next));
      } catch {
        // Ignorer
      }
      return next;
    });
  };

  // Règlement automatique des gains directs en jetons + petite annonce de fin de tour
  useEffect(() => {
    if (activeRouletteState.phase !== 'RESULT') return;
    const settleKey = `${gameState?.roomCode ?? 'solo'}_${activeRouletteState.roundId}`;
    if (lastSettledRouletteKeyRef.current === settleKey) return;
    lastSettledRouletteKeyRef.current = settleKey;

    const myResult = activeRouletteState.results.find(
      (r) => r.playerId === activeRouletteViewerId
    );
    const myBetsInThisRound = activeRouletteState.bets
      .filter((b) => b.playerId === activeRouletteViewerId)
      .map((b) => ({ betKey: b.betKey, amount: b.amount }));
    if (myBetsInThisRound.length > 0) {
      lastRoundBetsRef.current = myBetsInThisRound;
      setCanRebet(true);
    }

    if (myResult && myResult.totalWon > 0) {
      updateChips((prev) => prev + myResult.totalWon);
      soundEffects.playRouletteWin();
      if (gameState) {
        reportMiniGameScore('roulette', myResult.totalWon);
      }
      setMiniGameBests((prev) => {
        const nextBest = Math.max(prev.roulette, myResult.totalWon);
        try {
          window.localStorage.setItem(MINIGAME_STORAGE_KEYS.roulette, String(nextBest));
        } catch {
          // Ignorer
        }
        return { ...prev, roulette: nextBest };
      });
    }

    if (activeRouletteState.results.length > 0 && activeRouletteState.announcement) {
      setRouletteToast(activeRouletteState.announcement);
      if (rouletteToastTimerRef.current !== null) {
        window.clearTimeout(rouletteToastTimerRef.current);
      }
      rouletteToastTimerRef.current = window.setTimeout(() => {
        setRouletteToast(null);
      }, 4800);
    }
  }, [activeRouletteState, activeRouletteViewerId, gameState, reportMiniGameScore]);

  // Règlement automatique des gains Blackjack en jetons
  useEffect(() => {
    if (activeBlackjackState.phase !== 'RESULT') return;
    const settleKey = `${gameState?.roomCode ?? 'solo'}_${activeBlackjackState.roundId}`;
    if (lastSettledBlackjackKeyRef.current === settleKey) return;
    lastSettledBlackjackKeyRef.current = settleKey;

    const mySeat = activeBlackjackState.seats.find(
      (s) => s.playerId === activeRouletteViewerId
    );
    if (mySeat && mySeat.payout > 0) {
      updateChips((prev) => prev + mySeat.payout);
      soundEffects.playRouletteWin();
      if (gameState) {
        reportMiniGameScore('roulette', mySeat.payout);
      }
      setMiniGameBests((prev) => {
        const nextBest = Math.max(prev.roulette, mySeat.payout);
        try {
          window.localStorage.setItem(MINIGAME_STORAGE_KEYS.roulette, String(nextBest));
        } catch {
          // Ignorer
        }
        return { ...prev, roulette: nextBest };
      });
    }
  }, [activeBlackjackState, activeRouletteViewerId, gameState, reportMiniGameScore]);

  useEffect(() => {
    return () => {
      if (rouletteToastTimerRef.current !== null) {
        window.clearTimeout(rouletteToastTimerRef.current);
      }
    };
  }, []);

  const handleToggleMiniGame = (gameId: MiniGameId) => {
    setActiveMiniGame((prev) => (prev === gameId ? null : gameId));
  };

  const handleNewMiniGameBest = (gameId: MiniGameId, best: number) => {
    setMiniGameBests((prev) => {
      const nextBest = Math.max(prev[gameId], Math.floor(best));
      try {
        window.localStorage.setItem(MINIGAME_STORAGE_KEYS[gameId], String(nextBest));
      } catch {
        // Ignorer
      }
      return {
        ...prev,
        [gameId]: nextBest,
      };
    });
    if (gameState) {
      reportMiniGameScore(gameId, best);
    }
  };

  const handleMiniGameRunFinished = (gameId: MiniGameId, score: number) => {
    if (score <= 0) return;
    if (gameState) {
      reportMiniGameScore(gameId, score);
    }
    const earnedPoints = calculateMiniGameEarnedPoints(gameId, score);
    if (earnedPoints > 0) {
      updatePoints((prev) => prev + earnedPoints);
    }
  };

  const handleConvertPointsToChips = (amount?: number) => {
    setMiniGamePoints((prevPts) => {
      const toConvert =
        amount && amount > 0 ? Math.min(prevPts, Math.floor(amount)) : prevPts;
      if (toConvert <= 0) return prevPts;
      updateChips((prevChips) => prevChips + toConvert);
      soundEffects.playChipPlace();
      const remaining = prevPts - toConvert;
      try {
        window.localStorage.setItem(MINIGAME_POINTS_STORAGE_KEY, String(remaining));
      } catch {
        // Ignorer
      }
      return remaining;
    });
  };

  const handlePlaceRouletteBet = (betKey: string, amount: number) => {
    if (casinoChips < amount) return;
    if (activeRouletteState.phase !== 'BETTING') return;
    if (activeRouletteState.phaseEndsAt - Date.now() < 250) return;

    if (gameState) {
      if (placeRouletteBet(betKey, amount)) {
        updateChips((prev) => prev - amount);
      }
    } else {
      const pseudo = defaultPseudo.trim() || 'Toi';
      if (soloRouletteRef.current.placeBet('solo_player', pseudo, betKey, amount)) {
        updateChips((prev) => prev - amount);
        setSoloRouletteState(soloRouletteRef.current.getState());
      }
    }
  };

  const handleClearRouletteBets = () => {
    if (activeRouletteState.phase !== 'BETTING') return;
    const myBetSum = activeRouletteState.bets
      .filter((b) => b.playerId === activeRouletteViewerId)
      .reduce((acc, b) => acc + b.amount, 0);
    if (myBetSum <= 0) return;

    if (gameState) {
      clearRouletteBets();
      updateChips((prev) => prev + myBetSum);
    } else {
      const refunded = soloRouletteRef.current.clearPlayerBets('solo_player');
      if (refunded > 0) {
        updateChips((prev) => prev + refunded);
        setSoloRouletteState(soloRouletteRef.current.getState());
      }
    }
  };

  const handleRebet = () => {
    if (activeRouletteState.phase !== 'BETTING') return;
    if (activeRouletteState.phaseEndsAt - Date.now() < 250) return;
    const saved = lastRoundBetsRef.current;
    if (saved.length === 0) return;

    const needed = saved.reduce((acc, b) => acc + b.amount, 0);
    if (casinoChips < needed) return;

    for (const item of saved) {
      if (gameState) {
        if (placeRouletteBet(item.betKey, item.amount)) {
          updateChips((prev) => prev - item.amount);
        }
      } else {
        const pseudo = defaultPseudo.trim() || 'Toi';
        if (soloRouletteRef.current.placeBet('solo_player', pseudo, item.betKey, item.amount)) {
          updateChips((prev) => prev - item.amount);
        }
      }
    }
    if (!gameState) {
      setSoloRouletteState(soloRouletteRef.current.getState());
    }
    soundEffects.playChipPlace();
    setCanRebet(false);
  };

  const handlePlaceBlackjackBet = (amount: number) => {
    if (casinoChips < amount) return;
    if (activeBlackjackState.phase !== 'BETTING') return;
    if (
      activeBlackjackState.phaseEndsAt !== null &&
      activeBlackjackState.phaseEndsAt - Date.now() < 250
    ) {
      return;
    }

    if (gameState) {
      if (placeBlackjackBet(amount)) {
        updateChips((prev) => prev - amount);
        soundEffects.playChipPlace();
      }
    } else {
      const pseudo = defaultPseudo.trim() || 'Toi';
      const ctrl = soloBlackjackRef.current!;
      ctrl.syncActivePlayers([{ id: 'solo_player', pseudo }]);
      if (ctrl.placeBet('solo_player', pseudo, amount)) {
        updateChips((prev) => prev - amount);
        setSoloBlackjackState(ctrl.getState());
        soundEffects.playChipPlace();
      }
    }
  };

  const handleClearBlackjackBet = () => {
    if (activeBlackjackState.phase !== 'BETTING') return;
    const mySeat = activeBlackjackState.seats.find(
      (s) => s.playerId === activeRouletteViewerId
    );
    if (!mySeat || mySeat.bet <= 0) return;

    if (gameState) {
      clearBlackjackBet();
      updateChips((prev) => prev + mySeat.bet);
    } else {
      const ctrl = soloBlackjackRef.current!;
      const refunded = ctrl.clearBet('solo_player');
      if (refunded > 0) {
        updateChips((prev) => prev + refunded);
        setSoloBlackjackState(ctrl.getState());
      }
    }
  };

  const handleStartBlackjackNow = () => {
    if (gameState) {
      startBlackjackNow();
    } else {
      const ctrl = soloBlackjackRef.current!;
      if (ctrl.startNow('solo_player')) {
        setSoloBlackjackState(ctrl.getState());
      }
    }
  };

  const handleBlackjackAction = (action: BlackjackActionKind) => {
    const mySeat = activeBlackjackState.seats.find(
      (s) => s.playerId === activeRouletteViewerId
    );
    if (action === 'double') {
      if (
        !mySeat ||
        mySeat.cards.length !== 2 ||
        mySeat.doubled ||
        mySeat.bet <= 0 ||
        casinoChips < mySeat.bet
      ) {
        return;
      }
    }

    if (gameState) {
      performBlackjackAction(action);
      if (action === 'double' && mySeat) {
        updateChips((prev) => prev - mySeat.bet);
        soundEffects.playChipPlace();
      }
    } else {
      const ctrl = soloBlackjackRef.current!;
      if (ctrl.performAction('solo_player', action)) {
        if (action === 'double' && mySeat) {
          updateChips((prev) => prev - mySeat.bet);
          soundEffects.playChipPlace();
        }
        setSoloBlackjackState(ctrl.getState());
      }
    }
  };

  const visitorBeaconRef = useRef<SiteVisitorBeacon | null>(null);

  useEffect(() => {
    const beacon = new SiteVisitorBeacon();
    visitorBeaconRef.current = beacon;
    void beacon.start();
    return () => {
      beacon.stop();
      visitorBeaconRef.current = null;
    };
  }, []);

  useEffect(() => {
    visitorBeaconRef.current?.updateRoomState(gameState?.roomCode);
  }, [gameState?.roomCode]);

  return (
    <div className="app-bg-mesh flex min-h-screen flex-col text-zinc-100">
      <Header
        roomCode={gameState?.roomCode}
        gameMode={gameState?.gameMode}
        phase={gameState?.phase}
        roundNumber={gameState?.roundNumber}
        isMuted={isMuted}
        activeMiniGame={activeMiniGame}
        miniGameBests={{ ...miniGameBests, roulette: casinoChips }}
        onToggleMiniGame={handleToggleMiniGame}
        onToggleMute={toggleMute}
        onLeaveRoom={gameState ? leaveRoom : undefined}
      />

      {/* Petite annonce flottante en fin de tour de Roulette si des joueurs ont misé */}
      {rouletteToast && (
        <div className="pointer-events-none fixed bottom-5 left-1/2 z-40 w-[92%] max-w-md -translate-x-1/2">
          <div
            data-testid="roulette-announcement-toast"
            className="flex items-center justify-center gap-2 rounded-2xl border border-amber-400/40 bg-zinc-900/95 px-3.5 py-2 text-xs font-semibold text-amber-200 shadow-2xl backdrop-blur-xl"
          >
            <Coins className="h-4 w-4 shrink-0 text-amber-300" />
            <span>{rouletteToast}</span>
          </div>
        </div>
      )}

      {/* Bannière discrète de reconnexion automatique après mise en veille */}
      {isReconnecting && gameState && (
        <div
          data-testid="reconnecting-banner"
          className="border-b border-amber-500/30 bg-amber-500/15 px-4 py-2 text-center text-xs font-medium text-amber-200"
        >
          <span className="inline-flex items-center gap-2">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
            <span>Connexion mise en veille — Reconnexion automatique à la salle...</span>
          </span>
        </div>
      )}

      {/* Notification flottante des événements de partie */}
      {toastEvent && gameState && (
        <div className="pointer-events-none fixed left-1/2 top-16 z-40 w-[92%] max-w-md -translate-x-1/2">
          <div
            data-testid="event-toast"
            className={`flex items-center justify-center gap-2 rounded-2xl border px-4 py-2.5 text-center text-xs font-semibold shadow-2xl backdrop-blur-xl sm:text-sm ${
              toastEvent.type === 'CARD_FOUND'
                ? 'border-emerald-500/40 bg-zinc-900/95 text-emerald-200'
                : 'border-zinc-700 bg-zinc-900/95 text-zinc-100'
            }`}
          >
            {toastEvent.type === 'CARD_FOUND' ? (
              <PartyPopper className="h-4 w-4 shrink-0 text-emerald-400" />
            ) : toastEvent.type === 'ROUND_STARTED' ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-zinc-200" />
            ) : (
              <Info className="h-4 w-4 shrink-0 text-zinc-300" />
            )}
            <span>{toastEvent.message}</span>
          </div>
        </div>
      )}

      <main className={`flex flex-1 flex-col ${gameState ? 'lg:pr-14' : ''}`}>
        {!gameState && (
          <HomeScreen
            defaultPseudo={defaultPseudo}
            isConnecting={isConnecting}
            connectionStatusText={connectionStatusText}
            errorMessage={errorMessage}
            restorableSession={restorableSession}
            onCreateRoom={createRoom}
            onJoinRoom={joinRoom}
            onDismissSession={dismissRestorableSession}
            onClearError={clearError}
          />
        )}

        {gameState?.phase === 'LOBBY' && (
          <LobbyScreen
            roomCode={gameState.roomCode}
            gameMode={gameState.gameMode}
            viewerId={gameState.viewerId}
            hostId={gameState.hostId}
            players={gameState.players}
            onSetGameMode={setLobbyGameMode}
            onStartGame={startGame}
          />
        )}

        {gameState?.phase === 'SUBMISSION' && gameState.submission && (
          <SubmissionScreen
            viewerId={gameState.viewerId}
            submission={gameState.submission}
            onSubmitProposal={submitProposal}
            onVoteProposal={voteProposal}
          />
        )}

        {gameState?.phase === 'PLAYING' &&
          gameState.gameMode === 'undercover' &&
          gameState.undercover && (
            <UndercoverScreen
              roomCode={gameState.roomCode}
              roundNumber={gameState.roundNumber}
              viewerId={gameState.viewerId}
              hostId={gameState.hostId}
              players={gameState.players}
              undercover={gameState.undercover}
              onNextSpeaker={undercoverNextSpeaker}
              onSkipDiscussion={undercoverSkipDiscussion}
              onCastVote={undercoverCastVote}
              onCloseVoting={undercoverCloseVoting}
              onStartNewRound={startNewRound}
            />
          )}

        {gameState?.phase === 'PLAYING' && gameState.gameMode !== 'undercover' && (
          <GameBoardScreen
            roomCode={gameState.roomCode}
            roundNumber={gameState.roundNumber}
            viewerId={gameState.viewerId}
            hostId={gameState.hostId}
            players={gameState.players}
            canViewerSurrender={gameState.canViewerSurrender}
            canHostEndRound={gameState.canHostEndRound}
            onToggleFoundVote={toggleFoundVote}
            onSurrenderCard={surrenderCard}
            onEndRoundToResults={endRoundToResults}
          />
        )}

        {gameState?.phase === 'RESULTS' && (
          <ResultsScreen
            roundNumber={gameState.roundNumber}
            viewerId={gameState.viewerId}
            hostId={gameState.hostId}
            players={gameState.players}
            onStartNewRound={startNewRound}
          />
        )}

        {/* Table de Casino Roulette & Blackjack toujours visible en dessous du jeu */}
        <CasinoRouletteSection
          rouletteState={activeRouletteState}
          blackjackState={activeBlackjackState}
          viewerId={activeRouletteViewerId}
          casinoChips={casinoChips}
          miniGamePoints={miniGamePoints}
          onConvertPoints={handleConvertPointsToChips}
          onPlaceBet={handlePlaceRouletteBet}
          onClearBets={handleClearRouletteBets}
          onRebet={handleRebet}
          canRebet={canRebet}
          onPlaceBlackjackBet={handlePlaceBlackjackBet}
          onClearBlackjackBet={handleClearBlackjackBet}
          onStartBlackjackNow={handleStartBlackjackNow}
          onBlackjackAction={handleBlackjackAction}
          roomLeaderboard={miniGameLeaderboards.roulette}
          inRoom={Boolean(gameState)}
        />
      </main>

      {/* Sondages rapides (POLE), chat live et réactions flottantes dès qu'on est dans une salle */}
      {gameState && (
        <>
          <PollWidget
            pollState={pollState ?? { activePoll: null, queueCount: 0, queuedQuestions: [] }}
            viewerId={gameState.viewerId}
            onCreatePoll={createPoll}
            onVotePoll={votePoll}
          />
          <FloatingReactions
            reactions={floatingReactions}
            isReactionsMuted={isReactionsMuted}
            onToggleMuteReactions={toggleReactionsMute}
            onSendReaction={sendReaction}
          />
          <ChatDrawer
            messages={chatMessages}
            viewerId={gameState.viewerId}
            onSendMessage={sendChatMessage}
          />
        </>
      )}

      {/* Un seul mini-jeu ouvert à la fois dans le même espace à gauche */}
      <FlappyAxolotlDrawer
        isOpen={activeMiniGame === 'flappy'}
        onClose={() => setActiveMiniGame(null)}
        personalBest={miniGameBests.flappy}
        onNewPersonalBest={(best) => handleNewMiniGameBest('flappy', best)}
        onRunFinished={(score) => handleMiniGameRunFinished('flappy', score)}
        roomLeaderboard={miniGameLeaderboards.flappy}
        viewerId={gameState?.viewerId}
        inRoom={Boolean(gameState)}
      />

      <AimTrainerDrawer
        isOpen={activeMiniGame === 'aim'}
        onClose={() => setActiveMiniGame(null)}
        personalBest={miniGameBests.aim}
        onNewPersonalBest={(best) => handleNewMiniGameBest('aim', best)}
        onRunFinished={(score) => handleMiniGameRunFinished('aim', score)}
        roomLeaderboard={miniGameLeaderboards.aim}
        viewerId={gameState?.viewerId}
        inRoom={Boolean(gameState)}
      />

      <DodgeArenaDrawer
        isOpen={activeMiniGame === 'dodge'}
        onClose={() => setActiveMiniGame(null)}
        personalBest={miniGameBests.dodge}
        onNewPersonalBest={(best) => handleNewMiniGameBest('dodge', best)}
        onRunFinished={(score) => handleMiniGameRunFinished('dodge', score)}
        roomLeaderboard={miniGameLeaderboards.dodge}
        viewerId={gameState?.viewerId}
        inRoom={Boolean(gameState)}
      />

      <AxoTetrisDrawer
        isOpen={activeMiniGame === 'tetris'}
        onClose={() => setActiveMiniGame(null)}
        personalBest={miniGameBests.tetris}
        onNewPersonalBest={(best) => handleNewMiniGameBest('tetris', best)}
        onRunFinished={(score) => handleMiniGameRunFinished('tetris', score)}
        roomLeaderboard={miniGameLeaderboards.tetris}
        viewerId={gameState?.viewerId}
        inRoom={Boolean(gameState)}
      />

      {hostClosedReason && (
        <HostDisconnectedModal
          reason={hostClosedReason}
          onReturnHome={acknowledgeHostClosed}
        />
      )}
    </div>
  );
}

export function App() {
  const [adminMode, setAdminMode] = useState<boolean>(() => isAdminRoute());

  useEffect(() => {
    const onRouteChange = () => setAdminMode(isAdminRoute());
    window.addEventListener('hashchange', onRouteChange);
    window.addEventListener('popstate', onRouteChange);
    return () => {
      window.removeEventListener('hashchange', onRouteChange);
      window.removeEventListener('popstate', onRouteChange);
    };
  }, []);

  return adminMode ? <AdminPanel /> : <GameView />;
}

export default App;
