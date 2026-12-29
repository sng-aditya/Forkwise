import { useEffect, useRef } from 'react';
import { Menu } from 'lucide-react';
import { ALL_DESTINATIONS, isRouteActive } from '../utils/routes';
import type { AppScreen } from '../types/chess';

function isMenuDestinationActive(current: AppScreen, target: AppScreen): boolean {
  if (target === 'play-setup' || target === 'analyse') {
    return isRouteActive(current, target, 'mobile');
  }
  if (target === 'puzzles') {
    return current === 'puzzles' || current === 'training';
  }
  return isRouteActive(current, target, 'exact');
}

export function ExtraNavigation({ screen, navigate }: {
  screen: AppScreen;
  navigate: (screen: AppScreen) => void;
}) {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const close = (event: PointerEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) ref.current.open = false;
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && ref.current?.open) {
        ref.current.open = false;
        ref.current.querySelector('summary')?.focus();
      }
    };
    const handleFocusOut = (event: FocusEvent) => {
      const next = event.relatedTarget as Node | null;
      if (ref.current?.open && (!next || !ref.current.contains(next))) {
        ref.current.open = false;
      }
    };
    const el = ref.current;
    document.addEventListener('pointerdown', close, true);
    document.addEventListener('keydown', escape);
    el?.addEventListener('focusout', handleFocusOut);
    return () => {
      document.removeEventListener('pointerdown', close, true);
      document.removeEventListener('keydown', escape);
      el?.removeEventListener('focusout', handleFocusOut);
    };
  }, []);
  return <details ref={ref} className="fw-extra-nav lg:hidden">
    <summary aria-label="Menu">
      <Menu size={19} aria-hidden="true" />
    </summary>
    <nav aria-label="More pages" className="fw-extra-nav-panel">
      {ALL_DESTINATIONS.map(({ id, label }) => <button key={id} type="button"
        aria-current={isMenuDestinationActive(screen, id) ? 'page' : undefined}
        onClick={() => { if (ref.current) ref.current.open = false; navigate(id); }}>
        {label}
      </button>)}
    </nav>
  </details>;
}
