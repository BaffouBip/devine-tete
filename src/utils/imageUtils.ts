const MAX_DIMENSION = 600;
const TARGET_MAX_BYTES = 60 * 1024; // 60 Ko en Base64 pour transfert fluide sur mobile/relais
const URL_FETCH_TIMEOUT_MS = 8000;

export interface CompressedImageResult {
  dataUrl: string;
  sizeKb: number;
  width: number;
  height: number;
}

function supportsWebP(): boolean {
  const testCanvas = document.createElement('canvas');
  testCanvas.width = 2;
  testCanvas.height = 2;
  return testCanvas.toDataURL('image/webp').startsWith('data:image/webp');
}

function loadImageFromSrc(src: string, crossOrigin?: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    if (crossOrigin) {
      img.crossOrigin = crossOrigin;
    }

    const timer = window.setTimeout(() => {
      reject(new Error("Délai dépassé lors du chargement de l'image."));
    }, URL_FETCH_TIMEOUT_MS);

    img.onload = () => {
      window.clearTimeout(timer);
      resolve(img);
    };
    img.onerror = () => {
      window.clearTimeout(timer);
      reject(new Error("Impossible de décoder cette image."));
    };
    img.src = src;
  });
}

function renderCompressedDataUrl(
  img: HTMLImageElement,
  maxSide: number,
  mimeType: string,
  quality: number
): { dataUrl: string; width: number; height: number } {
  const naturalW = img.naturalWidth || img.width || 1;
  const naturalH = img.naturalHeight || img.height || 1;
  const scale = Math.min(1, maxSide / Math.max(naturalW, naturalH));
  const width = Math.max(1, Math.round(naturalW * scale));
  const height = Math.max(1, Math.round(naturalH * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Contexte graphique 2D indisponible dans ce navigateur.');
  }

  if (mimeType === 'image/jpeg') {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
  } else {
    ctx.clearRect(0, 0, width, height);
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(img, 0, 0, width, height);

  const dataUrl = canvas.toDataURL(mimeType, quality);
  return { dataUrl, width, height };
}

function compressLoadedImage(img: HTMLImageElement): CompressedImageResult {
  const mimeType = supportsWebP() ? 'image/webp' : 'image/jpeg';

  const attempts: Array<{ maxSide: number; quality: number }> = [
    { maxSide: MAX_DIMENSION, quality: 0.75 },
    { maxSide: MAX_DIMENSION, quality: 0.6 },
    { maxSide: MAX_DIMENSION, quality: 0.48 },
    { maxSide: 460, quality: 0.55 },
    { maxSide: 360, quality: 0.45 },
    { maxSide: 280, quality: 0.4 },
  ];

  let latest = renderCompressedDataUrl(img, MAX_DIMENSION, mimeType, 0.75);

  for (const step of attempts) {
    latest = renderCompressedDataUrl(img, step.maxSide, mimeType, step.quality);
    if (latest.dataUrl.length <= TARGET_MAX_BYTES) {
      break;
    }
  }

  const sizeKb = Math.max(1, Math.round(latest.dataUrl.length / 1024));
  return {
    dataUrl: latest.dataUrl,
    sizeKb,
    width: latest.width,
    height: latest.height,
  };
}

/**
 * Redimensionne (max 600x600 px) et compresse un fichier image ou Blob (< 80 Ko en Base64).
 */
export async function compressImageFile(fileOrBlob: Blob): Promise<CompressedImageResult> {
  if (fileOrBlob.type && !fileOrBlob.type.startsWith('image/')) {
    throw new Error('Le fichier sélectionné ne semble pas être une image valide.');
  }

  const objectUrl = URL.createObjectURL(fileOrBlob);
  try {
    const img = await loadImageFromSrc(objectUrl);
    return compressLoadedImage(img);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Charge une image depuis une URL directe (http/https ou data:image/) puis la compresse.
 * Fournit un message clair si le site distant bloque l'accès CORS.
 */
export async function loadAndCompressImageUrl(rawUrl: string): Promise<CompressedImageResult> {
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    throw new Error("Veuillez coller une URL d'image valide.");
  }

  const isDataUrl = trimmed.startsWith('data:image/');
  const isHttpUrl = /^https?:\/\//i.test(trimmed);

  if (!isDataUrl && !isHttpUrl) {
    throw new Error("L'URL doit commencer par http://, https:// ou data:image/.");
  }

  if (isDataUrl) {
    const response = await fetch(trimmed);
    const blob = await response.blob();
    return compressImageFile(blob);
  }

  // Tentative 1 : fetch CORS pour récupérer le Blob et le compresser proprement
  try {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), URL_FETCH_TIMEOUT_MS);
    try {
      const response = await fetch(trimmed, {
        mode: 'cors',
        signal: controller.signal,
      });
      if (!response.ok) {
        throw new Error(`Statut HTTP ${response.status}`);
      }
      const blob = await response.blob();
      return await compressImageFile(blob);
    } finally {
      window.clearTimeout(timer);
    }
  } catch {
    // Tentative 2 : chargement via balise <img> avec crossOrigin="anonymous"
    try {
      const img = await loadImageFromSrc(trimmed, 'anonymous');
      return compressLoadedImage(img);
    } catch {
      throw new Error(
        "Impossible de charger cette image directement (blocage de sécurité CORS du site distant ou lien invalide). Astuce : faites clic-droit > « Copier l'image » puis appuyez sur Ctrl+V ici !"
      );
    }
  }
}
