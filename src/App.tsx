import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Info, Loader2, PartyPopper } from 'lucide-react';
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
import { ResultsScreen } from './components/ResultsScreen';
import { SubmissionScreen } from './components/SubmissionScreen';
import { useGameManager } from './hooks/useGameManager';
import { SiteVisitorBeacon } from './services/adminTelemetry';
import type { MiniGameId } from './types/game';

const MINIGAME_STORAGE_KEYS: Record<MiniGameId, string> = {
  flappy: 'devinetete_flappy_best',
  aim: 'devinetete_aim_best',
  dodge: 'devinetete_dodge_best',
  tetris: 'devinetete_tetris_best',
};

function loadSingleBest(key: string): number {
  if (typeof window === 'undefined') return 0;
  try {
    const raw = Number(window.localStorage.getItem(key) || '0');
    return Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : 0;
  } catch {
    return 0;
  }
}

function loadAllMiniGameBests(): Record<MiniGameId, number> {
  return {
    flappy: loadSingleBest(MINIGAME_STORAGE_KEYS.flappy),
    aim: loadSingleBest(MINIGAME_STORAGE_KEYS.aim),
    dodge: loadSingleBest(MINIGAME_STORAGE_KEYS.dodge),
    tetris: loadSingleBest(MINIGAME_STORAGE_KEYS.tetris),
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
    isConnecting,
    isReconnecting,
    connectionStatusText,
    errorMessage,
    toastEvent,
    hostClosedReason,
    isMuted,
    restorableSession,
    defaultPseudo,
    createRoom,
    joinRoom,
    startGame,
    startNewRound,
    endRoundToResults,
    submitProposal,
    voteProposal,
    toggleFoundVote,
    surrenderCard,
    sendChatMessage,
    sendReaction,
    reportMiniGameScore,
    leaveRoom,
    toggleMute,
    dismissRestorableSession,
    clearError,
    acknowledgeHostClosed,
  } = useGameManager();

  const [activeMiniGame, setActiveMiniGame] = useState<MiniGameId | null>(null);
  const [miniGameBests, setMiniGameBests] = useState<Record<MiniGameId, number>>(() =>
    loadAllMiniGameBests()
  );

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
    if (gameState && score > 0) {
      reportMiniGameScore(gameId, score);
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
        phase={gameState?.phase}
        roundNumber={gameState?.roundNumber}
        isMuted={isMuted}
        activeMiniGame={activeMiniGame}
        miniGameBests={miniGameBests}
        onToggleMiniGame={handleToggleMiniGame}
        onToggleMute={toggleMute}
        onLeaveRoom={gameState ? leaveRoom : undefined}
      />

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

      <main className={`flex flex-1 flex-col ${gameState ? 'pb-24' : ''}`}>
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
            viewerId={gameState.viewerId}
            hostId={gameState.hostId}
            players={gameState.players}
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

        {gameState?.phase === 'PLAYING' && (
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
      </main>

      {/* Chat live et réactions flottantes disponibles dès qu'on est dans une salle */}
      {gameState && (
        <>
          <FloatingReactions
            reactions={floatingReactions}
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
