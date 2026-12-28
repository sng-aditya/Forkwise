import { useEffect, useState } from 'react';

export function SwUpdateBanner() {
  const [waitingWorker, setWaitingWorker] = useState<ServiceWorker | null>(null);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    if (!('serviceWorker' in navigator) || !import.meta.env.PROD) return;

    let isRefreshing = false;
    let disposed = false;

    const handleControllerChange = () => {
      if (isRefreshing) return;
      isRefreshing = true;
      window.location.reload();
    };

    const showWaiting = (worker: ServiceWorker | null) => {
      if (disposed || !worker) return;
      setWaitingWorker(worker);
      setDismissed(false);
    };

    const trackRegistration = (reg: ServiceWorkerRegistration) => {
      if (reg.waiting) {
        showWaiting(reg.waiting);
      }

      reg.addEventListener('updatefound', () => {
        const installing = reg.installing;
        if (!installing) return;
        installing.addEventListener('statechange', () => {
          if (installing.state === 'installed' && navigator.serviceWorker.controller) {
            showWaiting(installing);
          }
        });
      });
    };

    const register = () => {
      navigator.serviceWorker
        .register('/sw.js')
        .then(trackRegistration)
        .catch(() => {});
    };

    navigator.serviceWorker.addEventListener('controllerchange', handleControllerChange);
    if (document.readyState === 'complete') {
      register();
    } else {
      window.addEventListener('load', register, { once: true });
    }

    return () => {
      disposed = true;
      navigator.serviceWorker.removeEventListener('controllerchange', handleControllerChange);
      window.removeEventListener('load', register);
    };
  }, []);

  if (!waitingWorker || dismissed) return null;

  const handleReload = () => {
    waitingWorker.postMessage({ type: 'SKIP_WAITING' });
  };

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 right-4 z-[9999] flex items-center gap-3 rounded-xl border border-white/15 bg-slate-900/95 px-4 py-2.5 text-xs text-slate-100 shadow-2xl backdrop-blur"
    >
      <span className="font-medium">Update available</span>
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={handleReload}
          className="cursor-pointer rounded-lg bg-emerald-600 px-3 py-1 font-semibold text-white transition hover:bg-emerald-500"
        >
          Reload
        </button>
        <button
          type="button"
          onClick={() => setDismissed(true)}
          className="cursor-pointer rounded-lg border border-white/10 bg-slate-800 px-2.5 py-1 font-medium text-slate-300 transition hover:bg-slate-700 hover:text-white"
        >
          Later
        </button>
      </div>
    </div>
  );
}
