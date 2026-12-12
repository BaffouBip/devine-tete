import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Info, Loader2, PartyPopper } from 'lucide-react';
import { AdminPanel } from './components/AdminPanel';
import { ChatDrawer } from './components/ChatDrawer';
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

const FLAPPY_BEST_STORAGE_KEY = 'devinetete_flappy_best';

function loadFlappyBest(): number {
  if (typeof window === 'undefined') return 0;
  try {
    const raw = Number(window.localStorage.getItem(FLAPPY_BEST_STORAGE_KEY) || '0');
    return Number.isFinite(raw) && raw > 0 ? Math.floor(raw) : 0;
  } catch {
    return 0;
  }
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
    flappyLeaderboard,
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
    toggleFoundVote,
    surrenderCard,
    sendChatMessage,
    sendReaction,
    reportFlappyScore,
    leaveRoom,
    toggleMute,
    dismissRestorableSession,
    clearError,
    acknowledgeHostClosed,
  } = useGameManager();

  const [isFlappyOpen, setIsFlappyOpen] = useState(false);
  const [flappyBestScore, setFlappyBestScore] = useState<number>(() => loadFlappyBest());

  const handleNewFlappyBest = (best: number) => {
    setFlappyBestScore((prev) => {
      const next = Math.max(prev, Math.floor(best));
      try {
        window.localStorage.setItem(FLAPPY_BEST_STORAGE_KEY, String(next));
      } catch {
        // Ignorer
      }
      return next;
    });
    if (gameState) {
      reportFlappyScore(best);
    }
  };

  const handleFlappyRunFinished = (score: number) => {
    if (gameState && score > 0) {
      reportFlappyScore(score);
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
        isFlappyOpen={isFlappyOpen}
        flappyBestScore={flappyBestScore}
        onToggleFlappy={() => setIsFlappyOpen((prev) => !prev)}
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

      {/* Mini-jeu Flappy Axolotl accessible à tout moment via le header */}
      <FlappyAxolotlDrawer
        isOpen={isFlappyOpen}
        onClose={() => setIsFlappyOpen(false)}
        personalBest={flappyBestScore}
        onNewPersonalBest={handleNewFlappyBest}
        onRunFinished={handleFlappyRunFinished}
        roomLeaderboard={flappyLeaderboard}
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
