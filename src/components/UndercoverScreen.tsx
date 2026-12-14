import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Check,
  Clock,
  Crown,
  Eye,
  EyeOff,
  FastForward,
  Infinity as InfinityIcon,
  Maximize2,
  MessageSquare,
  Mic,
  Play,
  ShieldAlert,
  Sparkles,
  UserCheck,
  Vote,
  X,
} from 'lucide-react';
import type { PublicPlayerView, SanitizedUndercoverState } from '../types/game';

interface UndercoverScreenProps {
  roomCode: string;
  roundNumber: number;
  viewerId: string;
  hostId: string;
  players: PublicPlayerView[];
  undercover: SanitizedUndercoverState;
  onNextSpeaker: (clue?: string) => void;
  onSkipDiscussion: () => void;
  onCastVote: (targetPlayerId: string) => void;
  onCloseVoting: () => void;
  onStartNewRound: () => void;
}

const SPEAKING_TOTAL_MS = 30_000;
const DISCUSSION_TOTAL_MS = 60_000;

function formatMmSs(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function UndercoverScreen({
  roundNumber,
  viewerId,
  hostId,
  players,
  undercover,
  onNextSpeaker,
  onSkipDiscussion,
  onCastVote,
  onCloseVoting,
  onStartNewRound,
}: UndercoverScreenProps) {
  const [isSecretHidden, setIsSecretHidden] = useState(false);
  const [clueDraft, setClueDraft] = useState('');
  const [remainingMs, setRemainingMs] = useState<number>(0);
  const [zoomedMedia, setZoomedMedia] = useState<{ src: string; title: string } | null>(null);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  const isHost = viewerId === hostId;
  const connectedPlayers = useMemo(() => players.filter((p) => p.connected), [players]);
  const playersById = useMemo(
    () => new Map(players.map((p) => [p.id, p])),
    [players]
  );

  // Mise à jour fluide du chronomètre (30s par joueur / 1min de discussion)
  useEffect(() => {
    const endsAt = undercover.phaseEndsAt;
    if (endsAt === null) {
      setRemainingMs(0);
      return;
    }
    const update = () => {
      setRemainingMs(Math.max(0, endsAt - Date.now()));
    };
    update();
    const id = window.setInterval(update, 150);
    return () => window.clearInterval(id);
  }, [undercover.phaseEndsAt, undercover.subPhase, undercover.currentSpeakerId]);

  useEffect(() => {
    setClueDraft('');
  }, [undercover.currentSpeakerId, undercover.speakingRound, roundNumber]);

  const isViewerTurn = undercover.currentSpeakerId === viewerId;
  const canAdvanceSpeaker = isViewerTurn || isHost;
  const remainingSec = Math.ceil(remainingMs / 1000);

  const speakingProgressPct =
    undercover.subPhase === 'SPEAKING' && undercover.phaseEndsAt
      ? Math.max(0, Math.min(100, (remainingMs / SPEAKING_TOTAL_MS) * 100))
      : 0;

  const discussionProgressPct =
    undercover.subPhase === 'DISCUSSION' && undercover.phaseEndsAt
      ? Math.max(0, Math.min(100, (remainingMs / DISCUSSION_TOTAL_MS) * 100))
      : 0;

  const myVoteTargetId = undercover.votesByVoterId[viewerId] ?? null;

  const votesForTarget = useMemo(() => {
    const grouped = new Map<string, string[]>();
    for (const [voterId, targetId] of Object.entries(undercover.votesByVoterId)) {
      const voterPseudo = playersById.get(voterId)?.pseudo ?? 'Joueur';
      const arr = grouped.get(targetId) ?? [];
      arr.push(voterPseudo);
      grouped.set(targetId, arr);
    }
    return grouped;
  }, [undercover.votesByVoterId, playersById]);

  const handleSubmitSpeaker = (e: FormEvent) => {
    e.preventDefault();
    if (!canAdvanceSpeaker) return;
    onNextSpeaker(clueDraft.trim() || undefined);
    setClueDraft('');
  };

  const renderWordImage = (
    url: string | undefined,
    word: string,
    keySuffix: string,
    compact = false
  ) => {
    const imgKey = `${word}_${keySuffix}`;
    if (!url || failedImages[imgKey]) {
      return (
        <div
          className={`flex flex-col items-center justify-center rounded-2xl border border-zinc-800 bg-zinc-950/90 text-center ${
            compact ? 'h-28 w-28 p-2' : 'h-36 w-36 p-3 sm:h-40 sm:w-40'
          }`}
        >
          <Sparkles className="mb-1.5 h-6 w-6 text-zinc-500" />
          <span className="line-clamp-2 text-xs font-bold text-zinc-300">{word}</span>
        </div>
      );
    }

    return (
      <button
        type="button"
        onClick={() => setZoomedMedia({ src: url, title: word })}
        title="Cliquer pour agrandir"
        className={`group relative overflow-hidden rounded-2xl border border-zinc-700/80 bg-zinc-950 shadow-lg transition hover:border-zinc-400 ${
          compact ? 'h-28 w-28' : 'h-36 w-36 sm:h-40 sm:w-40'
        }`}
      >
        <img
          src={url}
          alt={word}
          referrerPolicy="no-referrer"
          onError={() => setFailedImages((prev) => ({ ...prev, [imgKey]: true }))}
          className="h-full w-full bg-zinc-950 object-contain p-1 transition duration-300 group-hover:scale-105"
        />
        <span className="absolute bottom-1.5 right-1.5 rounded-lg bg-zinc-950/80 p-1 text-zinc-200 opacity-0 transition group-hover:opacity-100">
          <Maximize2 className="h-3.5 w-3.5" />
        </span>
      </button>
    );
  };

  return (
    <>
      <div className="mx-auto flex w-full max-w-6xl flex-col gap-5 px-4 py-6 sm:px-6 lg:pr-[20rem] 2xl:pr-6">
        {/* Ligne supérieure : Carte secrète du joueur + État de la manche */}
        <div className="grid gap-5 lg:grid-cols-[320px_1fr]">
          {/* Carte Secrète du joueur (Mot + Image) */}
          <section
            data-testid="uc-secret-card"
            className="flex flex-col justify-between rounded-3xl border border-zinc-700/80 bg-zinc-900/85 p-5 shadow-2xl"
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-zinc-700 bg-zinc-950 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-zinc-300">
                  Manche {roundNumber} • Undercover
                </span>
                <h2 className="mt-2 text-xs font-semibold uppercase tracking-widest text-zinc-400">
                  Ton mot secret
                </h2>
              </div>

              <button
                type="button"
                data-testid="uc-toggle-secret"
                onClick={() => setIsSecretHidden((prev) => !prev)}
                className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-700 bg-zinc-950 px-2.5 py-1.5 text-xs font-medium text-zinc-300 transition hover:border-zinc-500 hover:text-white"
              >
                {isSecretHidden ? (
                  <>
                    <Eye className="h-3.5 w-3.5" />
                    <span>Afficher</span>
                  </>
                ) : (
                  <>
                    <EyeOff className="h-3.5 w-3.5" />
                    <span>Masquer</span>
                  </>
                )}
              </button>
            </div>

            <div className="my-4 flex flex-col items-center justify-center text-center">
              {isSecretHidden ? (
                <div className="flex h-48 w-full flex-col items-center justify-center rounded-2xl border border-dashed border-zinc-700 bg-zinc-950/70 p-4">
                  <EyeOff className="mb-2 h-8 w-8 text-zinc-500" />
                  <p className="text-xs font-medium text-zinc-400">
                    Mot secret masqué pour éviter les regards indiscrets
                  </p>
                </div>
              ) : (
                <>
                  {renderWordImage(undercover.myWordImageUrl, undercover.myWord, 'secret')}
                  <div
                    data-testid="uc-my-word"
                    className="mt-3 rounded-xl border border-zinc-700/70 bg-zinc-950 px-4 py-2 text-xl font-black tracking-tight text-zinc-50 shadow-inner"
                  >
                    {undercover.myWord}
                  </div>
                </>
              )}
            </div>

            <p className="text-center text-[11px] leading-relaxed text-zinc-400">
              Donne un indice à l&apos;oral sans te trahir — et démasque celui qui n&apos;a pas le même mot !
            </p>
          </section>

          {/* Panneau principal selon la sous-phase */}
          <section className="flex flex-col justify-between rounded-3xl border border-zinc-800 bg-zinc-900/80 p-5 shadow-2xl sm:p-6">
            {/* SOUS-PHASE 1 : TOUR DE PAROLE (30s par joueur, 3 rounds) */}
            {undercover.subPhase === 'SPEAKING' && (
              <div data-testid="uc-speaking-banner" className="flex h-full flex-col justify-between gap-5">
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-zinc-700 bg-zinc-950 px-3 py-1 text-xs font-bold text-zinc-200">
                        <Mic className="h-3.5 w-3.5 text-emerald-400" />
                        Tour {undercover.speakingRound} / {undercover.totalSpeakingRounds}
                      </span>
                      <span className="text-xs text-zinc-400">30s par personne</span>
                    </div>

                    <div
                      data-testid="uc-timer"
                      className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1 font-mono text-sm font-extrabold ${
                        remainingSec <= 5
                          ? 'border-rose-500/50 bg-rose-500/20 text-rose-200 animate-pulse'
                          : 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200'
                      }`}
                    >
                      <Clock className="h-4 w-4" />
                      <span>{remainingSec}s</span>
                    </div>
                  </div>

                  {/* Barre de progression 30s */}
                  <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-zinc-950">
                    <div
                      className={`h-full transition-all duration-150 ${
                        remainingSec <= 5 ? 'bg-rose-400' : 'bg-emerald-400'
                      }`}
                      style={{ width: `${speakingProgressPct}%` }}
                    />
                  </div>

                  {/* Annonce géante de qui doit dire un mot */}
                  <div
                    className={`mt-5 rounded-2xl border p-5 text-center transition ${
                      isViewerTurn
                        ? 'border-emerald-400/60 bg-emerald-500/15 shadow-[0_0_24px_rgba(16,185,129,0.12)]'
                        : 'border-zinc-700 bg-zinc-950/75'
                    }`}
                  >
                    <p className="text-xs font-bold uppercase tracking-widest text-zinc-400">
                      Prise de parole en cours
                    </p>
                    <h1
                      data-testid="uc-current-speaker-text"
                      className="mt-1.5 text-2xl font-extrabold text-zinc-50 sm:text-3xl"
                    >
                      {isViewerTurn
                        ? "C'est À TOI de dire un mot !"
                        : `C'est au tour de ${undercover.currentSpeakerPseudo ?? '...'} de dire un mot !`}
                    </h1>
                    <p className="mt-1 text-xs text-zinc-300">
                      {isViewerTurn
                        ? 'Dis un mot ou une courte expression à l’oral avant la fin des 30 secondes.'
                        : 'Écoute attentivement sa réaction et son indice.'}
                    </p>
                  </div>

                  {/* Ordre de passage */}
                  <div className="mt-4">
                    <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                      Ordre de passage — Tour {undercover.speakingRound}
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {undercover.turnOrder.map((pid, idx) => {
                        const player = playersById.get(pid);
                        if (!player || !player.connected) return null;
                        const isActive = pid === undercover.currentSpeakerId;
                        const hasSpoken = undercover.spokenPlayerIds.includes(pid);
                        return (
                          <span
                            key={pid}
                            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                              isActive
                                ? 'border-emerald-400 bg-emerald-500/20 text-emerald-100 ring-2 ring-emerald-400/30'
                                : hasSpoken
                                  ? 'border-zinc-800 bg-zinc-950/60 text-zinc-500'
                                  : 'border-zinc-800 bg-zinc-950 text-zinc-200'
                            }`}
                          >
                            <span className="font-mono text-[10px] opacity-70">{idx + 1}.</span>
                            <span>{player.pseudo}</span>
                            {hasSpoken && <Check className="h-3.5 w-3.5 text-emerald-400" />}
                            {isActive && (
                              <span className="h-2 w-2 rounded-full bg-emerald-400 animate-ping" />
                            )}
                          </span>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* Contrôle pour valider son mot et passer au joueur suivant */}
                {canAdvanceSpeaker ? (
                  <form
                    onSubmit={handleSubmitSpeaker}
                    className="mt-2 flex flex-col gap-2.5 border-t border-zinc-800 pt-4 sm:flex-row sm:items-center"
                  >
                    <input
                      type="text"
                      maxLength={40}
                      value={clueDraft}
                      onChange={(e) => setClueDraft(e.target.value)}
                      data-testid="uc-clue-input"
                      placeholder="Noter le mot dit (facultatif)..."
                      className="flex-1 rounded-xl border border-zinc-700 bg-zinc-950 px-3.5 py-2.5 text-sm text-zinc-100 placeholder-zinc-500 outline-none focus:border-zinc-400"
                    />
                    <button
                      type="submit"
                      data-testid="uc-next-speaker-btn"
                      className="inline-flex shrink-0 items-center justify-center gap-2 rounded-xl bg-zinc-100 px-5 py-2.5 text-sm font-bold text-zinc-950 shadow transition hover:bg-white"
                    >
                      <Check className="h-4 w-4" />
                      <span>
                        {isViewerTurn ? 'Mot dit — Joueur suivant' : 'Passer au suivant (Hôte)'}
                      </span>
                    </button>
                  </form>
                ) : (
                  <div className="border-t border-zinc-800 pt-4 text-center text-xs text-zinc-400">
                    En attente de {undercover.currentSpeakerPseudo ?? 'la fin du tour'}...
                  </div>
                )}
              </div>
            )}

            {/* SOUS-PHASE 2 : DISCUSSION (1 MINUTE entre Tour 1→2 et Tour 2→3) */}
            {undercover.subPhase === 'DISCUSSION' && (
              <div data-testid="uc-discussion-banner" className="flex h-full flex-col justify-between gap-5">
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/40 bg-amber-500/15 px-3 py-1 text-xs font-bold text-amber-200">
                      <MessageSquare className="h-3.5 w-3.5" />
                      Débat entre le Tour {undercover.speakingRound} et le Tour{' '}
                      {undercover.speakingRound + 1}
                    </span>
                    <div
                      data-testid="uc-timer"
                      className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/40 bg-amber-500/15 px-3.5 py-1 font-mono text-sm font-extrabold text-amber-200"
                    >
                      <Clock className="h-4 w-4" />
                      <span>{formatMmSs(remainingMs)}</span>
                    </div>
                  </div>

                  <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-zinc-950">
                    <div
                      className="h-full bg-amber-400 transition-all duration-150"
                      style={{ width: `${discussionProgressPct}%` }}
                    />
                  </div>

                  <div className="mt-5 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-5 text-center">
                    <h2 className="text-2xl font-extrabold text-zinc-50">
                      1 minute de discussion !
                    </h2>
                    <p className="mt-1.5 text-sm text-zinc-300">
                      Débattez ensemble des indices donnés au Tour {undercover.speakingRound}. Le Tour{' '}
                      {undercover.speakingRound + 1} démarrera automatiquement à la fin du chrono.
                    </p>
                  </div>

                  {undercover.clues.length > 0 && (
                    <div className="mt-4 rounded-2xl border border-zinc-800 bg-zinc-950/60 p-3.5">
                      <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                        Indices notés
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {undercover.clues.map((c, idx) => (
                          <span
                            key={`${c.round}_${c.playerId}_${idx}`}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1 text-xs text-zinc-200"
                          >
                            <span className="text-[10px] font-bold text-zinc-500">T{c.round}</span>
                            <span className="font-semibold text-zinc-300">{c.pseudo} :</span>
                            <span className="text-amber-200">{c.clue}</span>
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {isHost && (
                  <div className="flex justify-center border-t border-zinc-800 pt-4">
                    <button
                      type="button"
                      data-testid="uc-skip-discussion-btn"
                      onClick={onSkipDiscussion}
                      className="inline-flex items-center gap-2 rounded-xl border border-zinc-700 bg-zinc-800 px-5 py-2.5 text-sm font-semibold text-zinc-100 transition hover:bg-zinc-700"
                    >
                      <FastForward className="h-4 w-4" />
                      <span>Passer directement au Tour {undercover.speakingRound + 1}</span>
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* SOUS-PHASE 3 : VOTE FINAL (TEMPS INFINI) */}
            {undercover.subPhase === 'VOTING' && (
              <div data-testid="uc-voting-banner" className="flex h-full flex-col justify-between gap-5">
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <span className="inline-flex items-center gap-1.5 rounded-full border border-zinc-700 bg-zinc-950 px-3 py-1 text-xs font-bold text-zinc-100">
                      <Vote className="h-3.5 w-3.5 text-zinc-300" />
                      Vote final — Qui est l&apos;imposteur ?
                    </span>

                    <div className="flex items-center gap-2">
                      <span
                        data-testid="uc-infinite-timer"
                        className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/40 bg-emerald-500/15 px-3 py-1 text-xs font-bold text-emerald-200"
                      >
                        <InfinityIcon className="h-4 w-4" />
                        <span>Temps illimité</span>
                      </span>
                      <span className="rounded-full border border-zinc-800 bg-zinc-950 px-3 py-1 text-xs font-semibold text-zinc-300">
                        {undercover.votedCount} / {undercover.totalVoters} ont voté
                      </span>
                    </div>
                  </div>

                  <p className="mt-3 text-xs text-zinc-400">
                    Les 3 tours de parole sont terminés. Prenez tout le temps nécessaire pour voter ! La révélation démarre dès que tout le monde a voté.
                  </p>

                  <div className="mt-4 grid gap-3 sm:grid-cols-2">
                    {connectedPlayers.map((p) => {
                      const isSelf = p.id === viewerId;
                      const isSelected = myVoteTargetId === p.id;
                      const votersForThis = votesForTarget.get(p.id) ?? [];

                      return (
                        <button
                          key={p.id}
                          type="button"
                          disabled={isSelf}
                          data-testid={`uc-vote-card-${p.pseudo}`}
                          onClick={() => onCastVote(p.id)}
                          className={`flex flex-col justify-between rounded-2xl border p-3.5 text-left transition ${
                            isSelf
                              ? 'cursor-not-allowed border-zinc-800/70 bg-zinc-950/40 opacity-60'
                              : isSelected
                                ? 'border-rose-400 bg-rose-500/15 ring-2 ring-rose-400/30'
                                : 'border-zinc-800 bg-zinc-950/75 hover:border-zinc-500'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2.5">
                              <div
                                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-zinc-700 bg-gradient-to-br ${p.avatarColor} text-xs font-bold text-zinc-100`}
                              >
                                {p.pseudo.charAt(0).toUpperCase()}
                              </div>
                              <div>
                                <div className="flex items-center gap-1.5 font-semibold text-zinc-100">
                                  <span>{p.pseudo}</span>
                                  {p.isHost && <Crown className="h-3.5 w-3.5 text-amber-400" />}
                                  {isSelf && (
                                    <span className="rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] text-zinc-300">
                                      Toi
                                    </span>
                                  )}
                                </div>
                                <span className="text-[11px] text-zinc-400">
                                  {isSelf
                                    ? 'Impossible de voter pour toi'
                                    : isSelected
                                      ? 'Ton vote actuel ✓'
                                      : 'Cliquer pour voter contre'}
                                </span>
                              </div>
                            </div>

                            {votersForThis.length > 0 && (
                              <span className="rounded-full border border-rose-500/40 bg-rose-500/20 px-2 py-0.5 font-mono text-xs font-bold text-rose-200">
                                {votersForThis.length} vote{votersForThis.length > 1 ? 's' : ''}
                              </span>
                            )}
                          </div>

                          {votersForThis.length > 0 && (
                            <div className="mt-2 flex flex-wrap gap-1">
                              {votersForThis.map((vp, i) => (
                                <span
                                  key={`${p.id}_v_${i}`}
                                  className="rounded-md bg-zinc-900 px-1.5 py-0.5 text-[10px] text-zinc-300"
                                >
                                  {vp}
                                </span>
                              ))}
                            </div>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {isHost && (
                  <div className="flex justify-center border-t border-zinc-800 pt-4">
                    <button
                      type="button"
                      disabled={undercover.votedCount === 0}
                      data-testid="uc-close-voting-btn"
                      onClick={onCloseVoting}
                      className="inline-flex items-center gap-2 rounded-xl bg-zinc-100 px-5 py-2.5 text-sm font-bold text-zinc-950 transition hover:bg-white disabled:cursor-not-allowed disabled:opacity-40"
                    >
                      <UserCheck className="h-4 w-4" />
                      <span>Clôturer les votes et révéler</span>
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* SOUS-PHASE 4 : RÉVÉLATION */}
            {undercover.subPhase === 'REVEAL' && undercover.reveal && (
              <div data-testid="uc-reveal-panel" className="flex h-full flex-col justify-between gap-5">
                <div>
                  <div
                    className={`rounded-2xl border p-5 text-center ${
                      undercover.reveal.winner === 'civils'
                        ? 'border-emerald-500/50 bg-emerald-500/15'
                        : 'border-rose-500/50 bg-rose-500/15'
                    }`}
                  >
                    <p className="text-xs font-bold uppercase tracking-widest text-zinc-300">
                      Fin de la manche Undercover
                    </p>
                    <h2 className="mt-1 text-2xl font-black text-zinc-50 sm:text-3xl">
                      {undercover.reveal.winner === 'civils'
                        ? 'Victoire des Civils ! 🎉'
                        : "Victoire de l'Imposteur ! 🕵️"}
                    </h2>
                    <p className="mt-1.5 text-sm text-zinc-200">
                      {undercover.reveal.isTie
                        ? `Égalité aux votes ! L'imposteur était ${undercover.reveal.impostorPseudo}.`
                        : undercover.reveal.winner === 'civils'
                          ? `${undercover.reveal.eliminatedPseudo} a été démasqué(e) à la majorité !`
                          : `${undercover.reveal.eliminatedPseudo ?? 'Personne'} a été éliminé(e)... L'imposteur était ${undercover.reveal.impostorPseudo} !`}
                    </p>
                  </div>

                  {/* Comparatif Mot Civil vs Mot Imposteur avec leurs images */}
                  <div className="mt-5 grid gap-4 sm:grid-cols-2">
                    <div className="flex items-center gap-4 rounded-2xl border border-emerald-500/35 bg-zinc-950/80 p-4">
                      {renderWordImage(
                        undercover.reveal.civilImageUrl,
                        undercover.reveal.civilWord,
                        'reveal_civil',
                        true
                      )}
                      <div className="min-w-0">
                        <span className="inline-block rounded-full border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-emerald-200">
                          Mot des Civils
                        </span>
                        <p className="mt-1.5 break-words text-lg font-extrabold text-zinc-50">
                          {undercover.reveal.civilWord}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-4 rounded-2xl border border-rose-500/40 bg-zinc-950/80 p-4">
                      {renderWordImage(
                        undercover.reveal.undercoverImageUrl,
                        undercover.reveal.undercoverWord,
                        'reveal_impostor',
                        true
                      )}
                      <div className="min-w-0">
                        <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/40 bg-rose-500/15 px-2.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-rose-200">
                          <ShieldAlert className="h-3 w-3" />
                          Imposteur : {undercover.reveal.impostorPseudo}
                        </span>
                        <p className="mt-1.5 break-words text-lg font-extrabold text-zinc-50">
                          {undercover.reveal.undercoverWord}
                        </p>
                      </div>
                    </div>
                  </div>

                  {undercover.reveal.voteBreakdown.length > 0 && (
                    <div className="mt-4 rounded-2xl border border-zinc-800 bg-zinc-950/60 p-3.5">
                      <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                        Détail des votes
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {undercover.reveal.voteBreakdown.map((vb, i) => (
                          <span
                            key={`${vb.voterId}_${i}`}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1 text-xs text-zinc-200"
                          >
                            <span className="font-semibold">{vb.voterPseudo}</span>
                            <span className="text-zinc-500">→</span>
                            <span
                              className={
                                vb.targetId === undercover.reveal?.impostorId
                                  ? 'font-bold text-emerald-300'
                                  : 'font-medium text-rose-300'
                              }
                            >
                              {vb.targetPseudo}
                            </span>
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {isHost ? (
                  <div className="flex justify-center border-t border-zinc-800 pt-4">
                    <button
                      type="button"
                      data-testid="uc-new-round-btn"
                      onClick={onStartNewRound}
                      className="inline-flex items-center gap-2 rounded-2xl bg-zinc-100 px-6 py-3 text-sm font-bold text-zinc-950 shadow transition hover:bg-white"
                    >
                      <Play className="h-4 w-4 fill-current" />
                      <span>Nouvelle manche Undercover</span>
                    </button>
                  </div>
                ) : (
                  <div className="border-t border-zinc-800 pt-4 text-center text-xs text-zinc-400">
                    En attente que l&apos;hôte lance la manche suivante...
                  </div>
                )}
              </div>
            )}
          </section>
        </div>
      </div>

      {/* Lightbox plein écran */}
      {zoomedMedia && (
        <div
          onClick={() => setZoomedMedia(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative flex max-w-lg flex-col items-center rounded-3xl border border-zinc-700 bg-zinc-900 p-4 shadow-2xl"
          >
            <button
              type="button"
              onClick={() => setZoomedMedia(null)}
              aria-label="Fermer"
              className="absolute right-3 top-3 rounded-full bg-zinc-950/90 p-1.5 text-zinc-300 hover:text-white"
            >
              <X className="h-5 w-5" />
            </button>
            <img
              src={zoomedMedia.src}
              alt={zoomedMedia.title}
              referrerPolicy="no-referrer"
              className="max-h-[70vh] w-auto rounded-2xl object-contain"
            />
            <p className="mt-3 text-lg font-extrabold text-zinc-100">{zoomedMedia.title}</p>
          </div>
        </div>
      )}
    </>
  );
}
