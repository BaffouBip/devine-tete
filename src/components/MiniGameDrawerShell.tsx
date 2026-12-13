import type { ReactNode } from 'react';
import { Maximize2, Minimize2, Trophy, X } from 'lucide-react';
import type { MiniGameId, MiniGameScoreEntry } from '../types/game';

export function isTypingInFormField(target: EventTarget | null): boolean {
  const el = (target instanceof HTMLElement ? target : document.activeElement) as HTMLElement | null;
  if (!el) return false;
  const tag = el.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (el.isContentEditable) return true;
  return false;
}

interface MiniGameDrawerShellProps {
  gameId: MiniGameId;
  title: string;
  badgeText?: string;
  badgeTestId?: string;
  subtitleLeft: ReactNode;
  personalBest: number;
  isLarge: boolean;
  onToggleLarge: () => void;
  onClose: () => void;
  roomLeaderboard: MiniGameScoreEntry[];
  viewerId?: string;
  inRoom: boolean;
  controlsHint: string;
  emptyLeaderboardText: string;
  panelTestId: string;
  closeTestId: string;
  customWidthClass?: string;
  children: ReactNode;
  footerExtras?: ReactNode;
}

export function MiniGameDrawerShell({
  gameId,
  title,
  badgeText,
  badgeTestId,
  subtitleLeft,
  personalBest,
  isLarge,
  onToggleLarge,
  onClose,
  roomLeaderboard,
  viewerId,
  inRoom,
  controlsHint,
  emptyLeaderboardText,
  panelTestId,
  closeTestId,
  customWidthClass,
  children,
  footerExtras,
}: MiniGameDrawerShellProps) {
  const panelWidthClass = customWidthClass ?? (isLarge ? 'w-[396px]' : 'w-[332px]');

  return (
    <aside
      data-testid={panelTestId}
      aria-label={`Mini-jeu ${title}`}
      className={`fixed left-1/2 top-[4.4rem] z-40 flex max-h-[calc(100vh-8.75rem)] max-w-[calc(100vw-1.5rem)] -translate-x-1/2 flex-col overflow-hidden rounded-2xl border border-zinc-700/90 bg-zinc-900/95 shadow-2xl backdrop-blur-xl sm:left-4 sm:translate-x-0 ${panelWidthClass}`}
    >
      {/* En-tête du tiroir */}
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-zinc-800 px-3.5 py-2">
        <div className="flex min-w-0 items-center gap-2">
          <span className="text-xs font-bold tracking-tight text-zinc-100">{title}</span>
          {badgeText && (
            <span
              data-testid={badgeTestId}
              className="truncate rounded-full border border-zinc-700/80 bg-zinc-950 px-2 py-0.5 text-[10px] font-medium text-zinc-300"
            >
              {badgeText}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onToggleLarge}
            title={isLarge ? 'Taille compacte' : 'Agrandir le jeu'}
            aria-label={isLarge ? 'Taille compacte' : 'Agrandir le jeu'}
            className="hidden rounded-lg p-1 text-zinc-400 transition hover:bg-zinc-800 hover:text-zinc-100 sm:inline-flex"
          >
            {isLarge ? (
              <Minimize2 className="h-3.5 w-3.5" />
            ) : (
              <Maximize2 className="h-3.5 w-3.5" />
            )}
          </button>
          <button
            type="button"
            onClick={onClose}
            data-testid={closeTestId}
            aria-label={`Fermer ${title}`}
            className="rounded-lg p-1 text-zinc-400 transition hover:bg-zinc-800 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Bandeau d'info & record perso */}
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-zinc-800/80 bg-zinc-950/60 px-3 py-1.5">
        <div className="min-w-0 text-[11px] font-medium text-zinc-300">{subtitleLeft}</div>
        <div className="flex shrink-0 items-center gap-1 text-[11px] font-semibold text-zinc-300">
          <Trophy className="h-3 w-3 text-amber-300" />
          <span>Record : {personalBest}</span>
        </div>
      </div>

      {/* Corps du jeu (canvas + contrôles éventuels) */}
      <div className="min-h-0 flex-1 overflow-y-auto bg-zinc-950 p-2">
        {children}
        {footerExtras}
      </div>

      {/* Classement live séparé pour ce mini-jeu */}
      {inRoom && (
        <div
          data-testid={`minigame-leaderboard-${gameId}`}
          className="shrink-0 border-t border-zinc-800 bg-zinc-950/85 px-3 py-2"
        >
          <div className="mb-1 flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-zinc-400">
            <span>Classement {title}</span>
            <span>{controlsHint}</span>
          </div>

          {roomLeaderboard.length === 0 ? (
            <p className="text-[11px] text-zinc-500">{emptyLeaderboardText}</p>
          ) : (
            <div className="flex max-h-16 flex-wrap gap-1.5 overflow-y-auto">
              {roomLeaderboard.slice(0, 5).map((entry, idx) => {
                const medal =
                  idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : `${idx + 1}.`;
                const isSelf = viewerId === entry.playerId;
                return (
                  <span
                    key={entry.playerId}
                    className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] ${
                      isSelf
                        ? 'border-zinc-500 bg-zinc-800 font-semibold text-white'
                        : 'border-zinc-800 bg-zinc-900 text-zinc-300'
                    }`}
                  >
                    <span>{medal}</span>
                    <span className="max-w-[90px] truncate">{entry.pseudo}</span>
                    <span className="font-mono font-bold text-zinc-100">{entry.bestScore}</span>
                  </span>
                );
              })}
            </div>
          )}
        </div>
      )}
    </aside>
  );
}
