import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ChevronDown, MessageCircle, Send } from 'lucide-react';
import type { ChatMessage } from '../types/game';

interface ChatDrawerProps {
  messages: ChatMessage[];
  viewerId: string;
  onSendMessage: (text: string) => void;
}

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

export function ChatDrawer({ messages, viewerId, onSendMessage }: ChatDrawerProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [unreadCount, setUnreadCount] = useState(0);

  const prevCountRef = useRef(messages.length);
  const listRef = useRef<HTMLDivElement | null>(null);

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

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const clean = draft.trim();
    if (!clean) return;
    onSendMessage(clean);
    setDraft('');
  };

  return (
    <div className="fixed bottom-4 left-4 z-30 flex flex-col items-start">
      {isOpen && (
        <div
          data-testid="chat-drawer-panel"
          className="mb-2.5 flex h-80 w-80 max-w-[calc(100vw-2rem)] flex-col overflow-hidden rounded-2xl border border-zinc-700 bg-zinc-900/95 shadow-2xl backdrop-blur-xl sm:w-96"
        >
          {/* En-tête Chat */}
          <div className="flex items-center justify-between border-b border-zinc-800 px-4 py-2.5">
            <div className="flex items-center gap-2 text-xs font-semibold text-zinc-200">
              <MessageCircle className="h-4 w-4 text-zinc-300" />
              <span>Chat de la salle</span>
            </div>
            <button
              type="button"
              onClick={() => setIsOpen(false)}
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
              <div className="flex flex-1 items-center justify-center text-center text-xs text-zinc-500">
                Aucun message pour l&apos;instant. Dites bonjour !
              </div>
            ) : (
              messages.map((msg) => {
                const isOwn = msg.senderId === viewerId;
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
                      className={`max-w-[85%] break-words rounded-2xl px-3 py-1.5 text-xs leading-relaxed ${
                        isOwn
                          ? 'rounded-br-sm bg-zinc-100 text-zinc-950'
                          : 'rounded-bl-sm border border-zinc-800 bg-zinc-950 text-zinc-100'
                      }`}
                    >
                      {msg.text}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Saisie message */}
          <form
            onSubmit={handleSubmit}
            className="flex items-center gap-2 border-t border-zinc-800 bg-zinc-950/60 p-2.5"
          >
            <input
              type="text"
              data-testid="chat-input"
              maxLength={250}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="Écrire un message..."
              className="flex-1 rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-zinc-100 placeholder-zinc-500 outline-none focus:border-zinc-500"
            />
            <button
              type="submit"
              disabled={!draft.trim()}
              data-testid="chat-send-btn"
              aria-label="Envoyer le message"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-zinc-100 text-zinc-950 transition hover:bg-white disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Send className="h-3.5 w-3.5" />
            </button>
          </form>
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
  );
}
