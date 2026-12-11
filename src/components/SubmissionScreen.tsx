import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
  type FormEvent,
} from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ClipboardPaste,
  EyeOff,
  ImagePlus,
  Link as LinkIcon,
  Loader2,
  Lock,
  Send,
  Upload,
} from 'lucide-react';
import type { SubmissionProgressView } from '../types/game';
import type { ProposalSubmitResult } from '../hooks/useGameManager';
import { compressImageFile, loadAndCompressImageUrl } from '../utils/imageUtils';

interface SubmissionScreenProps {
  viewerId: string;
  submission: SubmissionProgressView;
  onSubmitProposal: (
    targetPlayerId: string,
    imageDataUrl: string,
    label?: string
  ) => Promise<ProposalSubmitResult>;
}

export function SubmissionScreen({
  viewerId,
  submission,
  onSubmitProposal,
}: SubmissionScreenProps) {
  const isTarget = viewerId === submission.targetPlayerId;

  const [previewDataUrl, setPreviewDataUrl] = useState<string | null>(null);
  const [previewSizeKb, setPreviewSizeKb] = useState<number | null>(null);
  const [imageUrlInput, setImageUrlInput] = useState('');
  const [label, setLabel] = useState('');
  const [isDragging, setIsDragging] = useState(false);
  const [isProcessingImage, setIsProcessingImage] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Réinitialise l'éditeur à chaque changement de joueur ciblé
  useEffect(() => {
    setPreviewDataUrl(null);
    setPreviewSizeKb(null);
    setImageUrlInput('');
    setLabel('');
    setIsDragging(false);
    setIsProcessingImage(false);
    setIsSubmitting(false);
    setErrorMsg(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  }, [submission.targetPlayerId]);

  const processBlob = useCallback(async (blob: Blob) => {
    setErrorMsg(null);
    setIsProcessingImage(true);
    try {
      const result = await compressImageFile(blob);
      setPreviewDataUrl(result.dataUrl);
      setPreviewSizeKb(result.sizeKb);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Impossible de traiter cette image. Essayez un autre format.'
      );
    } finally {
      setIsProcessingImage(false);
    }
  }, []);

  const loadUrl = useCallback(async (rawUrl: string) => {
    setErrorMsg(null);
    setIsProcessingImage(true);
    try {
      const result = await loadAndCompressImageUrl(rawUrl);
      setPreviewDataUrl(result.dataUrl);
      setPreviewSizeKb(result.sizeKb);
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : "Impossible de charger l'image depuis cette URL."
      );
    } finally {
      setIsProcessingImage(false);
    }
  }, []);

  // Support global Ctrl+V / Cmd+V pour coller une image depuis le presse-papiers
  useEffect(() => {
    if (isTarget || submission.hasViewerSubmitted) return;

    const handlePaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (items) {
        for (const item of Array.from(items)) {
          if (item.type.startsWith('image/')) {
            const file = item.getAsFile();
            if (file) {
              e.preventDefault();
              void processBlob(file);
              return;
            }
          }
        }
      }

      const activeTag = document.activeElement?.tagName;
      if (activeTag === 'INPUT' || activeTag === 'TEXTAREA') {
        return;
      }

      const pastedText = e.clipboardData?.getData('text/plain')?.trim();
      if (pastedText && (/^https?:\/\//i.test(pastedText) || pastedText.startsWith('data:image/'))) {
        e.preventDefault();
        setImageUrlInput(pastedText);
        void loadUrl(pastedText);
      }
    };

    window.addEventListener('paste', handlePaste);
    return () => window.removeEventListener('paste', handlePaste);
  }, [isTarget, submission.hasViewerSubmitted, processBlob, loadUrl]);

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      void processBlob(file);
    }
  };

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = () => {
    setIsDragging(false);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      void processBlob(file);
    }
  };

  const handleUrlLoadClick = (e: FormEvent) => {
    e.preventDefault();
    if (!imageUrlInput.trim() || isProcessingImage) return;
    void loadUrl(imageUrlInput);
  };

  const handleSubmitProposal = async () => {
    if (!previewDataUrl || isSubmitting || submission.hasViewerSubmitted) return;
    setErrorMsg(null);
    setIsSubmitting(true);
    const res = await onSubmitProposal(submission.targetPlayerId, previewDataUrl, label);
    setIsSubmitting(false);
    if (!res.ok) {
      setErrorMsg(res.error ?? "Échec de l'envoi de votre proposition.");
    }
  };

  const overallPercent = Math.round(
    (submission.currentTargetNumber / Math.max(1, submission.totalTargets)) * 100
  );

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 py-8 sm:px-6">
      {/* En-tête de progression */}
      <section className="rounded-3xl border border-zinc-800 bg-zinc-900/75 p-6 shadow-xl">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold uppercase tracking-widest text-zinc-400">
              Attribution secrète des cartes
            </p>
            <h1 className="mt-1 text-xl font-bold text-zinc-100 sm:text-2xl">
              Attribution en cours pour :{' '}
              <span
                data-testid="submission-target-name"
                className="text-white underline decoration-zinc-500 underline-offset-4"
              >
                {submission.targetPseudo}
              </span>
            </h1>
          </div>

          <span
            data-testid="submission-step-counter"
            className="rounded-full border border-zinc-700 bg-zinc-950 px-3.5 py-1.5 text-xs font-bold text-zinc-200"
          >
            Joueur {submission.currentTargetNumber} / {submission.totalTargets}
          </span>
        </div>

        <div className="mt-4 h-2 w-full overflow-hidden rounded-full bg-zinc-800">
          <div
            className="h-full rounded-full bg-zinc-100 transition-all duration-500"
            style={{ width: `${overallPercent}%` }}
          />
        </div>
      </section>

      {/* Cas A : Le joueur actuel est la cible (il ne doit RIEN voir) */}
      {isTarget ? (
        <section
          data-testid="target-waiting-view"
          className="flex flex-col items-center rounded-3xl border border-zinc-800 bg-zinc-900/75 px-6 py-12 text-center shadow-2xl"
        >
          <div className="mb-6 flex h-24 w-24 items-center justify-center rounded-3xl border border-zinc-700 bg-zinc-950 shadow-inner animate-float">
            <EyeOff className="h-10 w-10 text-zinc-200" />
          </div>

          <h2 className="text-xl font-bold text-zinc-50 sm:text-2xl">
            Chut ! C&apos;est ton tour d&apos;être choisi...
          </h2>
          <p className="mt-2 max-w-md text-sm leading-relaxed text-zinc-400">
            Les autres joueurs choisissent secrètement qui tu vas être. Une seule de leurs
            propositions sera tirée au sort !
          </p>

          <div
            data-testid="submission-progress-count"
            className="mt-8 inline-flex items-center gap-3 rounded-2xl border border-zinc-800 bg-zinc-950 px-5 py-3 text-sm font-semibold text-zinc-200"
          >
            <span>
              {submission.submittedCount} / {submission.requiredCount} propositions envoyées
            </span>
          </div>

          <div className="mt-4 flex items-center gap-2">
            {Array.from({ length: submission.requiredCount }).map((_, idx) => (
              <span
                key={idx}
                className={`h-2.5 w-8 rounded-full transition-all duration-300 ${
                  idx < submission.submittedCount ? 'bg-zinc-100' : 'bg-zinc-800'
                }`}
              />
            ))}
          </div>
        </section>
      ) : submission.hasViewerSubmitted ? (
        /* Cas B1 : Proposeur ayant déjà verrouillé sa proposition */
        <section
          data-testid="proposal-submitted-lock"
          className="flex flex-col items-center rounded-3xl border border-emerald-500/30 bg-zinc-900/75 px-6 py-12 text-center shadow-2xl"
        >
          <div className="mb-5 flex h-20 w-20 items-center justify-center rounded-full bg-emerald-500/15 text-emerald-400">
            <CheckCircle2 className="h-11 w-11" />
          </div>
          <h2 className="text-xl font-bold text-zinc-100">
            Proposition envoyée ✓ — En attente des autres...
          </h2>
          <p className="mt-2 max-w-md text-sm text-zinc-400">
            Les propositions restent secrètes entre joueurs. Le tirage au sort démarre dès que tout
            le monde a validé !
          </p>

          <div
            data-testid="submission-progress-count"
            className="mt-6 inline-flex items-center gap-2 rounded-xl border border-zinc-800 bg-zinc-950 px-4 py-2.5 text-sm font-semibold text-emerald-300"
          >
            <Lock className="h-4 w-4" />
            <span>
              {submission.submittedCount} / {submission.requiredCount} propositions envoyées
            </span>
          </div>
        </section>
      ) : (
        /* Cas B2 : Proposeur qui choisit son image */
        <section className="rounded-3xl border border-zinc-800 bg-zinc-900/75 p-6 shadow-2xl sm:p-7">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-lg font-bold text-zinc-100">
                Propose une identité pour {submission.targetPseudo}
              </h2>
              <p className="text-xs text-zinc-400">
                Personne d&apos;autre ne verra ton choix avant le tirage au sort.
              </p>
            </div>
            <span
              data-testid="submission-progress-count"
              className="rounded-full border border-zinc-800 bg-zinc-950 px-3 py-1 text-xs font-medium text-zinc-300"
            >
              {submission.submittedCount} / {submission.requiredCount} envoyées
            </span>
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="mb-5 flex items-start gap-2.5 rounded-2xl border border-rose-500/40 bg-rose-500/15 p-3.5 text-xs leading-relaxed text-rose-100"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
              <span>{errorMsg}</span>
            </div>
          )}

          {!previewDataUrl ? (
            <div className="flex flex-col gap-5">
              {/* Méthode 1 & 2 : Drag & Drop / Fichier + Ctrl+V */}
              <div
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                onDrop={handleDrop}
                onClick={() => fileInputRef.current?.click()}
                className={`group flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed p-8 text-center transition ${
                  isDragging
                    ? 'border-zinc-300 bg-zinc-800/70'
                    : 'border-zinc-800 bg-zinc-950/60 hover:border-zinc-600 hover:bg-zinc-950'
                }`}
              >
                <input
                  ref={fileInputRef}
                  data-testid="image-file-input"
                  type="file"
                  accept="image/*"
                  onChange={handleFileChange}
                  className="hidden"
                />

                {isProcessingImage ? (
                  <div className="flex flex-col items-center gap-3 py-4">
                    <Loader2 className="h-9 w-9 animate-spin text-zinc-200" />
                    <p className="text-sm font-medium text-zinc-200">
                      Optimisation et compression de l&apos;image...
                    </p>
                  </div>
                ) : (
                  <>
                    <div className="mb-3 flex h-14 w-14 items-center justify-center rounded-2xl border border-zinc-800 bg-zinc-900 text-zinc-200 transition group-hover:scale-105 group-hover:border-zinc-700">
                      <Upload className="h-7 w-7" />
                    </div>
                    <p className="text-sm font-semibold text-zinc-100">
                      Glissez une image ici ou cliquez pour importer
                    </p>
                    <p className="mt-1 text-xs text-zinc-400">
                      Galerie mobile, appareil photo, capture d&apos;écran...
                    </p>
                    <div className="mt-4 inline-flex items-center gap-2 rounded-xl border border-zinc-800 bg-zinc-900 px-3.5 py-1.5 text-xs font-medium text-zinc-300">
                      <ClipboardPaste className="h-3.5 w-3.5 text-zinc-400" />
                      <span>
                        Astuce PC : collez directement avec <kbd className="font-bold">Ctrl+V</kbd> /{' '}
                        <kbd className="font-bold">Cmd+V</kbd>
                      </span>
                    </div>
                  </>
                )}
              </div>

              {/* Séparateur */}
              <div className="flex items-center gap-3 text-xs text-zinc-500">
                <div className="h-px flex-1 bg-zinc-800" />
                <span>OU VIA UNE URL DIRECTE</span>
                <div className="h-px flex-1 bg-zinc-800" />
              </div>

              {/* Méthode 3 : URL directe */}
              <form onSubmit={handleUrlLoadClick} className="flex flex-col gap-2 sm:flex-row">
                <div className="relative flex-1">
                  <LinkIcon className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" />
                  <input
                    type="text"
                    data-testid="image-url-input"
                    value={imageUrlInput}
                    disabled={isProcessingImage}
                    onChange={(e) => setImageUrlInput(e.target.value)}
                    placeholder="https://exemple.com/image.jpg"
                    className="w-full rounded-xl border border-zinc-800 bg-zinc-950 py-2.5 pl-10 pr-3.5 text-sm text-zinc-100 placeholder-zinc-500 outline-none focus:border-zinc-400"
                  />
                </div>
                <button
                  type="submit"
                  data-testid="load-url-btn"
                  disabled={!imageUrlInput.trim() || isProcessingImage}
                  className="inline-flex items-center justify-center gap-2 rounded-xl border border-zinc-700 bg-zinc-800 px-4 py-2.5 text-sm font-semibold text-zinc-100 transition hover:border-zinc-600 hover:bg-zinc-700 disabled:opacity-50"
                >
                  <ImagePlus className="h-4 w-4" />
                  <span>Charger</span>
                </button>
              </form>
            </div>
          ) : (
            /* Prévisualisation compressée prête à être envoyée */
            <div className="flex flex-col gap-4">
              <div className="relative overflow-hidden rounded-2xl border border-zinc-800 bg-zinc-950 p-3">
                <div className="flex items-center justify-between pb-2.5">
                  <span className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/25 bg-emerald-500/15 px-2.5 py-1 text-xs font-semibold text-emerald-300">
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Image prête • {previewSizeKb ?? '?'} Ko
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setPreviewDataUrl(null);
                      setPreviewSizeKb(null);
                      if (fileInputRef.current) fileInputRef.current.value = '';
                    }}
                    className="rounded-lg border border-zinc-700 bg-zinc-900 px-3 py-1 text-xs font-medium text-zinc-300 transition hover:bg-zinc-800 hover:text-white"
                  >
                    Changer d&apos;image
                  </button>
                </div>

                <div className="flex max-h-64 items-center justify-center overflow-hidden rounded-xl bg-zinc-900/70 p-2">
                  <img
                    data-testid="proposal-preview-img"
                    src={previewDataUrl}
                    alt="Aperçu de la proposition"
                    className="max-h-56 max-w-full rounded-lg object-contain"
                  />
                </div>
              </div>

              <div>
                <label
                  htmlFor="proposal-label-input"
                  className="block text-xs font-semibold text-zinc-300"
                >
                  Nom / Indice court (facultatif)
                </label>
                <input
                  id="proposal-label-input"
                  data-testid="proposal-label-input"
                  type="text"
                  maxLength={60}
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  placeholder="Ex : Astérix, Elon Musk, Le Roi Lion..."
                  className="mt-1.5 w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 py-2.5 text-sm text-zinc-100 placeholder-zinc-500 outline-none focus:border-zinc-400"
                />
                <p className="mt-1 text-[11px] text-zinc-400">
                  Caché à {submission.targetPseudo} tant qu&apos;il ou elle n&apos;a pas trouvé.
                </p>
              </div>

              <button
                type="button"
                disabled={isSubmitting}
                onClick={handleSubmitProposal}
                data-testid="submit-proposal-btn"
                className="flex w-full items-center justify-center gap-2 rounded-2xl bg-zinc-100 px-5 py-3.5 text-sm font-bold text-zinc-950 shadow-sm transition hover:bg-white disabled:opacity-60"
              >
                {isSubmitting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>Envoi en cours...</span>
                  </>
                ) : (
                  <>
                    <Send className="h-4 w-4" />
                    <span>Envoyer ma proposition secrète</span>
                  </>
                )}
              </button>
            </div>
          )}
        </section>
      )}
    </div>
  );
}
