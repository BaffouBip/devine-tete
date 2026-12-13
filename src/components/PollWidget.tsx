import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type FormEvent,
} from 'react';
import {
  BarChart3,
  Check,
  ChevronDown,
  ChevronUp,
  Clock,
  ImagePlus,
  ListPlus,
  Maximize2,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import type { PollState } from '../types/game';
import { compressImageFile } from '../utils/imageUtils';
import { ImageLightbox } from './ImageLightbox';

interface PollWidgetProps {
  pollState: PollState;
  viewerId: string;
  onCreatePoll: (
    question: string,
    options: string[],
    durationSec: number,
    imageDataUrl?: string,
    queueIfBusy?: boolean
  ) => { ok: boolean; reason?: string; queued?: boolean };
  onVotePoll: (pollId: string, optionId: string) => void;
}

const DURATION_CHOICES = [20, 30, 45, 60] as const;

export function PollWidget({
  pollState,
  viewerId,
  onCreatePoll,
  onVotePoll,
}: PollWidgetProps) {
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [isCreating, setIsCreating] = useState(false);
  const [queueMode, setQueueMode] = useState(false);

  const [question, setQuestion] = useState('');
  const [optionsDraft, setOptionsDraft] = useState<string[]>(['', '']);
  const [durationSec, setDurationSec] = useState<number>(45);
  const [imageDataUrl, setImageDataUrl] = useState<string | undefined>(undefined);
  const [isProcessingImg, setIsProcessingImg] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [remainingSec, setRemainingSec] = useState<number>(0);
  const [zoomImg, setZoomImg] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const activePoll = pollState.activePoll;

  useEffect(() => {
    if (!activePoll || activePoll.endsAt === null) {
      setRemainingSec(0);
      return;
    }
    const update = () => {
      setRemainingSec(Math.max(0, Math.ceil(((activePoll.endsAt ?? 0) - Date.now()) / 1000)));
    };
    update();
    const id = window.setInterval(update, 250);
    return () => window.clearInterval(id);
  }, [activePoll?.id, activePoll?.endsAt, activePoll?.status]);

  const totalVotes = useMemo(() => {
    if (!activePoll) return 0;
    return activePoll.options.reduce((sum, opt) => sum + opt.voterIds.length, 0);
  }, [activePoll]);

  const winningVoteCount = useMemo(() => {
    if (!activePoll || activePoll.status !== 'RESULT') return 0;
    return Math.max(0, ...activePoll.options.map((o) => o.voterIds.length));
  }, [activePoll]);

  const handleFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFormError(null);
    setIsProcessingImg(true);
    try {
      const res = await compressImageFile(file);
      setImageDataUrl(res.dataUrl);
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : "Impossible de charger l'image du sondage."
      );
    } finally {
      setIsProcessingImg(false);
    }
  };

  const openCreator = (asQueue: boolean) => {
    setIsCollapsed(false);
    setQueueMode(asQueue);
    setFormError(null);
    setIsCreating(true);
  };

  const resetCreator = () => {
    setQuestion('');
    setOptionsDraft(['', '']);
    setDurationSec(45);
    setImageDataUrl(undefined);
    setFormError(null);
    setIsCreating(false);
    setQueueMode(false);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    setFormError(null);

    const cleanOptions = optionsDraft.map((o) => o.trim()).filter(Boolean);
    if (question.trim().length < 2) {
      setFormError('Écris une question (min. 2 caractères).');
      return;
    }
    if (cleanOptions.length < 2) {
      setFormError('Renseigne au moins 2 choix.');
      return;
    }

    const shouldQueue = queueMode || Boolean(activePoll);
    const res = onCreatePoll(
      question,
      cleanOptions,
      durationSec,
      imageDataUrl,
      shouldQueue
    );
    if (!res.ok) {
      setFormError(res.reason ?? 'Impossible de créer le sondage.');
      return;
    }
    resetCreator();
  };

  return (
    <>
      <aside
        data-testid="poll-widget"
        aria-label="Sondages en direct"
        className="fixed right-3 top-[4.4rem] z-30 flex w-[264px] max-w-[calc(100vw-1.5rem)] flex-col overflow-hidden rounded-2xl border border-zinc-700/90 bg-zinc-900/95 shadow-2xl backdrop-blur-xl sm:w-[290px]"
      >
        {/* En-tête compact du carré Sondage */}
        <div className="flex items-center justify-between gap-2 border-b border-zinc-800 px-3 py-2">
          <div className="flex min-w-0 items-center gap-1.5">
            <BarChart3 className="h-3.5 w-3.5 shrink-0 text-sky-400" />
            <span className="truncate text-xs font-bold text-zinc-100">Sondage</span>
            {pollState.queueCount > 0 && (
              <span
                data-testid="poll-queue-badge"
                title={pollState.queuedQuestions.join(' • ')}
                className="rounded-full border border-sky-400/40 bg-sky-500/15 px-1.5 py-0.5 text-[9px] font-bold text-sky-200"
              >
                +{pollState.queueCount} en file
              </span>
            )}
          </div>

          <div className="flex items-center gap-1">
            {activePoll && !isCreating && (
              <button
                type="button"
                onClick={() => openCreator(true)}
                data-testid="poll-queue-btn"
                title="Mettre un autre sondage en file d'attente"
                className="inline-flex items-center gap-1 rounded-lg border border-zinc-700 bg-zinc-800 px-1.5 py-0.5 text-[10px] font-semibold text-zinc-200 transition hover:border-sky-400/50 hover:bg-zinc-700"
              >
                <ListPlus className="h-3 w-3 text-sky-300" />
                <span>File</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => setIsCollapsed((prev) => !prev)}
              aria-label={isCollapsed ? 'Déplier les sondages' : 'Réduire les sondages'}
              className="rounded-lg p-1 text-zinc-400 transition hover:bg-zinc-800 hover:text-white"
            >
              {isCollapsed ? (
                <ChevronDown className="h-3.5 w-3.5" />
              ) : (
                <ChevronUp className="h-3.5 w-3.5" />
              )}
            </button>
          </div>
        </div>

        {/* Aperçu ultra compact quand replié */}
        {isCollapsed ? (
          activePoll ? (
            <button
              type="button"
              onClick={() => setIsCollapsed(false)}
              className="flex items-center justify-between gap-2 px-3 py-1.5 text-left text-[11px] text-zinc-300 hover:bg-zinc-800/50"
            >
              <span className="truncate font-medium">{activePoll.question}</span>
              <span className="shrink-0 font-mono text-[10px] text-sky-300">
                {remainingSec}s
              </span>
            </button>
          ) : null
        ) : isCreating ? (
          /* Formulaire de création ou de mise en file d'attente */
          <form
            onSubmit={handleSubmit}
            data-testid="poll-creator-form"
            className="flex max-h-[340px] flex-col gap-2 overflow-y-auto p-3"
          >
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold text-zinc-200">
                {activePoll || queueMode
                  ? 'Mettre un sondage en attente'
                  : 'Nouveau sondage (max 60 s)'}
              </span>
              <button
                type="button"
                onClick={resetCreator}
                aria-label="Annuler la création"
                className="rounded p-0.5 text-zinc-400 hover:text-white"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>

            {formError && (
              <p className="rounded-lg border border-rose-500/40 bg-rose-500/15 px-2 py-1 text-[10px] text-rose-200">
                {formError}
              </p>
            )}

            <input
              type="text"
              data-testid="poll-question-input"
              maxLength={120}
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder="Ta question (ex: Qui ment ?)"
              className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-2.5 py-1.5 text-xs text-zinc-100 placeholder-zinc-500 outline-none focus:border-sky-400"
            />

            {/* Choix 1 à 4 */}
            <div className="flex flex-col gap-1.5">
              {optionsDraft.map((val, idx) => (
                <div key={idx} className="flex items-center gap-1">
                  <input
                    type="text"
                    data-testid={`poll-option-input-${idx}`}
                    maxLength={48}
                    value={val}
                    onChange={(e) => {
                      const next = [...optionsDraft];
                      next[idx] = e.target.value;
                      setOptionsDraft(next);
                    }}
                    placeholder={`Choix ${idx + 1}`}
                    className="min-w-0 flex-1 rounded-lg border border-zinc-800 bg-zinc-950 px-2.5 py-1 text-[11px] text-zinc-100 placeholder-zinc-500 outline-none focus:border-zinc-500"
                  />
                  {optionsDraft.length > 2 && (
                    <button
                      type="button"
                      onClick={() =>
                        setOptionsDraft((prev) => prev.filter((_, i) => i !== idx))
                      }
                      aria-label={`Supprimer choix ${idx + 1}`}
                      className="rounded p-1 text-zinc-500 hover:text-rose-300"
                    >
                      <Trash2 className="h-3 w-3" />
                    </button>
                  )}
                </div>
              ))}

              {optionsDraft.length < 4 && (
                <button
                  type="button"
                  onClick={() => setOptionsDraft((prev) => [...prev, ''])}
                  data-testid="poll-add-option-btn"
                  className="inline-flex items-center justify-center gap-1 rounded-lg border border-dashed border-zinc-700 py-1 text-[10px] font-semibold text-zinc-400 hover:border-zinc-500 hover:text-zinc-200"
                >
                  <Plus className="h-3 w-3" />
                  <span>Ajouter un choix</span>
                </button>
              )}
            </div>

            {/* Image optionnelle */}
            <div className="flex items-center justify-between gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleFileChange}
                className="hidden"
              />
              <button
                type="button"
                disabled={isProcessingImg}
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-950 px-2 py-1 text-[10px] font-semibold text-zinc-300 hover:border-zinc-600"
              >
                <ImagePlus className="h-3 w-3" />
                <span>{imageDataUrl ? 'Changer image' : 'Image (facultatif)'}</span>
              </button>

              {imageDataUrl && (
                <div className="flex items-center gap-1">
                  <img
                    src={imageDataUrl}
                    alt="Aperçu sondage"
                    className="h-6 w-6 rounded border border-zinc-700 object-cover"
                  />
                  <button
                    type="button"
                    onClick={() => setImageDataUrl(undefined)}
                    className="text-zinc-500 hover:text-rose-300"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              )}
            </div>

            {/* Durée (max 1 min = 60s) */}
            <div className="flex items-center justify-between gap-1 text-[10px] text-zinc-400">
              <span>Durée :</span>
              <div className="flex items-center gap-1">
                {DURATION_CHOICES.map((sec) => (
                  <button
                    key={sec}
                    type="button"
                    onClick={() => setDurationSec(sec)}
                    className={`rounded-md border px-1.5 py-0.5 font-mono font-bold transition ${
                      durationSec === sec
                        ? 'border-sky-400/60 bg-sky-500/20 text-sky-200'
                        : 'border-zinc-800 bg-zinc-950 text-zinc-400 hover:text-zinc-200'
                    }`}
                  >
                    {sec}s
                  </button>
                ))}
              </div>
            </div>

            <button
              type="submit"
              data-testid="poll-submit-btn"
              className="mt-0.5 rounded-xl bg-zinc-100 py-1.5 text-xs font-bold text-zinc-950 transition hover:bg-white"
            >
              {activePoll || queueMode ? 'Mettre en file d’attente' : 'Lancer le sondage'}
            </button>
          </form>
        ) : activePoll ? (
          /* Sondage en cours ou résultats */
          <div data-testid="poll-active-card" className="flex flex-col gap-2 p-3">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[10px] font-medium text-zinc-400">
                  Par <span className="text-zinc-200">{activePoll.authorPseudo}</span>
                </p>
                <h3 className="text-xs font-bold leading-snug text-zinc-50">
                  {activePoll.question}
                </h3>
              </div>
              <span
                data-testid="poll-countdown"
                className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[10px] font-bold ${
                  activePoll.status === 'RESULT'
                    ? 'border-amber-400/40 bg-amber-400/15 text-amber-200'
                    : remainingSec <= 10
                      ? 'border-rose-500/40 bg-rose-500/15 text-rose-200'
                      : 'border-zinc-700 bg-zinc-950 text-zinc-200'
                }`}
              >
                <Clock className="h-2.5 w-2.5" />
                <span>
                  {activePoll.status === 'RESULT' ? `Fin ${remainingSec}s` : `${remainingSec}s`}
                </span>
              </span>
            </div>

            {activePoll.imageDataUrl && (
              <button
                type="button"
                onClick={() => setZoomImg(activePoll.imageDataUrl!)}
                className="group relative flex max-h-28 w-full items-center justify-center overflow-hidden rounded-xl border border-zinc-800 bg-zinc-950"
              >
                <img
                  src={activePoll.imageDataUrl}
                  alt="Illustration du sondage"
                  className="max-h-28 w-full object-contain"
                />
                <span className="absolute right-1.5 top-1.5 rounded bg-zinc-950/75 p-1 text-zinc-300 opacity-0 group-hover:opacity-100">
                  <Maximize2 className="h-3 w-3" />
                </span>
              </button>
            )}

            <div className="flex flex-col gap-1.5">
              {activePoll.options.map((opt) => {
                const count = opt.voterIds.length;
                const pct = totalVotes > 0 ? Math.round((count / totalVotes) * 100) : 0;
                const votedByMe = opt.voterIds.includes(viewerId);
                const isWinner =
                  activePoll.status === 'RESULT' &&
                  winningVoteCount > 0 &&
                  count === winningVoteCount;

                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={activePoll.status !== 'ACTIVE'}
                    data-testid="poll-option-btn"
                    onClick={() => onVotePoll(activePoll.id, opt.id)}
                    className={`relative overflow-hidden rounded-xl border px-2.5 py-1.5 text-left text-[11px] transition disabled:cursor-default ${
                      isWinner
                        ? 'border-amber-400/60 bg-amber-400/10 text-amber-100'
                        : votedByMe
                          ? 'border-sky-400/60 bg-sky-500/10 text-white'
                          : 'border-zinc-800 bg-zinc-950/80 text-zinc-200 hover:border-zinc-600'
                    }`}
                  >
                    <span
                      className={`pointer-events-none absolute inset-y-0 left-0 transition-all duration-300 ${
                        isWinner
                          ? 'bg-amber-400/20'
                          : votedByMe
                            ? 'bg-sky-500/20'
                            : 'bg-zinc-700/30'
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                    <span className="relative flex items-center justify-between gap-2">
                      <span className="flex min-w-0 items-center gap-1 font-medium">
                        {votedByMe && <Check className="h-3 w-3 shrink-0 text-sky-300" />}
                        <span className="truncate">{opt.text}</span>
                      </span>
                      <span className="shrink-0 font-mono text-[10px] font-bold text-zinc-300">
                        {pct}% ({count})
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          /* Aucun sondage actif */
          <div className="flex flex-col items-center gap-2 p-3 text-center">
            <p className="text-[11px] text-zinc-400">
              Lance un sondage rapide (1 min max) pour animer le débat !
            </p>
            <button
              type="button"
              onClick={() => openCreator(false)}
              data-testid="poll-open-create-btn"
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-zinc-100 px-3 py-1.5 text-xs font-bold text-zinc-950 transition hover:bg-white"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Créer un sondage</span>
            </button>
          </div>
        )}
      </aside>

      {zoomImg && activePoll && (
        <ImageLightbox
          imageDataUrl={zoomImg}
          pseudo={`Sondage de ${activePoll.authorPseudo}`}
          label={activePoll.question}
          onClose={() => setZoomImg(null)}
        />
      )}
    </>
  );
}
