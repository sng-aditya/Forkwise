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
      className="fixed bottom-[calc(70px+env(safe-area-inset-bottom,0px))] right-[calc(16px+env(safe-area-inset-right,0px))] z-[9999] flex items-center gap-3 rounded-xl border border-slate-600/60 bg-slate-900/95 px-4 py-2.5 text-sm text-slate-100 shadow-2xl backdrop-blur lg:bottom-[calc(16px+env(safe-area-inset-bottom,0px))]"
    >
      <span className="font-medium">Update available</span>
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={handleReload}
          className="min-h-[36px] cursor-pointer rounded-lg bg-emerald-700 px-3 py-1.5 font-semibold text-white transition hover:bg-emerald-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-400 pointer-coarse:min-h-[44px]"
        >
          Reload
        </button>
        <button
          type="button"
          onClick={() => setDismissed(true)}
          className="min-h-[36px] cursor-pointer rounded-lg border border-slate-600 bg-slate-800 px-2.5 py-1.5 font-medium text-slate-200 transition hover:bg-slate-700 hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-300 pointer-coarse:min-h-[44px]"
        >
          Later
        </button>
      </div>
    </div>
  );
}
