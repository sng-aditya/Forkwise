import { useEffect, useRef } from 'react';
import { Menu } from 'lucide-react';
import { ALL_DESTINATIONS, isRouteActive } from '../utils/routes';
import type { AppScreen } from '../types/chess';

export function ExtraNavigation({ screen, navigate }: {
  screen: AppScreen;
  navigate: (screen: AppScreen) => void;
}) {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const close = (event: MouseEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) ref.current.open = false;
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && ref.current?.open) {
        ref.current.open = false;
        ref.current.querySelector('summary')?.focus();
      }
    };
    document.addEventListener('click', close);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('click', close);
      document.removeEventListener('keydown', escape);
    };
  }, []);
  return <details ref={ref} className="fw-extra-nav lg:hidden">
    <summary aria-label="Menu">
      <Menu size={19} aria-hidden="true" />
    </summary>
    <nav aria-label="All destinations" className="fw-extra-nav-panel">
      {ALL_DESTINATIONS.map(({ id, label }) => <button key={id} type="button"
        aria-current={isRouteActive(screen, id, 'exact') ? 'page' : undefined}
        onClick={() => { if (ref.current) ref.current.open = false; navigate(id); }}>
        {label}
      </button>)}
    </nav>
  </details>;
}
