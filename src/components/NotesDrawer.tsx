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
          className="mb-2.5 w-80 max-w-[calc(100vw-2rem)] overflow-hidden rounded-2xl border border-zinc-700 bg-zinc-900/95 shadow-2xl backdrop-blur-xl"
        >
          <div className="flex items-center justify-between border-b border-zinc-800 px-4 py-2.5">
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
          <div className="p-3">
            <textarea
              value={notes}
              onChange={(e) => handleChange(e.target.value)}
              rows={5}
              placeholder="Notez vos indices ici (ex : Homme, réel, acteur, encore vivant...) — Stocké uniquement sur cet appareil."
              className="w-full resize-none rounded-xl border border-zinc-800 bg-zinc-950 p-2.5 text-xs leading-relaxed text-zinc-100 placeholder-zinc-500 outline-none focus:border-zinc-500"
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
