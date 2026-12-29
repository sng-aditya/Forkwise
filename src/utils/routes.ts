import type { AppScreen } from '../types/chess';

export interface RouteEntry {
  id: AppScreen;
  path: string;
  label: string;
  group: 'play' | 'analyse' | 'learn' | 'live' | 'account' | 'info';
}

export const ROUTE_REGISTRY: readonly RouteEntry[] = [
  { id: 'play-setup', path: '/', label: 'Play', group: 'play' },
  { id: 'landing', path: '/home', label: 'Home', group: 'info' },
  { id: 'dashboard', path: '/dashboard', label: 'Dashboard', group: 'account' },
  { id: 'play', path: '/play/live', label: 'Live Game', group: 'play' },
  { id: 'online', path: '/play/online', label: 'Friend Game', group: 'play' },
  { id: 'analyse', path: '/analyse', label: 'Analyse', group: 'analyse' },
  { id: 'image-analysis', path: '/analyse/image', label: 'Image Analysis', group: 'analyse' },
  { id: 'analysis', path: '/workspace', label: 'Workspace', group: 'analyse' },
  { id: 'review', path: '/review', label: 'Game Review', group: 'analyse' },
  { id: 'report', path: '/report', label: 'Game Report', group: 'analyse' },
  { id: 'library', path: '/games', label: 'Games', group: 'analyse' },
  { id: 'openings', path: '/openings', label: 'Openings', group: 'learn' },
  { id: 'broadcasts', path: '/broadcasts', label: 'Broadcasts', group: 'live' },
  { id: 'performance', path: '/performance', label: 'Performance', group: 'account' },
  { id: 'weaknesses', path: '/weaknesses', label: 'Weaknesses', group: 'account' },
  { id: 'training', path: '/training', label: 'Training', group: 'learn' },
  { id: 'puzzles', path: '/puzzles', label: 'Puzzles', group: 'learn' },
  { id: 'settings', path: '/settings', label: 'Settings', group: 'account' },
  { id: 'about', path: '/about', label: 'About', group: 'info' },
  { id: 'privacy', path: '/privacy', label: 'Privacy', group: 'info' },
] as const;

export const SCREEN_TO_PATH: Record<AppScreen, string> = {
  ...(Object.fromEntries(
    ROUTE_REGISTRY.map((entry) => [entry.id, entry.path]),
  ) as Record<Exclude<AppScreen, 'not-found'>, string>),
  'not-found': '/404',
};

export const PATH_TO_SCREEN: Record<string, AppScreen> = Object.fromEntries(
  ROUTE_REGISTRY.map((entry) => [entry.path, entry.id]),
) as Record<string, AppScreen>;

/**
 * Legacy and shorthand path aliases mapped to canonical AppScreen identifiers.
 */
export const ROUTE_ALIASES: Record<string, AppScreen> = {
  '/play': 'play-setup',
  '/broadcast': 'broadcasts',
  '/live': 'broadcasts',
  '/image': 'image-analysis',
  '/images': 'image-analysis',
  '/game': 'online',
};

export interface NavDestination {
  id: AppScreen;
  label: string;
  group?: RouteEntry['group'];
}

export const DESKTOP_PRIMARY_NAV: readonly NavDestination[] = [
  { id: 'play-setup', label: 'Play' },
  { id: 'analyse', label: 'Analyse' },
  { id: 'library', label: 'Games' },
  { id: 'openings', label: 'Openings' },
  { id: 'broadcasts', label: 'Broadcasts' },
  { id: 'training', label: 'Puzzles' },
  { id: 'settings', label: 'Settings' },
] as const;

export const MOBILE_BOTTOM_NAV: readonly NavDestination[] = [
  { id: 'analyse', label: 'Analyse' },
  { id: 'training', label: 'Puzzles' },
  { id: 'play-setup', label: 'Play' },
  { id: 'library', label: 'Games' },
  { id: 'settings', label: 'Profile' },
] as const;

/**
 * Compact secondary navigation rendered in the desktop footer so secondary pages
 * remain one click away without adding any overflow button to the top header bar.
 */
export const FOOTER_SECONDARY_NAV: readonly NavDestination[] = [
  { id: 'dashboard', label: 'Dashboard' },
  { id: 'performance', label: 'Performance' },
  { id: 'weaknesses', label: 'Weaknesses' },
  { id: 'about', label: 'About Us' },
  { id: 'privacy', label: 'Privacy Policy' },
] as const;

/**
 * Full destination list shown in the mobile-only ExtraNavigation drawer menu.
 * Kept to 12 distinct destinations (symmetric 2x6 grid); legacy /workspace and
 * /training URLs remain valid in ROUTE_REGISTRY and highlight Analyse / Puzzles.
 */
export const ALL_DESTINATIONS: readonly NavDestination[] = [
  { id: 'play-setup', label: 'Play', group: 'play' },
  { id: 'analyse', label: 'Analyse', group: 'analyse' },
  { id: 'library', label: 'Games', group: 'analyse' },
  { id: 'openings', label: 'Openings', group: 'learn' },
  { id: 'broadcasts', label: 'Broadcasts', group: 'live' },
  { id: 'puzzles', label: 'Puzzles', group: 'learn' },
  { id: 'dashboard', label: 'Dashboard', group: 'account' },
  { id: 'performance', label: 'Performance', group: 'account' },
  { id: 'weaknesses', label: 'Weaknesses', group: 'account' },
  { id: 'settings', label: 'Settings', group: 'account' },
  { id: 'about', label: 'About', group: 'info' },
  { id: 'privacy', label: 'Privacy', group: 'info' },
] as const;

export const BOARD_SCREENS: ReadonlySet<AppScreen> = new Set<AppScreen>([
  'analysis',
  'review',
  'play',
]);

export function isBoardScreen(screen: AppScreen): boolean {
  return BOARD_SCREENS.has(screen);
}

export function normalizePath(rawPath: string): string {
  const cleaned = (rawPath || '/').split('?')[0].split('#')[0].replace(/\/+$/, '');
  return cleaned || '/';
}

export function pathForScreen(screen: AppScreen): string {
  return SCREEN_TO_PATH[screen] || '/';
}

export function isPositionPath(rawPath: string): boolean {
  return normalizePath(rawPath).startsWith('/position/');
}

export function isBroadcastPath(rawPath: string): boolean {
  const p = normalizePath(rawPath);
  return p === '/broadcasts' || p.startsWith('/broadcasts/') || p === '/broadcast' || p.startsWith('/broadcast/');
}

export function slugifySegment(text: string): string {
  return (text || 'tournament')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60) || 'tournament';
}

export function parseBroadcastPath(rawPath: string): {
  tourSlug?: string;
  roundId?: string;
  boardId?: string;
} {
  const p = normalizePath(rawPath);
  const parts = p.split('/').filter(Boolean);
  if (parts[0] !== 'broadcasts' && parts[0] !== 'broadcast') return {};
  return {
    tourSlug: parts[1] ? decodeURIComponent(parts[1]) : undefined,
    roundId: parts[2] ? decodeURIComponent(parts[2]) : undefined,
    boardId: parts[3] ? decodeURIComponent(parts[3]) : undefined,
  };
}

export function buildBroadcastPath(
  tourName?: string | null,
  roundId?: string | null,
  boardId?: string | null,
): string {
  if (!roundId) return '/broadcasts';
  const slug = slugifySegment(tourName || 'tournament');
  const base = `/broadcasts/${slug}/${encodeURIComponent(roundId)}`;
  return boardId ? `${base}/${encodeURIComponent(boardId)}` : base;
}

export function parseOnlinePathId(rawPath: string): string | null {
  const parts = normalizePath(rawPath).split('/').filter(Boolean);
  if (parts[0] === 'play' && parts[1] === 'online' && parts[2]) {
    return decodeURIComponent(parts[2]);
  }
  return null;
}

export function resolveScreenFromUrl(
  rawPathnameOrUrl?: string,
  hasOnlineId = false,
): AppScreen {
  if (hasOnlineId) return 'online';
  let pathname = '/';
  let search = '';
  try {
    if (rawPathnameOrUrl && (rawPathnameOrUrl.startsWith('http://') || rawPathnameOrUrl.startsWith('https://'))) {
      const parsed = new URL(rawPathnameOrUrl);
      pathname = parsed.pathname;
      search = parsed.search;
    } else if (rawPathnameOrUrl) {
      const [p, s] = rawPathnameOrUrl.split('?');
      pathname = p || '/';
      search = s ? `?${s}` : '';
    } else if (typeof window !== 'undefined') {
      pathname = window.location.pathname || '/';
      search = window.location.search || '';
    }
  } catch {
    pathname = '/';
  }

  if (search) {
    const params = new URLSearchParams(search);
    if (params.get('game')) return 'online';
    if (params.get('position')) return 'analysis';
  }

  const p = normalizePath(pathname);
  if (p.startsWith('/position/')) return 'analysis';
  if (p.startsWith('/broadcasts/') || p.startsWith('/broadcast/')) return 'broadcasts';
  if (p.startsWith('/play/online/')) return 'online';
  if (p in ROUTE_ALIASES) return ROUTE_ALIASES[p];
  return PATH_TO_SCREEN[p] || 'not-found';
}

export function isRouteActive(
  currentScreen: AppScreen,
  targetScreen: AppScreen,
  scope: 'desktop' | 'mobile' | 'exact' = 'exact',
): boolean {
  if (scope === 'exact') return currentScreen === targetScreen;

  if (scope === 'desktop') {
    if (targetScreen === 'play-setup') {
      return currentScreen === 'play' || currentScreen === 'play-setup' || currentScreen === 'online';
    }
    if (targetScreen === 'analyse') {
      return (
        currentScreen === 'analyse' ||
        currentScreen === 'image-analysis' ||
        currentScreen === 'analysis' ||
        currentScreen === 'review' ||
        currentScreen === 'report'
      );
    }
    if (targetScreen === 'analysis') {
      return currentScreen === 'analysis' || currentScreen === 'review';
    }
    if (targetScreen === 'training') {
      return currentScreen === 'training' || currentScreen === 'puzzles';
    }
    return currentScreen === targetScreen;
  }

  // mobile bottom bar grouping
  if (targetScreen === 'analyse') {
    return (
      currentScreen === 'analyse' ||
      currentScreen === 'image-analysis' ||
      currentScreen === 'analysis' ||
      currentScreen === 'review' ||
      currentScreen === 'report'
    );
  }
  if (targetScreen === 'training') {
    return (
      currentScreen === 'training' ||
      currentScreen === 'puzzles' ||
      currentScreen === 'weaknesses' ||
      currentScreen === 'openings'
    );
  }
  if (targetScreen === 'play-setup') {
    return currentScreen === 'play' || currentScreen === 'play-setup' || currentScreen === 'online';
  }
  if (targetScreen === 'settings') {
    return currentScreen === 'settings' || currentScreen === 'dashboard';
  }
  return currentScreen === targetScreen;
}

export function shouldConfirmAbandon(
  currentScreen: AppScreen,
  nextScreen: AppScreen,
  gameOver: boolean,
  movesCount: number,
): boolean {
  if (gameOver || nextScreen === currentScreen) return false;
  if (currentScreen === 'play') return movesCount > 0;
  if (currentScreen === 'online') return movesCount > 0;
  return false;
}
