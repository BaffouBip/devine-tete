import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type ClipboardEvent,
  type DragEvent,
  type FormEvent,
} from 'react';
import {
  ChevronDown,
  ImagePlus,
  Loader2,
  MessageCircle,
  Mic,
  Search,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import type { ChatAttachment, ChatMessage } from '../types/game';
import { CHAT_GIF_CATALOG, isDirectGifOrImageUrl } from '../utils/chatGifCatalog';
import { compressImageFile } from '../utils/imageUtils';

interface ChatDrawerProps {
  messages: ChatMessage[];
  viewerId: string;
  onSendMessage: (text: string, attachment?: ChatAttachment) => void;
}

const MAX_GIF_FILE_BYTES = 320 * 1024;
const MAX_AUDIO_DATA_URL_LEN = 360 * 1024;
const MAX_VOICE_SECONDS = 20;

function formatTime(ts: number): string {
  try {
    return new Date(ts).toLocaleTimeString('fr-FR', {
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return '';
  }
}

function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds));
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${mins}:${String(rem).padStart(2, '0')}`;
}

function readBlobAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Lecture du fichier impossible.'));
      }
    };
    reader.onerror = () => reject(new Error('Erreur de lecture du fichier.'));
    reader.readAsDataURL(blob);
  });
}

function pickSupportedAudioMime(): string {
  if (typeof MediaRecorder === 'undefined') return '';
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus',
  ];
  for (const mime of candidates) {
    if (MediaRecorder.isTypeSupported(mime)) return mime;
  }
  return '';
}

export function ChatDrawer({ messages, viewerId, onSendMessage }: ChatDrawerProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [pendingAttachment, setPendingAttachment] = useState<ChatAttachment | null>(null);
  const [unreadCount, setUnreadCount] = useState(0);
  const [isProcessingMedia, setIsProcessingMedia] = useState(false);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  // Sélecteur de GIF
  const [isGifOpen, setIsGifOpen] = useState(false);
  const [gifQuery, setGifQuery] = useState('');
  const [brokenGifIds, setBrokenGifIds] = useState<Record<string, boolean>>({});

  // Lightbox image/GIF
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);

  // Enregistrement vocal
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSec, setRecordingSec] = useState(0);

  const prevCountRef = useRef(messages.length);
  const listRef = useRef<HTMLDivElement | null>(null);
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const gifInputRef = useRef<HTMLInputElement | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordingTimerRef = useRef<number | null>(null);
  const recordingSecondsRef = useRef(0);
  const recordingActionRef = useRef<'send' | 'cancel'>('cancel');

  const cleanupRecordingResources = useCallback(() => {
    if (recordingTimerRef.current !== null) {
      window.clearInterval(recordingTimerRef.current);
      recordingTimerRef.current = null;
    }
    if (mediaStreamRef.current) {
      for (const track of mediaStreamRef.current.getTracks()) {
        track.stop();
      }
      mediaStreamRef.current = null;
    }
    mediaRecorderRef.current = null;
    audioChunksRef.current = [];
    recordingSecondsRef.current = 0;
    setIsRecording(false);
    setRecordingSec(0);
  }, []);

  useEffect(() => {
    return () => {
      recordingActionRef.current = 'cancel';
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
      cleanupRecordingResources();
    };
  }, [cleanupRecordingResources]);

  useEffect(() => {
    if (messages.length > prevCountRef.current) {
      const newlyAdded = messages.slice(prevCountRef.current);
      if (!isOpen) {
        const fromOthers = newlyAdded.filter((m) => m.senderId !== viewerId).length;
        if (fromOthers > 0) {
          setUnreadCount((prev) => prev + fromOthers);
        }
      }
    } else if (messages.length === 0) {
      setUnreadCount(0);
    }
    prevCountRef.current = messages.length;
  }, [messages, isOpen, viewerId]);

  useEffect(() => {
    if (isOpen) {
      setUnreadCount(0);
      if (listRef.current) {
        listRef.current.scrollTop = listRef.current.scrollHeight;
      }
    }
  }, [isOpen, messages.length]);

  const filteredGifs = useMemo(() => {
    const q = gifQuery.trim().toLowerCase();
    const available = CHAT_GIF_CATALOG.filter((g) => !brokenGifIds[g.id]);
    if (!q) return available;
    return available.filter(
      (g) =>
        g.label.toLowerCase().includes(q) || g.tags.some((t) => t.toLowerCase().includes(q))
    );
  }, [gifQuery, brokenGifIds]);

  const processMediaFile = async (file: File) => {
    setMediaError(null);
    setIsGifOpen(false);
    setIsProcessingMedia(true);

    try {
      if (file.type === 'image/gif') {
        if (file.size > MAX_GIF_FILE_BYTES) {
          throw new Error(
            'Ce GIF dépasse 320 Ko. Utilisez un GIF plus léger ou collez un lien GIF.'
          );
        }
        const dataUrl = await readBlobAsDataUrl(file);
        setPendingAttachment({ kind: 'gif', url: dataUrl });
        return;
      }

      if (file.type.startsWith('image/')) {
        const compressed = await compressImageFile(file);
        setPendingAttachment({ kind: 'image', url: compressed.dataUrl });
        return;
      }

      if (file.type.startsWith('audio/')) {
        if (file.size > 250 * 1024) {
          throw new Error('Fichier audio trop lourd (max 250 Ko).');
        }
        const dataUrl = await readBlobAsDataUrl(file);
        if (dataUrl.length > MAX_AUDIO_DATA_URL_LEN) {
          throw new Error('Audio trop lourd pour le chat temps réel.');
        }
        setPendingAttachment({ kind: 'audio', url: dataUrl });
        return;
      }

      throw new Error('Format non supporté (images, GIF ou audio uniquement).');
    } catch (err) {
      setMediaError(
        err instanceof Error ? err.message : 'Impossible de préparer ce fichier.'
      );
    } finally {
      setIsProcessingMedia(false);
    }
  };

  const handleImageFileChange = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    await processMediaFile(file);
  };

  const handlePaste = async (e: ClipboardEvent<HTMLInputElement>) => {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const item of Array.from(items)) {
      if (item.type.startsWith('image/')) {
        const file = item.getAsFile();
        if (file) {
          e.preventDefault();
          await processMediaFile(file);
          return;
        }
      }
    }
  };

  const handleDrop = async (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    const file = e.dataTransfer?.files?.[0];
    if (!file) return;
    await processMediaFile(file);
  };

  const stopRecording = (action: 'send' | 'cancel') => {
    recordingActionRef.current = action;
    if (recordingTimerRef.current !== null) {
      window.clearInterval(recordingTimerRef.current);
      recordingTimerRef.current = null;
    }
    const recorder = mediaRecorderRef.current;
    if (recorder && recorder.state !== 'inactive') {
      recorder.stop();
    } else {
      cleanupRecordingResources();
    }
  };

  const startRecording = async () => {
    setMediaError(null);
    setIsGifOpen(false);

    if (
      typeof navigator === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === 'undefined'
    ) {
      setMediaError("L'enregistrement vocal n'est pas supporté sur ce navigateur.");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = pickSupportedAudioMime();
      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 24000 })
        : new MediaRecorder(stream, { audioBitsPerSecond: 24000 });

      mediaStreamRef.current = stream;
      mediaRecorderRef.current = recorder;
      audioChunksRef.current = [];
      recordingSecondsRef.current = 0;
      recordingActionRef.current = 'send';

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          audioChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = async () => {
        const action = recordingActionRef.current;
        const durationSec = Math.max(1, recordingSecondsRef.current);
        const chunks = [...audioChunksRef.current];
        const blobType = recorder.mimeType || mimeType || 'audio/webm';
        cleanupRecordingResources();

        if (action === 'cancel' || chunks.length === 0) return;

        setIsProcessingMedia(true);
        try {
          const blob = new Blob(chunks, { type: blobType });
          const dataUrl = await readBlobAsDataUrl(blob);
          if (dataUrl.length > MAX_AUDIO_DATA_URL_LEN) {
            setMediaError('Message vocal trop long/lourd pour être envoyé.');
            return;
          }
          onSendMessage('', { kind: 'audio', url: dataUrl, durationSec });
        } catch {
          setMediaError("Impossible d'encoder le message vocal.");
        } finally {
          setIsProcessingMedia(false);
        }
      };

      recorder.start(250);
      setIsRecording(true);
      setRecordingSec(0);

      recordingTimerRef.current = window.setInterval(() => {
        recordingSecondsRef.current += 1;
        setRecordingSec(recordingSecondsRef.current);
        if (recordingSecondsRef.current >= MAX_VOICE_SECONDS) {
          stopRecording('send');
        }
      }, 1000);
    } catch {
      cleanupRecordingResources();
      setMediaError('Accès au microphone refusé ou indisponible.');
    }
  };

  const handleSelectGif = (url: string) => {
    setMediaError(null);
    setIsGifOpen(false);
    setGifQuery('');
    onSendMessage(draft.trim(), { kind: 'gif', url });
    setDraft('');
  };

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const clean = draft.trim();
    if (!clean && !pendingAttachment) return;
    onSendMessage(clean, pendingAttachment ?? undefined);
    setDraft('');
    setPendingAttachment(null);
    setMediaError(null);
  };

  const handleCloseDrawer = () => {
    if (isRecording) {
      stopRecording('cancel');
    }
    setIsGifOpen(false);
    setIsOpen(false);
  };

  const canSend = Boolean(draft.trim() || pendingAttachment) && !isProcessingMedia;
  const hasCustomGifUrl = isDirectGifOrImageUrl(gifQuery);

  return (
    <>
      <div className="fixed bottom-4 left-4 z-30 flex flex-col items-start">
        {isOpen && (
          <div
            data-testid="chat-drawer-panel"
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
            className={`relative mb-2.5 flex h-[26rem] w-[22rem] max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-2xl border bg-zinc-900/95 shadow-2xl backdrop-blur-xl sm:w-[25rem] ${
              isDragging ? 'border-zinc-300 ring-2 ring-zinc-300/30' : 'border-zinc-700'
            }`}
          >
            {/* En-tête Chat */}
            <div className="flex items-center justify-between border-b border-zinc-800 px-4 py-2.5">
              <div className="flex items-center gap-2 text-xs font-semibold text-zinc-200">
                <MessageCircle className="h-4 w-4 text-zinc-300" />
                <span>Chat de la salle</span>
              </div>
              <button
                type="button"
                onClick={handleCloseDrawer}
                aria-label="Fermer le chat"
                className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-800 hover:text-white"
              >
                <ChevronDown className="h-4 w-4" />
              </button>
            </div>

            {/* Liste des messages */}
            <div
              ref={listRef}
              data-testid="chat-messages-list"
              className="flex flex-1 flex-col gap-2.5 overflow-y-auto p-3"
            >
              {messages.length === 0 ? (
                <div className="flex flex-1 flex-col items-center justify-center gap-1 text-center text-xs text-zinc-500">
                  <span>Aucun message pour l&apos;instant. Dites bonjour !</span>
                  <span className="text-[11px] text-zinc-600">
                    Images (Ctrl+V), GIFs et messages vocaux disponibles.
                  </span>
                </div>
              ) : (
                messages.map((msg) => {
                  const isOwn = msg.senderId === viewerId;
                  const att = msg.attachment;
                  return (
                    <div
                      key={msg.id}
                      className={`flex flex-col ${isOwn ? 'items-end' : 'items-start'}`}
                    >
                      <div className="mb-0.5 flex items-center gap-1.5 text-[10px] text-zinc-400">
                        <span className="font-semibold text-zinc-300">
                          {isOwn ? 'Toi' : msg.senderPseudo}
                        </span>
                        <span>{formatTime(msg.timestamp)}</span>
                      </div>
                      <div
                        className={`max-w-[85%] break-words rounded-2xl px-3 py-2 text-xs leading-relaxed ${
                          isOwn
                            ? 'rounded-br-sm bg-zinc-100 text-zinc-950'
                            : 'rounded-bl-sm border border-zinc-800 bg-zinc-950 text-zinc-100'
                        }`}
                      >
                        {att && (att.kind === 'image' || att.kind === 'gif') && (
                          <div className={msg.text ? 'mb-1.5' : ''}>
                            <img
                              src={att.url}
                              alt={att.kind === 'gif' ? 'GIF envoyé dans le chat' : 'Image envoyée'}
                              loading="lazy"
                              onClick={() => setLightboxUrl(att.url)}
                              className="max-h-48 w-auto cursor-zoom-in rounded-xl border border-black/15 object-contain"
                            />
                          </div>
                        )}
                        {att && att.kind === 'audio' && (
                          <div className={`flex min-w-[190px] flex-col gap-1 ${msg.text ? 'mb-1.5' : ''}`}>
                            <span className="inline-flex items-center gap-1 text-[10px] font-medium opacity-75">
                              <Mic className="h-3 w-3" />
                              <span>
                                Message vocal
                                {att.durationSec ? ` • ${att.durationSec}s` : ''}
                              </span>
                            </span>
                            <audio
                              controls
                              preload="metadata"
                              src={att.url}
                              className="h-8 w-full max-w-[230px]"
                            />
                          </div>
                        )}
                        {msg.text && <p className="whitespace-pre-wrap">{msg.text}</p>}
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Popover sélecteur de GIF */}
            {isGifOpen && (
              <div
                data-testid="chat-gif-picker"
                className="border-t border-zinc-800 bg-zinc-950/95 p-2.5"
              >
                <div className="mb-2 flex items-center gap-1.5">
                  <div className="relative flex-1">
                    <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
                    <input
                      type="text"
                      value={gifQuery}
                      onChange={(e) => setGifQuery(e.target.value)}
                      placeholder="Rechercher un GIF ou coller https://..."
                      className="w-full rounded-xl border border-zinc-800 bg-zinc-900 py-1.5 pl-8 pr-2 text-xs text-zinc-100 placeholder-zinc-500 outline-none focus:border-zinc-500"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => gifInputRef.current?.click()}
                    title="Importer un fichier .gif depuis votre appareil"
                    className="shrink-0 rounded-xl border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-[11px] font-medium text-zinc-200 hover:bg-zinc-800"
                  >
                    + .gif
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsGifOpen(false)}
                    aria-label="Fermer les GIFs"
                    className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-800 hover:text-white"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>

                {hasCustomGifUrl && (
                  <button
                    type="button"
                    onClick={() => handleSelectGif(gifQuery.trim())}
                    className="mb-2 w-full rounded-xl bg-zinc-100 px-3 py-1.5 text-xs font-semibold text-zinc-950 hover:bg-white"
                  >
                    Envoyer ce lien GIF
                  </button>
                )}

                <div className="grid max-h-36 grid-cols-3 gap-1.5 overflow-y-auto pr-0.5">
                  {filteredGifs.length === 0 ? (
                    <div className="col-span-3 py-4 text-center text-[11px] text-zinc-500">
                      Aucun GIF trouvé. Essayez un autre mot ou collez un lien HTTPS.
                    </div>
                  ) : (
                    filteredGifs.map((gif) => (
                      <button
                        key={gif.id}
                        type="button"
                        onClick={() => handleSelectGif(gif.url)}
                        title={gif.label}
                        className="group relative h-16 overflow-hidden rounded-lg border border-zinc-800 bg-zinc-900 transition hover:border-zinc-400"
                      >
                        <img
                          src={gif.url}
                          alt={gif.label}
                          loading="lazy"
                          onError={() =>
                            setBrokenGifIds((prev) => ({ ...prev, [gif.id]: true }))
                          }
                          className="h-full w-full object-cover transition group-hover:scale-105"
                        />
                        <span className="pointer-events-none absolute inset-x-0 bottom-0 truncate bg-black/65 px-1 py-0.5 text-[9px] font-medium text-zinc-100 opacity-0 transition group-hover:opacity-100">
                          {gif.label}
                        </span>
                      </button>
                    ))
                  )}
                </div>
              </div>
            )}

            {/* Prévisualisation pièce jointe avant envoi */}
            {pendingAttachment && (
              <div className="flex items-center justify-between gap-2 border-t border-zinc-800 bg-zinc-950/90 px-3 py-2">
                {pendingAttachment.kind === 'audio' ? (
                  <audio
                    controls
                    src={pendingAttachment.url}
                    className="h-8 max-w-[240px] flex-1"
                  />
                ) : (
                  <div className="flex items-center gap-2">
                    <img
                      src={pendingAttachment.url}
                      alt="Aperçu"
                      className="h-12 w-12 rounded-lg border border-zinc-700 object-cover"
                    />
                    <span className="text-[11px] font-medium text-zinc-300">
                      {pendingAttachment.kind === 'gif' ? 'GIF prêt à envoyer' : 'Image prête'}
                    </span>
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => setPendingAttachment(null)}
                  aria-label="Retirer la pièce jointe"
                  className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-800 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            )}

            {/* Message d'erreur média éventuel */}
            {mediaError && (
              <div className="flex items-center justify-between border-t border-rose-500/30 bg-rose-950/50 px-3 py-1.5 text-[11px] text-rose-200">
                <span className="truncate pr-2">{mediaError}</span>
                <button
                  type="button"
                  onClick={() => setMediaError(null)}
                  className="shrink-0 text-rose-300 hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            {/* Inputs fichiers cachés */}
            <input
              ref={imageInputRef}
              type="file"
              accept="image/*"
              onChange={handleImageFileChange}
              className="hidden"
            />
            <input
              ref={gifInputRef}
              type="file"
              accept="image/gif"
              onChange={handleImageFileChange}
              className="hidden"
            />

            {/* Barre de saisie ou barre d'enregistrement vocal */}
            {isRecording ? (
              <div className="flex items-center justify-between gap-2 border-t border-zinc-800 bg-rose-950/30 p-2.5">
                <div className="flex items-center gap-2 text-xs font-semibold text-rose-200">
                  <span className="h-2.5 w-2.5 rounded-full bg-rose-500 animate-pulse" />
                  <span className="font-mono">
                    {formatDuration(recordingSec)} / {formatDuration(MAX_VOICE_SECONDS)}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => stopRecording('cancel')}
                    data-testid="chat-audio-cancel-btn"
                    className="inline-flex items-center gap-1 rounded-xl border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-800"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Annuler</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => stopRecording('send')}
                    data-testid="chat-audio-send-btn"
                    className="inline-flex items-center gap-1 rounded-xl bg-zinc-100 px-3 py-1.5 text-xs font-bold text-zinc-950 hover:bg-white"
                  >
                    <Send className="h-3.5 w-3.5" />
                    <span>Envoyer</span>
                  </button>
                </div>
              </div>
            ) : (
              <form
                onSubmit={handleSubmit}
                className="flex items-center gap-1.5 border-t border-zinc-800 bg-zinc-950/60 p-2.5"
              >
                <button
                  type="button"
                  disabled={isProcessingMedia}
                  onClick={() => imageInputRef.current?.click()}
                  data-testid="chat-image-btn"
                  title="Envoyer une image (ou Ctrl+V)"
                  aria-label="Envoyer une image"
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-zinc-800 bg-zinc-900 text-zinc-300 transition hover:border-zinc-600 hover:text-white disabled:opacity-40"
                >
                  {isProcessingMedia ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <ImagePlus className="h-3.5 w-3.5" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => setIsGifOpen((prev) => !prev)}
                  data-testid="chat-gif-btn"
                  title="Envoyer un GIF"
                  aria-label="Envoyer un GIF"
                  className={`flex h-8 shrink-0 items-center justify-center rounded-xl border px-2 text-[10px] font-extrabold tracking-wide transition ${
                    isGifOpen
                      ? 'border-zinc-400 bg-zinc-100 text-zinc-950'
                      : 'border-zinc-800 bg-zinc-900 text-zinc-300 hover:border-zinc-600 hover:text-white'
                  }`}
                >
                  GIF
                </button>

                <button
                  type="button"
                  disabled={isProcessingMedia}
                  onClick={startRecording}
                  data-testid="chat-mic-btn"
                  title="Enregistrer un message audio (max 20s)"
                  aria-label="Enregistrer un message audio"
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-zinc-800 bg-zinc-900 text-zinc-300 transition hover:border-rose-500/50 hover:text-rose-300 disabled:opacity-40"
                >
                  <Mic className="h-3.5 w-3.5" />
                </button>

                <input
                  type="text"
                  data-testid="chat-input"
                  maxLength={250}
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  onPaste={handlePaste}
                  placeholder="Message ou Ctrl+V..."
                  className="min-w-0 flex-1 rounded-xl border border-zinc-800 bg-zinc-950 px-2.5 py-2 text-xs text-zinc-100 placeholder-zinc-500 outline-none focus:border-zinc-500"
                />

                <button
                  type="submit"
                  disabled={!canSend}
                  data-testid="chat-send-btn"
                  aria-label="Envoyer le message"
                  className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-zinc-100 text-zinc-950 transition hover:bg-white disabled:cursor-not-allowed disabled:opacity-40"
                >
                  <Send className="h-3.5 w-3.5" />
                </button>
              </form>
            )}
          </div>
        )}

        <button
          type="button"
          onClick={() => setIsOpen((prev) => !prev)}
          data-testid="chat-toggle-btn"
          className="flex items-center gap-2 rounded-full border border-zinc-700 bg-zinc-900/95 px-4 py-2.5 text-xs font-semibold text-zinc-100 shadow-xl backdrop-blur-md transition hover:border-zinc-500 hover:bg-zinc-800"
        >
          <MessageCircle className="h-4 w-4 text-zinc-300" />
          <span>Chat</span>
          {unreadCount > 0 && (
            <span
              data-testid="chat-unread-badge"
              className="inline-flex min-w-[1.25rem] items-center justify-center rounded-full bg-zinc-100 px-1.5 py-0.5 text-[10px] font-bold text-zinc-950"
            >
              {unreadCount > 99 ? '99+' : unreadCount}
            </span>
          )}
        </button>
      </div>

      {/* Lightbox plein écran pour agrandir une image ou un GIF du chat */}
      {lightboxUrl && (
        <div
          onClick={() => setLightboxUrl(null)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm"
        >
          <button
            type="button"
            onClick={() => setLightboxUrl(null)}
            aria-label="Fermer l'image"
            className="absolute right-4 top-4 rounded-full bg-zinc-900 p-2 text-zinc-200 hover:bg-zinc-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
          <img
            src={lightboxUrl}
            alt="Aperçu plein écran"
            onClick={(e) => e.stopPropagation()}
            className="max-h-[90vh] max-w-[92vw] rounded-2xl border border-zinc-700 object-contain shadow-2xl"
          />
        </div>
      )}
    </>
  );
}
