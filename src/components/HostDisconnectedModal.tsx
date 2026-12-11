import { AlertTriangle, Home } from 'lucide-react';

interface HostDisconnectedModalProps {
  reason: string;
  onReturnHome: () => void;
}

export function HostDisconnectedModal({ reason, onReturnHome }: HostDisconnectedModalProps) {
  return (
    <div
      role="dialog"
      aria-modal="true"
      data-testid="host-disconnected-modal"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/85 p-4 backdrop-blur-md"
    >
      <div className="w-full max-w-md rounded-3xl border border-rose-500/35 bg-slate-900 p-6 text-center shadow-2xl">
        <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-rose-500/15 text-rose-400">
          <AlertTriangle className="h-7 w-7" />
        </div>
        <h2 className="text-xl font-bold text-white">Salle fermée</h2>
        <p className="mt-2 text-sm leading-relaxed text-slate-300">{reason}</p>
        <button
          type="button"
          onClick={onReturnHome}
          data-testid="modal-return-home-btn"
          className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 to-cyan-600 px-5 py-3 text-sm font-semibold text-white transition hover:from-violet-500 hover:to-cyan-500"
        >
          <Home className="h-4 w-4" />
          <span>Retour à l&apos;accueil</span>
        </button>
      </div>
    </div>
  );
}
