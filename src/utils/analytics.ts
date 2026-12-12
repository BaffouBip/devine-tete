/// <reference types="vite/client" />

declare global {
  interface Window {
    dataLayer?: unknown[];
    gtag?: (...args: unknown[]) => void;
  }
}

const GA_MEASUREMENT_ID =
  (import.meta.env.VITE_GA_MEASUREMENT_ID as string | undefined)?.trim() || '';

let initialized = false;

export function isAnalyticsConfigured(): boolean {
  return /^G-[A-Z0-9]+$/i.test(GA_MEASUREMENT_ID);
}

export function getAnalyticsMeasurementId(): string {
  return GA_MEASUREMENT_ID;
}

/**
 * Initialise Google Analytics 4 (`gtag.js`) uniquement si un ID valide (`G-XXXXXXXXXX`)
 * est configuré via `VITE_GA_MEASUREMENT_ID`. Ne génère aucune requête si absent.
 */
export function initAnalytics(): void {
  if (initialized || typeof window === 'undefined' || !isAnalyticsConfigured()) {
    return;
  }
  initialized = true;

  window.dataLayer = window.dataLayer || [];
  window.gtag = function gtag(...args: unknown[]) {
    window.dataLayer!.push(args);
  };

  window.gtag('js', new Date());
  window.gtag('config', GA_MEASUREMENT_ID, {
    anonymize_ip: true,
    send_page_view: true,
  });

  const script = document.createElement('script');
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(GA_MEASUREMENT_ID)}`;
  document.head.appendChild(script);
}

export function trackEvent(
  eventName: string,
  params?: Record<string, string | number | boolean>
): void {
  if (!isAnalyticsConfigured() || typeof window === 'undefined' || !window.gtag) {
    return;
  }
  try {
    window.gtag('event', eventName, params ?? {});
  } catch {
    // Ignorer
  }
}
