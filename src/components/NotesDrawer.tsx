import { useEffect, useState } from 'react';
import { ChevronDown, NotebookPen, Trash2 } from 'lucide-react';
import { getPlayerNotes, savePlayerNotes } from '../utils/sessionUtils';

interface NotesDrawerProps {
  roomCode: string;
  roundNumber: number;
}

export function NotesDrawer({ roomCode, roundNumber }: NotesDrawerProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [notes, setNotes] = useState(() => getPlayerNotes(roomCode, roundNumber));

  useEffect(() => {
    setNotes(getPlayerNotes(roomCode, roundNumber));
  }, [roomCode, roundNumber]);

  const handleChange = (nextValue: string) => {
    setNotes(nextValue);
    savePlayerNotes(roomCode, roundNumber, nextValue);
  };

  return (
    <div className="fixed bottom-4 right-4 z-30 flex flex-col items-end">
      {isOpen && (
        <div
          data-testid="notes-drawer-panel"
          className="mb-2.5 w-80 max-w-[calc(100vw-2rem)] overflow-hidden rounded-2xl border border-violet-400/30 bg-slate-900/95 shadow-2xl backdrop-blur-xl"
        >
          <div className="flex items-center justify-between border-b border-white/10 px-4 py-2.5">
            <div className="flex items-center gap-2 text-xs font-semibold text-violet-200">
              <NotebookPen className="h-4 w-4 text-violet-400" />
              <span>Mes notes personnelles (privé)</span>
            </div>
            <div className="flex items-center gap-1">
              {notes && (
                <button
                  type="button"
                  onClick={() => handleChange('')}
                  title="Effacer les notes"
                  className="rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-rose-300"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                aria-label="Réduire les notes"
                className="rounded-lg p-1 text-slate-400 hover:bg-white/10 hover:text-white"
              >
                <ChevronDown className="h-4 w-4" />
              </button>
            </div>
          </div>
          <div className="p-3">
            <textarea
              value={notes}
              onChange={(e) => handleChange(e.target.value)}
              rows={5}
              placeholder="Notez vos indices ici (ex : Homme, réel, acteur, encore vivant...) — Stocké uniquement sur cet appareil."
              className="w-full resize-none rounded-xl border border-white/10 bg-slate-950/70 p-2.5 text-xs leading-relaxed text-slate-100 placeholder-slate-500 outline-none focus:border-violet-400"
            />
          </div>
        </div>
      )}

      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        data-testid="notes-toggle-btn"
        className="flex items-center gap-2 rounded-full border border-violet-400/40 bg-slate-900/90 px-4 py-2.5 text-xs font-semibold text-violet-100 shadow-xl backdrop-blur-md transition hover:border-violet-400 hover:bg-violet-600/30"
      >
        <NotebookPen className="h-4 w-4 text-violet-300" />
        <span>Mes notes</span>
        {notes.trim().length > 0 && (
          <span className="h-2 w-2 rounded-full bg-emerald-400" />
        )}
      </button>
    </div>
  );
}
