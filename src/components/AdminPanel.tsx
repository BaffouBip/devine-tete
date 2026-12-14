import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Crown,
  Eye,
  KeyRound,
  Loader2,
  LogOut,
  Maximize2,
  Radio,
  RefreshCw,
  ShieldCheck,
  UserCheck,
  Users,
  WifiOff,
} from 'lucide-react';
import { AdminTelemetrySubscriber } from '../services/adminTelemetry';
import type { AdminRoomSnapshot, AdminVisitorInfo, GamePhase } from '../types/game';
import { unlockAdminPrivateKey } from '../utils/adminCrypto';
import { getAnalyticsMeasurementId, isAnalyticsConfigured } from '../utils/analytics';
import { ImageLightbox } from './ImageLightbox';

const ADMIN_SESSION_KEY = 'devinetete_admin_session';

function getPhaseLabel(phase: GamePhase): string {
  switch (phase) {
    case 'LOBBY':
      return "Salon d'attente";
    case 'SUBMISSION':
      return 'Attribution secrète';
    case 'PLAYING':
      return 'Partie en cours';
    case 'RESULTS':
      return 'Résultats / Podium';
    default:
      return phase;
  }
}

function getRankBadge(rank: number): string {
  if (rank === 1) return '🥇 1er';
  if (rank === 2) return '🥈 2ème';
  if (rank === 3) return '🥉 3ème';
  return `🏅 ${rank}ème`;
}

export function AdminPanel() {
  const [password, setPassword] = useState('');
  const [privateKey, setPrivateKey] = useState<CryptoKey | null>(null);
  const [isUnlocking, setIsUnlocking] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);

  const [roomsMap, setRoomsMap] = useState<Map<string, AdminRoomSnapshot>>(() => new Map());
  const [visitors, setVisitors] = useState<AdminVisitorInfo[]>([]);
  const [uniqueVisitorCount, setUniqueVisitorCount] = useState(0);
  const [brokerStatus, setBrokerStatus] = useState({ connected: 0, total: 2 });
  const [zoomedCard, setZoomedCard] = useState<{
    imageDataUrl: string;
    pseudo: string;
    label?: string;
  } | null>(null);

  const subscriberRef = useRef<AdminTelemetrySubscriber | null>(null);

  // Déverrouillage automatique si déjà authentifié dans cet onglet
  useEffect(() => {
    try {
      const savedPwd = window.sessionStorage.getItem(ADMIN_SESSION_KEY);
      if (savedPwd) {
        setIsUnlocking(true);
        void unlockAdminPrivateKey(savedPwd).then((key) => {
          setIsUnlocking(false);
          if (key) {
            setPrivateKey(key);
          } else {
            window.sessionStorage.removeItem(ADMIN_SESSION_KEY);
          }
        });
      }
    } catch {
      // Ignorer
    }
  }, []);

  // Abonnement temps réel dès que la clé privée est déverrouillée
  useEffect(() => {
    if (!privateKey) return;

    const subscriber = new AdminTelemetrySubscriber();
    subscriberRef.current = subscriber;

    subscriber.start(privateKey, {
      onRoomUpdate: (snapshot) => {
        setRoomsMap((prev) => {
          const next = new Map(prev);
          next.set(snapshot.roomCode, snapshot);
          return next;
        });
      },
      onRoomHeartbeat: (roomCode, ts) => {
        setRoomsMap((prev) => {
          const existing = prev.get(roomCode);
          if (!existing) return prev;
          const next = new Map(prev);
          next.set(roomCode, { ...existing, updatedAt: ts });
          return next;
        });
      },
      onRoomClosed: (roomCode) => {
        setRoomsMap((prev) => {
          if (!prev.has(roomCode)) return prev;
          const next = new Map(prev);
          next.delete(roomCode);
          return next;
        });
      },
      onVisitorsUpdate: (list, uniqueCount) => {
        setVisitors(list);
        setUniqueVisitorCount(uniqueCount);
      },
      onConnectionStatus: (connected, total) => {
        setBrokerStatus({ connected, total });
      },
    });

    return () => {
      subscriber.stop();
      subscriberRef.current = null;
    };
  }, [privateKey]);

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    if (isUnlocking) return;

    setLoginError(null);
    setIsUnlocking(true);

    const key = await unlockAdminPrivateKey(password);
    setIsUnlocking(false);

    if (!key) {
      setLoginError('Mot de passe incorrect.');
      return;
    }

    try {
      window.sessionStorage.setItem(ADMIN_SESSION_KEY, password);
    } catch {
      // Ignorer
    }
    setPassword('');
    setPrivateKey(key);
  };

  const handleLogout = () => {
    try {
      window.sessionStorage.removeItem(ADMIN_SESSION_KEY);
    } catch {
      // Ignorer
    }
    subscriberRef.current?.stop();
    subscriberRef.current = null;
    setPrivateKey(null);
    setRoomsMap(new Map());
    setVisitors([]);
    setUniqueVisitorCount(0);
    setLoginError(null);
  };

  const rooms = Array.from(roomsMap.values()).sort((a, b) => b.updatedAt - a.updatedAt);
  const totalConnectedPlayers = rooms.reduce(
    (sum, r) => sum + r.players.filter((p) => p.connected).length,
    0
  );
  const mobileVisitors = visitors.filter((v) => v.device === 'Mobile').length;
  const pcVisitors = visitors.filter((v) => v.device === 'PC').length;
  const gaConfigured = isAnalyticsConfigured();
  const gaId = getAnalyticsMeasurementId();

  if (!privateKey) {
    return (
      <div className="app-bg-mesh flex min-h-screen flex-col items-center justify-center px-4 py-10 text-zinc-100">
        <div className="w-full max-w-md rounded-3xl border border-zinc-800 bg-zinc-900/80 p-7 shadow-2xl">
          <div className="mb-6 flex flex-col items-center text-center">
            <img
              src="./logo-baffou.jpg"
              alt="Axolotl Baffou"
              data-testid="brand-logo"
              className="mb-4 h-16 w-16 rounded-2xl border border-zinc-700 bg-black object-cover shadow"
            />
            <div className="mb-2 inline-flex items-center gap-1.5 rounded-full border border-zinc-800 bg-zinc-950 px-3 py-1 text-xs font-medium text-zinc-300">
              <ShieldCheck className="h-3.5 w-3.5 text-zinc-200" />
              <span>Accès réservé</span>
            </div>
            <h1 className="text-2xl font-bold tracking-tight text-zinc-50">
              Administration — Devine-Tête
            </h1>
            <p className="mt-1.5 text-xs text-zinc-400">
              Supervision chiffrée des parties en direct et des personnages attribués.
            </p>
          </div>

          {loginError && (
            <div
              role="alert"
              data-testid="admin-login-error"
              className="mb-4 flex items-center gap-2 rounded-xl border border-rose-500/40 bg-rose-500/15 px-3.5 py-2.5 text-xs font-medium text-rose-200"
            >
              <AlertCircle className="h-4 w-4 shrink-0 text-rose-400" />
              <span>{loginError}</span>
            </div>
          )}

          <form onSubmit={handleLogin} className="flex flex-col gap-4">
            <div>
              <label
                htmlFor="admin-password-input"
                className="block text-xs font-semibold uppercase tracking-wider text-zinc-400"
              >
                Mot de passe administrateur
              </label>
              <div className="relative mt-1.5">
                <KeyRound className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                <input
                  id="admin-password-input"
                  data-testid="admin-password-input"
                  type="password"
                  value={password}
                  disabled={isUnlocking}
                  onChange={(e) => {
                    setPassword(e.target.value);
                    if (loginError) setLoginError(null);
                  }}
                  placeholder="Entrez le mot de passe..."
                  className="w-full rounded-xl border border-zinc-800 bg-zinc-950 py-3 pl-10 pr-4 text-sm text-zinc-100 placeholder-zinc-500 outline-none transition focus:border-zinc-400 focus:ring-1 focus:ring-zinc-400/30"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={isUnlocking || !password}
              data-testid="admin-login-btn"
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-zinc-100 px-5 py-3 text-sm font-bold text-zinc-950 transition hover:bg-white disabled:cursor-not-allowed disabled:opacity-50"
            >
              {isUnlocking ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Déverrouillage...</span>
                </>
              ) : (
                <span>Accéder au panel</span>
              )}
            </button>
          </form>

          <div className="mt-5 border-t border-zinc-800 pt-4 text-center">
            <a
              href="./"
              className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-400 transition hover:text-zinc-200"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Retour au jeu</span>
            </a>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="app-bg-mesh flex min-h-screen flex-col text-zinc-100">
      {/* Barre supérieure Admin */}
      <header className="sticky top-0 z-30 border-b border-zinc-800/80 bg-zinc-950/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <img
              src="./logo-baffou.jpg"
              alt="Axolotl Baffou"
              data-testid="brand-logo"
              className="h-10 w-10 rounded-xl border border-zinc-800 bg-black object-cover"
            />
            <div>
              <div className="flex items-center gap-2">
                <span className="text-base font-bold text-zinc-100 sm:text-lg">
                  Panel Admin — Devine-Tête
                </span>
                <span
                  data-testid="admin-live-badge"
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${
                    brokerStatus.connected > 0
                      ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                      : 'border-amber-500/40 bg-amber-500/15 text-amber-300'
                  }`}
                >
                  <Radio className="h-3 w-3 animate-pulse" />
                  {brokerStatus.connected > 0
                    ? `Live (${brokerStatus.connected}/${brokerStatus.total})`
                    : 'Connexion...'}
                </span>
              </div>
              <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-zinc-400">
                <span data-testid="admin-rooms-count">
                  {rooms.length} partie{rooms.length > 1 ? 's' : ''} en cours
                </span>
                <span>•</span>
                <span data-testid="admin-players-count">
                  {totalConnectedPlayers} joueur{totalConnectedPlayers > 1 ? 's' : ''} actif
                  {totalConnectedPlayers > 1 ? 's' : ''}
                </span>
                <span>•</span>
                <span data-testid="admin-visitors-count" className="text-zinc-300">
                  {visitors.length} visiteur{visitors.length > 1 ? 's' : ''} sur le site ({pcVisitors} PC, {mobileVisitors} Mobile
                  {uniqueVisitorCount > 0 ? ` • ${uniqueVisitorCount} vus` : ''})
                </span>
                <span>•</span>
                <span
                  data-testid="admin-ga-status"
                  className={gaConfigured ? 'text-emerald-300' : 'text-zinc-500'}
                >
                  {gaConfigured ? `GA4 actif (${gaId})` : 'GA4 : ID non configuré'}
                </span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => subscriberRef.current?.requestSync()}
              data-testid="admin-refresh-btn"
              className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs font-semibold text-zinc-200 transition hover:border-zinc-700 hover:bg-zinc-800"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Rafraîchir</span>
            </button>

            <a
              href="./"
              className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs font-semibold text-zinc-300 transition hover:border-zinc-700 hover:bg-zinc-800 hover:text-white"
            >
              <Eye className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Ouvrir le jeu</span>
            </a>

            <button
              type="button"
              onClick={handleLogout}
              data-testid="admin-logout-btn"
              className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs font-semibold text-zinc-300 transition hover:border-red-500/40 hover:bg-red-500/10 hover:text-red-200"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Déconnexion</span>
            </button>
          </div>
        </div>
      </header>

      {/* Liste des parties en direct */}
      <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-6 px-4 py-6 sm:px-6">
        {rooms.length === 0 ? (
          <div
            data-testid="admin-empty-state"
            className="flex flex-1 flex-col items-center justify-center rounded-3xl border border-zinc-800 bg-zinc-900/50 px-6 py-16 text-center"
          >
            <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl border border-zinc-800 bg-zinc-950 text-zinc-400">
              <Users className="h-7 w-7" />
            </div>
            <h2 className="text-lg font-bold text-zinc-100">
              Aucune partie en cours pour le moment
            </h2>
            <p className="mt-1.5 max-w-md text-xs leading-relaxed text-zinc-400">
              Dès qu&apos;un joueur crée une salle sur le jeu, elle s&apos;affichera automatiquement
              ici en temps réel avec tous les personnages attribués.
            </p>
          </div>
        ) : (
          <div data-testid="admin-rooms-list" className="flex flex-col gap-6">
            {rooms.map((room) => {
              const activeCount = room.players.filter((p) => p.connected).length;
              return (
                <section
                  key={room.roomCode}
                  data-testid={`admin-room-${room.roomCode}`}
                  className="rounded-3xl border border-zinc-800 bg-zinc-900/75 p-5 shadow-xl sm:p-6"
                >
                  {/* En-tête de salle */}
                  <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800 pb-4">
                    <div className="flex flex-wrap items-center gap-3">
                      <span className="rounded-xl border border-zinc-700 bg-zinc-950 px-3.5 py-1.5 font-mono text-lg font-bold tracking-wider text-zinc-50">
                        {room.roomCode}
                      </span>
                      <span className="rounded-full border border-zinc-700 bg-zinc-800 px-3 py-1 text-xs font-semibold text-zinc-200">
                        {getPhaseLabel(room.phase)}
                      </span>
                      {room.gameMode === 'undercover' && (
                        <span className="rounded-full border border-amber-500/40 bg-amber-500/15 px-3 py-1 text-xs font-bold text-amber-200">
                          Undercover Manga
                        </span>
                      )}
                      <span className="rounded-full border border-zinc-800 bg-zinc-950 px-3 py-1 text-xs font-medium text-zinc-400">
                        Manche {room.roundNumber}
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 text-xs text-zinc-400">
                      <span>
                        Hôte : <strong className="text-zinc-200">{room.hostPseudo}</strong>
                      </span>
                      <span>•</span>
                      <span>
                        {activeCount} / {room.players.length} connecté
                        {activeCount > 1 ? 's' : ''}
                      </span>
                      {room.phase === 'SUBMISSION' && room.submissionTargetPseudo && (
                        <>
                          <span>•</span>
                          <span className="text-zinc-200">
                            Cible : <strong>{room.submissionTargetPseudo}</strong> (
                            {room.submissionProgress})
                          </span>
                        </>
                      )}
                    </div>
                  </div>

                  {/* Grille des joueurs + personnages secrets en clair */}
                  <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                    {room.players.map((player) => (
                      <article
                        key={player.id}
                        data-testid={`admin-player-${room.roomCode}-${player.pseudo}`}
                        className={`flex flex-col rounded-2xl border p-3.5 ${
                          player.status === 'found'
                            ? 'border-emerald-500/35 bg-zinc-950/80'
                            : 'border-zinc-800 bg-zinc-950/70'
                        } ${!player.connected ? 'opacity-60' : ''}`}
                      >
                        <div className="mb-3 flex items-center justify-between gap-2">
                          <div className="flex min-w-0 items-center gap-2">
                            <div
                              className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-zinc-700 bg-gradient-to-br ${player.avatarColor} text-xs font-bold text-zinc-100`}
                            >
                              {player.pseudo.charAt(0).toUpperCase()}
                            </div>
                            <div className="min-w-0">
                              <div className="flex items-center gap-1">
                                <span className="truncate text-sm font-bold text-zinc-100">
                                  {player.pseudo}
                                </span>
                                {player.isHost && (
                                  <Crown className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                                )}
                              </div>
                              {!player.connected && (
                                <span className="inline-flex items-center gap-1 text-[10px] text-rose-300">
                                  <WifiOff className="h-2.5 w-2.5" />
                                  Déconnecté
                                </span>
                              )}
                            </div>
                          </div>

                          {player.status === 'found' && player.foundRank !== null ? (
                            <span className="shrink-0 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2 py-0.5 text-[11px] font-bold text-emerald-200">
                              {getRankBadge(player.foundRank)}
                            </span>
                          ) : player.status === 'surrendered' ? (
                            <span className="shrink-0 rounded-full border border-amber-500/40 bg-amber-500/15 px-2 py-0.5 text-[11px] font-semibold text-amber-200">
                              Abandon
                            </span>
                          ) : (
                            <span className="shrink-0 rounded-full border border-zinc-800 bg-zinc-900 px-2 py-0.5 text-[11px] text-zinc-400">
                              {room.phase === 'PLAYING'
                                ? `${player.voteCount}/${player.requiredVotes} votes`
                                : 'En attente'}
                            </span>
                          )}
                        </div>

                        {player.card ? (
                          <div className="flex flex-1 flex-col overflow-hidden rounded-xl border border-zinc-800 bg-zinc-900/60">
                            {player.card.imageDataUrl ? (
                              <button
                                type="button"
                                onClick={() =>
                                  setZoomedCard({
                                    imageDataUrl: player.card!.imageDataUrl,
                                    pseudo: player.pseudo,
                                    label: player.card!.label,
                                  })
                                }
                                className="group relative flex h-40 items-center justify-center overflow-hidden bg-black/50 p-2"
                              >
                                <img
                                  src={player.card.imageDataUrl}
                                  alt={`Personnage de ${player.pseudo}`}
                                  className="max-h-full max-w-full rounded object-contain transition duration-300 group-hover:scale-105"
                                />
                                <span className="absolute right-2 top-2 rounded-lg bg-zinc-900/90 p-1 text-zinc-200 opacity-75 group-hover:opacity-100">
                                  <Maximize2 className="h-3.5 w-3.5" />
                                </span>
                              </button>
                            ) : (
                              <div className="flex h-40 items-center justify-center bg-black/50 px-3 text-center text-xs text-zinc-400">
                                Mot secret (sans image)
                              </div>
                            )}

                            {player.card.label && (
                              <div className="border-t border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-center text-xs font-semibold text-zinc-100">
                                {player.card.label}
                              </div>
                            )}

                            <div className="flex items-center justify-center gap-1.5 border-t border-zinc-800 bg-zinc-950/80 px-2.5 py-1.5 text-[11px] text-zinc-400">
                              <UserCheck className="h-3 w-3 text-zinc-500" />
                              <span>
                                Proposée par{' '}
                                <strong className="text-zinc-200">
                                  {player.card.proposedByPseudo}
                                </strong>
                              </span>
                            </div>
                          </div>
                        ) : (
                          <div className="flex h-40 items-center justify-center rounded-xl border border-dashed border-zinc-800 bg-zinc-900/30 px-3 text-center text-xs text-zinc-500">
                            Pas encore de carte attribuée
                          </div>
                        )}
                      </article>
                    ))}
                  </div>
                </section>
              );
            })}
          </div>
        )}
      </main>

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
