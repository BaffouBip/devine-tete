import { useState, type FormEvent } from 'react';
import {
  AlertCircle,
  ArrowRight,
  HelpCircle,
  Images,
  Loader2,
  PlusCircle,
  RefreshCw,
  RotateCcw,
  Users,
  X,
} from 'lucide-react';
import { generateRoomCode, getRoomCodeFromUrl, normalizeRoomCode } from '../utils/roomCode';
import type { StoredSession } from '../utils/sessionUtils';

interface HomeScreenProps {
  defaultPseudo: string;
  isConnecting: boolean;
  connectionStatusText: string;
  errorMessage: string | null;
  restorableSession: StoredSession | null;
  onCreateRoom: (pseudo: string, roomCode: string) => Promise<boolean>;
  onJoinRoom: (pseudo: string, roomCode: string, reconnectPlayerId?: string) => Promise<boolean>;
  onDismissSession: () => void;
  onClearError: () => void;
}

export function HomeScreen({
  defaultPseudo,
  isConnecting,
  connectionStatusText,
  errorMessage,
  restorableSession,
  onCreateRoom,
  onJoinRoom,
  onDismissSession,
  onClearError,
}: HomeScreenProps) {
  const urlRoomCode = getRoomCodeFromUrl();

  const [pseudo, setPseudo] = useState(defaultPseudo);
  const [createCode, setCreateCode] = useState<string>(() => generateRoomCode());
  const [joinCode, setJoinCode] = useState<string>(() => urlRoomCode ?? '');
  const [localError, setLocalError] = useState<string | null>(null);

  const displayedError = localError || errorMessage;

  const validatePseudo = (): boolean => {
    const clean = pseudo.trim().replace(/\s+/g, ' ');
    if (clean.length < 2 || clean.length > 20) {
      setLocalError('Votre pseudo doit contenir entre 2 et 20 caractères.');
      return false;
    }
    setLocalError(null);
    onClearError();
    return true;
  };

  const handleCreateSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (isConnecting || !validatePseudo()) return;
    await onCreateRoom(pseudo, createCode);
  };

  const handleJoinSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (isConnecting || !validatePseudo()) return;
    const normalized = normalizeRoomCode(joinCode);
    if (normalized.length < 3) {
      setLocalError('Veuillez saisir une clé de salle valide (minimum 3 caractères).');
      return;
    }
    await onJoinRoom(pseudo, normalized);
  };

  const handleRestoreSession = async () => {
    if (!restorableSession || isConnecting) return;
    setLocalError(null);
    onClearError();
    if (restorableSession.role === 'host') {
      await onCreateRoom(restorableSession.pseudo, restorableSession.roomCode);
    } else {
      await onJoinRoom(
        restorableSession.pseudo,
        restorableSession.roomCode,
        restorableSession.playerId
      );
    }
  };

  return (
    <div className="mx-auto flex w-full max-w-4xl flex-col gap-6 px-4 py-8 sm:px-6 sm:py-12">
      {/* Bannière héro */}
      <section className="text-center">
        <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-violet-400/30 bg-violet-500/10 px-3.5 py-1 text-xs font-medium text-violet-200">
          <span>100 % gratuit • Sans inscription • Multijoueur temps réel</span>
        </div>
        <h1 className="bg-gradient-to-r from-white via-cyan-100 to-violet-200 bg-clip-text text-4xl font-extrabold tracking-tight text-transparent sm:text-5xl">
          Qui suis-je ? / Devine-Tête
        </h1>
        <p className="mx-auto mt-3 max-w-2xl text-sm text-slate-300 sm:text-base">
          Le célèbre jeu du Post-it sur le front, réinventé avec vos propres images, mèmes et photos.
          Créez une salle en un clic et jouez entre amis depuis n&apos;importe où !
        </p>
      </section>

      {/* Bannière de récupération en cas de rafraîchissement accidentel */}
      {restorableSession && (
        <div className="flex flex-col justify-between gap-4 rounded-2xl border border-amber-400/30 bg-amber-500/10 p-4 backdrop-blur-md sm:flex-row sm:items-center">
          <div className="text-sm text-amber-100">
            <p className="font-semibold">
              {restorableSession.role === 'host'
                ? `Rafraîchissement détecté — Vous étiez l'hôte de la salle ${restorableSession.roomCode}`
                : `Session précédente détectée — Salle ${restorableSession.roomCode} (${restorableSession.pseudo})`}
            </p>
            <p className="mt-0.5 text-xs text-amber-200/80">
              {restorableSession.role === 'host'
                ? 'La salle WebRTC a été fermée lors du rechargement. Vous pouvez la rouvrir avec le même code.'
                : 'Votre identifiant joueur a été conservé pour tenter une reconnexion directe.'}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <button
              type="button"
              disabled={isConnecting}
              onClick={handleRestoreSession}
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-500 px-3.5 py-2 text-xs font-semibold text-slate-950 transition hover:bg-amber-400 disabled:opacity-50"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              {restorableSession.role === 'host' ? 'Rouvrir la salle' : 'Rejoindre la salle'}
            </button>
            <button
              type="button"
              onClick={onDismissSession}
              className="rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs font-medium text-slate-300 hover:bg-white/10"
            >
              Ignorer
            </button>
          </div>
        </div>
      )}

      {/* Alerte d'erreur */}
      {displayedError && (
        <div
          role="alert"
          data-testid="home-error-alert"
          className="flex items-start justify-between gap-3 rounded-2xl border border-rose-500/40 bg-rose-500/15 p-4 text-sm text-rose-100 backdrop-blur-md"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-rose-400" />
            <span>{displayedError}</span>
          </div>
          <button
            type="button"
            onClick={() => {
              setLocalError(null);
              onClearError();
            }}
            aria-label="Fermer l'alerte"
            className="rounded-lg p-1 text-rose-200 hover:bg-rose-500/20"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {/* Champ Pseudo */}
      <div className="rounded-2xl border border-white/10 bg-slate-900/65 p-5 shadow-xl backdrop-blur-xl sm:p-6">
        <label htmlFor="pseudo-input" className="block text-sm font-semibold text-slate-200">
          Votre pseudo <span className="text-rose-400">*</span>
        </label>
        <p className="mt-0.5 text-xs text-slate-400">
          Entre 2 et 20 caractères. Visible par tous les joueurs de la salle.
        </p>
        <input
          id="pseudo-input"
          data-testid="pseudo-input"
          type="text"
          maxLength={20}
          value={pseudo}
          disabled={isConnecting}
          onChange={(e) => {
            setPseudo(e.target.value);
            if (localError) setLocalError(null);
          }}
          placeholder="Ex : Alice, CapitaineNemo..."
          className="mt-2.5 w-full rounded-xl border border-white/15 bg-slate-950/70 px-4 py-3 text-base text-white placeholder-slate-500 outline-none transition focus:border-cyan-400 focus:ring-2 focus:ring-cyan-400/25 disabled:opacity-60"
        />
      </div>

      {/* Deux options : Créer ou Rejoindre */}
      <div className="grid gap-5 md:grid-cols-2">
        {/* Créer une salle */}
        <form
          onSubmit={handleCreateSubmit}
          className="flex flex-col justify-between rounded-2xl border border-violet-400/25 bg-slate-900/65 p-6 shadow-xl backdrop-blur-xl"
        >
          <div>
            <div className="mb-3 flex items-center gap-2.5">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-violet-500/20 text-violet-300">
                <PlusCircle className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-lg font-bold text-white">Créer une salle</h2>
                <p className="text-xs text-slate-400">Vous serez l&apos;hôte de la partie</p>
              </div>
            </div>

            <label
              htmlFor="create-room-code-input"
              className="mt-4 block text-xs font-medium uppercase tracking-wider text-slate-400"
            >
              Clé de la salle (personnalisable)
            </label>
            <div className="mt-1.5 flex gap-2">
              <input
                id="create-room-code-input"
                data-testid="create-room-code-input"
                type="text"
                maxLength={20}
                value={createCode}
                disabled={isConnecting}
                onChange={(e) => setCreateCode(e.target.value.toUpperCase())}
                placeholder="EX : LION-482"
                className="w-full rounded-xl border border-white/15 bg-slate-950/70 px-3.5 py-2.5 font-mono text-sm font-semibold tracking-wider text-violet-200 placeholder-slate-500 outline-none transition focus:border-violet-400 focus:ring-2 focus:ring-violet-400/25 disabled:opacity-60"
              />
              <button
                type="button"
                disabled={isConnecting}
                onClick={() => setCreateCode(generateRoomCode())}
                data-testid="regenerate-code-btn"
                title="Générer un nouveau code"
                className="flex shrink-0 items-center justify-center rounded-xl border border-white/15 bg-white/5 px-3 text-slate-300 transition hover:bg-white/10 hover:text-white disabled:opacity-50"
              >
                <RefreshCw className="h-4 w-4" />
              </button>
            </div>
          </div>

          <button
            type="submit"
            disabled={isConnecting}
            data-testid="create-room-btn"
            className="mt-6 flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 to-fuchsia-600 px-5 py-3 text-sm font-semibold text-white shadow-lg shadow-violet-600/25 transition hover:from-violet-500 hover:to-fuchsia-500 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isConnecting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Connexion en cours...</span>
              </>
            ) : (
              <>
                <span>Créer la salle</span>
                <ArrowRight className="h-4 w-4" />
              </>
            )}
          </button>
        </form>

        {/* Rejoindre une salle */}
        <form
          onSubmit={handleJoinSubmit}
          className="flex flex-col justify-between rounded-2xl border border-cyan-400/25 bg-slate-900/65 p-6 shadow-xl backdrop-blur-xl"
        >
          <div>
            <div className="mb-3 flex items-center gap-2.5">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-cyan-500/20 text-cyan-300">
                <Users className="h-5 w-5" />
              </div>
              <div>
                <h2 className="text-lg font-bold text-white">Rejoindre une salle</h2>
                <p className="text-xs text-slate-400">
                  {urlRoomCode
                    ? 'Code pré-rempli via le lien d’invitation'
                    : 'Entrez le code partagé par l’hôte'}
                </p>
              </div>
            </div>

            <label
              htmlFor="join-room-code-input"
              className="mt-4 block text-xs font-medium uppercase tracking-wider text-slate-400"
            >
              Clé de room
            </label>
            <input
              id="join-room-code-input"
              data-testid="join-room-code-input"
              type="text"
              maxLength={20}
              value={joinCode}
              disabled={isConnecting}
              onChange={(e) => setJoinCode(e.target.value.toUpperCase())}
              placeholder="EX : LION-482"
              className="mt-1.5 w-full rounded-xl border border-white/15 bg-slate-950/70 px-3.5 py-2.5 font-mono text-sm font-semibold tracking-wider text-cyan-200 placeholder-slate-500 outline-none transition focus:border-cyan-400 focus:ring-2 focus:ring-cyan-400/25 disabled:opacity-60"
            />
          </div>

          <button
            type="submit"
            disabled={isConnecting}
            data-testid="join-room-btn"
            className="mt-6 flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-600 to-emerald-600 px-5 py-3 text-sm font-semibold text-white shadow-lg shadow-cyan-600/20 transition hover:from-cyan-500 hover:to-emerald-500 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isConnecting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" />
                <span>Connexion en cours...</span>
              </>
            ) : (
              <>
                <span>Rejoindre</span>
                <ArrowRight className="h-4 w-4" />
              </>
            )}
          </button>
        </form>
      </div>

      {/* Statut de connexion WebRTC */}
      {isConnecting && connectionStatusText && (
        <div
          data-testid="connection-loading-banner"
          className="flex items-center justify-center gap-2.5 rounded-xl border border-cyan-400/25 bg-cyan-500/10 px-4 py-3 text-sm text-cyan-200"
        >
          <Loader2 className="h-4 w-4 animate-spin" />
          <span>{connectionStatusText}</span>
        </div>
      )}

      {/* Rappel rapide des règles */}
      <section className="grid gap-3 pt-2 sm:grid-cols-3">
        <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
          <div className="mb-1.5 flex items-center gap-2 text-sm font-semibold text-violet-300">
            <Users className="h-4 w-4" />
            <span>1. Salon instantané</span>
          </div>
          <p className="text-xs leading-relaxed text-slate-400">
            De 2 à 8 joueurs (idéal entre 2 et 5). Partagez simplement le lien d&apos;invitation.
          </p>
        </div>
        <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
          <div className="mb-1.5 flex items-center gap-2 text-sm font-semibold text-cyan-300">
            <Images className="h-4 w-4" />
            <span>2. Propositions secrètes</span>
          </div>
          <p className="text-xs leading-relaxed text-slate-400">
            Collez (<kbd className="rounded bg-white/10 px-1">Ctrl+V</kbd>) ou importez une image
            pour chaque joueur : 1 seule est tirée au sort !
          </p>
        </div>
        <div className="rounded-xl border border-white/10 bg-white/[0.03] p-4">
          <div className="mb-1.5 flex items-center gap-2 text-sm font-semibold text-emerald-300">
            <HelpCircle className="h-4 w-4" />
            <span>3. Vote unanime</span>
          </div>
          <p className="text-xs leading-relaxed text-slate-400">
            Posez des questions à l&apos;oral. Quand tout le monde clique « Trouvé ! », votre carte
            se retourne en 3D !
          </p>
        </div>
      </section>
    </div>
  );
}
