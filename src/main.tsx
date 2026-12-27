import { StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import './design-system.css';
import './visual-refinements.css';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <Suspense fallback={<div role="status" className="fw-loading">Loading Forkwise…</div>}>
        <App />
      </Suspense>
    </ErrorBoundary>
  </StrictMode>
);
