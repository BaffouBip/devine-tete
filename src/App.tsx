import { useEffect, useState } from 'react';
import { CheckCircle2, Info, PartyPopper } from 'lucide-react';
import { AdminPanel } from './components/AdminPanel';
import { GameBoardScreen } from './components/GameBoardScreen';
import { Header } from './components/Header';
import { HomeScreen } from './components/HomeScreen';
import { HostDisconnectedModal } from './components/HostDisconnectedModal';
import { LobbyScreen } from './components/LobbyScreen';
import { ResultsScreen } from './components/ResultsScreen';
import { SubmissionScreen } from './components/SubmissionScreen';
import { useGameManager } from './hooks/useGameManager';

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
    isConnecting,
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
    leaveRoom,
    toggleMute,
    dismissRestorableSession,
    clearError,
    acknowledgeHostClosed,
  } = useGameManager();

  return (
    <div className="app-bg-mesh flex min-h-screen flex-col text-zinc-100">
      <Header
        roomCode={gameState?.roomCode}
        phase={gameState?.phase}
        roundNumber={gameState?.roundNumber}
        isMuted={isMuted}
        onToggleMute={toggleMute}
        onLeaveRoom={gameState ? leaveRoom : undefined}
      />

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

      <main className="flex flex-1 flex-col">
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
