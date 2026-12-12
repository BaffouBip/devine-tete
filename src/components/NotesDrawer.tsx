import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { ChevronDown, NotebookPen, Trash2 } from 'lucide-react';
import { getPlayerNotes, savePlayerNotes } from '../utils/sessionUtils';

interface NotesDrawerProps {
  roomCode: string;
  roundNumber: number;
}

const NOTES_SIZE_KEY = 'devinetete_notes_size';
const DEFAULT_WIDTH = 320;
const DEFAULT_HEIGHT = 230;
const MIN_WIDTH = 240;
const MIN_HEIGHT = 160;

interface DrawerSize {
  width: number;
  height: number;
}

function clampSize(width: number, height: number): DrawerSize {
  const maxW =
    typeof window !== 'undefined' ? Math.max(MIN_WIDTH, Math.min(720, window.innerWidth - 32)) : 720;
  const maxH =
    typeof window !== 'undefined'
      ? Math.max(MIN_HEIGHT, Math.min(640, window.innerHeight - 100))
      : 640;
  return {
    width: Math.round(Math.max(MIN_WIDTH, Math.min(maxW, width))),
    height: Math.round(Math.max(MIN_HEIGHT, Math.min(maxH, height))),
  };
}

function loadSavedSize(): DrawerSize {
  if (typeof window === 'undefined') {
    return { width: DEFAULT_WIDTH, height: DEFAULT_HEIGHT };
  }
  try {
    const raw = window.localStorage.getItem(NOTES_SIZE_KEY);
    if (!raw) return clampSize(DEFAULT_WIDTH, DEFAULT_HEIGHT);
    const parsed = JSON.parse(raw) as Partial<DrawerSize>;
    if (typeof parsed.width === 'number' && typeof parsed.height === 'number') {
      return clampSize(parsed.width, parsed.height);
    }
  } catch {
    // Ignorer
  }
  return clampSize(DEFAULT_WIDTH, DEFAULT_HEIGHT);
}

export function NotesDrawer({ roomCode, roundNumber }: NotesDrawerProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [notes, setNotes] = useState(() => getPlayerNotes(roomCode, roundNumber));
  const [size, setSize] = useState<DrawerSize>(() => loadSavedSize());

  const dragStartRef = useRef<{
    x: number;
    y: number;
    width: number;
    height: number;
  } | null>(null);
  const latestSizeRef = useRef<DrawerSize>(size);
  latestSizeRef.current = size;

  useEffect(() => {
    setNotes(getPlayerNotes(roomCode, roundNumber));
  }, [roomCode, roundNumber]);

  const handleChange = (nextValue: string) => {
    setNotes(nextValue);
    savePlayerNotes(roomCode, roundNumber, nextValue);
  };

  const handleResizePointerDown = (e: PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragStartRef.current = {
      x: e.clientX,
      y: e.clientY,
      width: latestSizeRef.current.width,
      height: latestSizeRef.current.height,
    };
  };

  const handleResizePointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const start = dragStartRef.current;
    if (!start) return;
    // Le panneau est ancré en bas à droite : tirer le coin haut-gauche vers la gauche/haut agrandit
    const dx = start.x - e.clientX;
    const dy = start.y - e.clientY;
    setSize(clampSize(start.width + dx, start.height + dy));
  };

  const handleResizePointerUp = (e: PointerEvent<HTMLDivElement>) => {
    if (!dragStartRef.current) return;
    dragStartRef.current = null;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignorer
    }
    try {
      window.localStorage.setItem(NOTES_SIZE_KEY, JSON.stringify(latestSizeRef.current));
    } catch {
      // Ignorer
    }
  };

  return (
    <div className="fixed bottom-4 right-4 z-30 flex flex-col items-end">
      {isOpen && (
        <div
          data-testid="notes-drawer-panel"
          style={{ width: `${size.width}px`, height: `${size.height}px` }}
          className="relative mb-2.5 flex max-h-[calc(100vh-6rem)] max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-2xl border border-zinc-700 bg-zinc-900/95 shadow-2xl backdrop-blur-xl"
        >
          {/* Poignée de redimensionnement dans le coin supérieur gauche */}
          <div
            data-testid="notes-resize-handle"
            role="separator"
            aria-label="Redimensionner le bloc-notes"
            title="Glisser pour redimensionner"
            onPointerDown={handleResizePointerDown}
            onPointerMove={handleResizePointerMove}
            onPointerUp={handleResizePointerUp}
            onPointerCancel={handleResizePointerUp}
            className="absolute left-0 top-0 z-10 flex h-6 w-6 cursor-nwse-resize touch-none items-start justify-start p-1 text-zinc-500 transition hover:text-zinc-200"
          >
            <svg viewBox="0 0 12 12" className="h-3 w-3" fill="none" stroke="currentColor">
              <path d="M1 7V1H7" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
              <path d="M4 9V4H9" strokeWidth="1.2" strokeLinecap="round" strokeLinejoin="round" opacity="0.65" />
            </svg>
          </div>

          <div className="flex shrink-0 items-center justify-between border-b border-zinc-800 py-2.5 pl-7 pr-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-zinc-200">
              <NotebookPen className="h-4 w-4 text-zinc-400" />
              <span>Mes notes personnelles (privé)</span>
            </div>
            <div className="flex items-center gap-1">
              {notes && (
                <button
                  type="button"
                  onClick={() => handleChange('')}
                  title="Effacer les notes"
                  className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-800 hover:text-rose-300"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                aria-label="Réduire les notes"
                className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-800 hover:text-white"
              >
                <ChevronDown className="h-4 w-4" />
              </button>
            </div>
          </div>

          <div className="flex flex-1 flex-col p-3">
            <textarea
              value={notes}
              onChange={(e) => handleChange(e.target.value)}
              placeholder="Notez vos indices ici (ex : Homme, réel, acteur, encore vivant...) — Stocké uniquement sur cet appareil."
              className="h-full w-full flex-1 resize-none rounded-xl border border-zinc-800 bg-zinc-950 p-2.5 text-xs leading-relaxed text-zinc-100 placeholder-zinc-500 outline-none focus:border-zinc-500"
            />
          </div>
        </div>
      )}

      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        data-testid="notes-toggle-btn"
        className="flex items-center gap-2 rounded-full border border-zinc-700 bg-zinc-900/95 px-4 py-2.5 text-xs font-semibold text-zinc-100 shadow-xl backdrop-blur-md transition hover:border-zinc-500 hover:bg-zinc-800"
      >
        <NotebookPen className="h-4 w-4 text-zinc-300" />
        <span>Mes notes</span>
        {notes.trim().length > 0 && (
          <span className="h-2 w-2 rounded-full bg-emerald-400" />
        )}
      </button>
    </div>
  );
}
