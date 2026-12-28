import { StrictMode, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import './index.css';
import './design-system.css';
import './visual-refinements.css';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { SwUpdateBanner } from './components/SwUpdateBanner.tsx';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <Suspense fallback={<div role="status" className="fw-loading">Loading Forkwise…</div>}>
        <App />
      </Suspense>
      <SwUpdateBanner />
    </ErrorBoundary>
  </StrictMode>
);
