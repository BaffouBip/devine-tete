import { useEffect } from 'react';
import { X } from 'lucide-react';

interface ImageLightboxProps {
  imageDataUrl: string;
  pseudo: string;
  label?: string;
  onClose: () => void;
}

export function ImageLightbox({ imageDataUrl, pseudo, label, onClose }: ImageLightboxProps) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      data-testid="image-lightbox"
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4 backdrop-blur-md"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative flex max-h-[90vh] max-w-3xl flex-col overflow-hidden rounded-3xl border border-zinc-800 bg-zinc-900 shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-zinc-800 px-5 py-3.5">
          <div>
            <p className="text-sm font-bold text-zinc-100">Carte de {pseudo}</p>
            {label && <p className="text-xs text-zinc-300">{label}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer le zoom"
            className="rounded-xl border border-zinc-800 bg-zinc-950 p-2 text-zinc-300 transition hover:bg-zinc-800 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex items-center justify-center bg-zinc-950 p-4">
          <img
            src={imageDataUrl}
            alt={`Carte de ${pseudo}`}
            className="max-h-[72vh] max-w-full rounded-xl object-contain"
          />
        </div>
      </div>
    </div>
  );
}
