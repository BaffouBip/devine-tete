/**
 * Crée un intervalle résilient aux onglets en arrière-plan via un Blob Web Worker.
 * Les navigateurs brident `window.setInterval` jusqu'à 1x/minute sur les onglets inactifs,
 * ce qui provoquait des timeouts WebSocket/MQTT ; un Web Worker dédié conserve sa cadence.
 */
export function createBackgroundInterval(callback: () => void, intervalMs: number): () => void {
  if (typeof window === 'undefined') {
    return () => {};
  }

  let stopped = false;
  let worker: Worker | null = null;
  let blobUrl: string | null = null;
  let fallbackTimer: number | null = null;

  const stop = () => {
    if (stopped) return;
    stopped = true;
    if (worker) {
      try {
        worker.terminate();
      } catch {
        // Ignorer
      }
      worker = null;
    }
    if (blobUrl) {
      try {
        URL.revokeObjectURL(blobUrl);
      } catch {
        // Ignorer
      }
      blobUrl = null;
    }
    if (fallbackTimer !== null) {
      window.clearInterval(fallbackTimer);
      fallbackTimer = null;
    }
  };

  if (typeof Worker !== 'undefined' && typeof Blob !== 'undefined') {
    try {
      const workerCode = `
        const ms = ${Math.max(250, Math.round(intervalMs))};
        setInterval(() => postMessage(0), ms);
      `;
      const blob = new Blob([workerCode], { type: 'application/javascript' });
      blobUrl = URL.createObjectURL(blob);
      worker = new Worker(blobUrl);
      worker.onmessage = () => {
        if (!stopped) callback();
      };
      worker.onerror = () => {
        // Repli silencieux sur setInterval classique si CSP bloque les Blob Workers
        if (worker) {
          try {
            worker.terminate();
          } catch {
            // Ignorer
          }
          worker = null;
        }
        if (blobUrl) {
          try {
            URL.revokeObjectURL(blobUrl);
          } catch {
            // Ignorer
          }
          blobUrl = null;
        }
        if (!stopped && fallbackTimer === null) {
          fallbackTimer = window.setInterval(callback, intervalMs);
        }
      };
      return stop;
    } catch {
      // Repli ci-dessous
    }
  }

  fallbackTimer = window.setInterval(callback, intervalMs);
  return stop;
}
