import {
  DEFAULT_CLASSIFICATION_RULES,
  DEFAULT_ENGINE_CONFIG,
  type SavedGame,
  type UserAccount,
  type UserPreferences,
} from '../types/chess';

const ACCOUNTS_KEY = 'gm_chess_accounts_v1';
const ACTIVE_USER_KEY = 'gm_chess_active_user_v1';
const GAMES_KEY = 'gm_chess_games_v1';

export const DEFAULT_PREFERENCES: UserPreferences = {
  boardTheme: 'classic',
  pieceTheme: 'cburnett',
  soundEnabled: true,
  soundPack: 'classic',
  defaultOrientation: 'w',
  themeMode: 'system',
  explanationLevel: 'intermediate',
  engineConfig: DEFAULT_ENGINE_CONFIG,
  classificationRules: DEFAULT_CLASSIFICATION_RULES,
};

/**
 * Lightweight deterministic hash for local-only browser profile separation.
 * Note: Accounts in this MVP are stored strictly in browser localStorage
 * without a backend auth server. Do not reuse real passwords.
 */
function simpleHash(str: string): string {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16);
}

export function getGuestAccount(): UserAccount {
  const accounts = loadAccounts();
  const existing = accounts.find((a) => a.id === 'guest');
  if (existing) return existing;
  const guest: UserAccount = {
    id: 'guest',
    email: 'guest@local',
    displayName: 'Guest Analyst',
    isGuest: true,
    preferences: DEFAULT_PREFERENCES,
    createdAt: new Date().toISOString(),
  };
  saveAccounts([...accounts, guest]);
  return guest;
}

function loadAccounts(): UserAccount[] {
  try {
    const raw = localStorage.getItem(ACCOUNTS_KEY);
    if (!raw) return [];
    const parsedRaw: unknown = JSON.parse(raw);
    if (!Array.isArray(parsedRaw)) return [];
    const parsed = parsedRaw as UserAccount[];
    const migratePieces = !localStorage.getItem('forkwise_minimal_default_v1');
    const accounts = parsed.map((a) => ({
      ...a,
      preferences: {
        ...DEFAULT_PREFERENCES,
        ...(a.preferences || {}),
        ...(migratePieces && a.preferences?.pieceTheme === 'neo' ? { pieceTheme: 'minimal' as const } : {}),
      },
    }));
    if (migratePieces) {
      safeSetItem(ACCOUNTS_KEY, JSON.stringify(accounts));
      safeSetItem('forkwise_minimal_default_v1', '1');
    }
    return accounts;
  } catch {
    return [];
  }
}

function safeSetItem(key: string, value: string): boolean {
  try {
    localStorage.setItem(key, value);
    return true;
  } catch (err) {
    console.warn(`Failed to write ${key} to localStorage (quota exceeded or blocked):`, err);
    return false;
  }
}

function saveAccounts(accounts: UserAccount[]) {
  safeSetItem(ACCOUNTS_KEY, JSON.stringify(accounts));
}

export function getActiveUser(): UserAccount {
  let activeId: string | null = null;
  try {
    activeId = localStorage.getItem(ACTIVE_USER_KEY);
  } catch {
    activeId = null;
  }
  const accounts = loadAccounts();
  const found = accounts.find((a) => a.id === activeId);
  if (found) return found;
  return getGuestAccount();
}

export function setActiveUser(userId: string) {
  safeSetItem(ACTIVE_USER_KEY, userId);
}

export function registerAccount(
  email: string,
  password: string,
  displayName: string
): { user?: UserAccount; error?: string } {
  const normEmail = email.trim().toLowerCase();
  if (!normEmail || !normEmail.includes('@')) {
    return { error: 'Please enter a valid email address.' };
  }
  if (password.length < 4) {
    return { error: 'Password must be at least 4 characters.' };
  }

  const accounts = loadAccounts();
  if (accounts.some((a) => a.email === normEmail && !a.isGuest)) {
    return { error: 'An account with this email already exists.' };
  }

  const user: UserAccount = {
    id: `usr-${Date.now()}`,
    email: normEmail,
    displayName: displayName.trim() || normEmail.split('@')[0],
    isGuest: false,
    passwordHash: simpleHash(password),
    preferences: DEFAULT_PREFERENCES,
    createdAt: new Date().toISOString(),
  };

  saveAccounts([...accounts, user]);
  setActiveUser(user.id);
  return { user };
}

export function loginAccount(
  email: string,
  password: string
): { user?: UserAccount; error?: string } {
  const normEmail = email.trim().toLowerCase();
  const accounts = loadAccounts();
  const user = accounts.find((a) => a.email === normEmail && !a.isGuest);
  if (!user || user.passwordHash !== simpleHash(password)) {
    return { error: 'Invalid email or password.' };
  }
  setActiveUser(user.id);
  return { user };
}

export function updateUserPreferences(userId: string, prefs: UserPreferences): UserAccount {
  const accounts = loadAccounts();
  const idx = accounts.findIndex((a) => a.id === userId);
  if (idx >= 0) {
    accounts[idx] = { ...accounts[idx], preferences: prefs };
    saveAccounts(accounts);
    return accounts[idx];
  }
  const guest = getGuestAccount();
  guest.preferences = prefs;
  saveAccounts([...accounts.filter((a) => a.id !== 'guest'), guest]);
  return guest;
}

function loadAllGames(): SavedGame[] {
  try {
    const raw = localStorage.getItem(GAMES_KEY);
    return raw ? (JSON.parse(raw) as SavedGame[]) : [];
  } catch {
    return [];
  }
}

function saveAllGames(games: SavedGame[]) {
  safeSetItem(GAMES_KEY, JSON.stringify(games));
}

export function getUserGames(ownerId: string): SavedGame[] {
  return loadAllGames()
    .filter((g) => g.ownerId === ownerId)
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

export function upsertSavedGame(game: SavedGame): SavedGame {
  const all = loadAllGames();
  const idx = all.findIndex((g) => g.id === game.id);
  const now = new Date().toISOString();
  const updated: SavedGame = {
    ...game,
    createdAt: idx >= 0 ? all[idx].createdAt : game.createdAt || now,
    updatedAt: now,
  };
  if (idx >= 0) {
    all[idx] = updated;
  } else {
    all.unshift(updated);
  }
  saveAllGames(all);
  return updated;
}

export function deleteSavedGame(gameId: string) {
  const all = loadAllGames().filter((g) => g.id !== gameId);
  saveAllGames(all);
}

export const SAMPLE_OPERA_GAME_PGN = `[Event "Paris Opera"]
[Date "1858.11.02"]
[White "Paul Morphy"]
[Black "Duke Karl / Count Isouard"]
[Result "1-0"]

1. e4 e5 2. Nf3 d6 3. d4 Bg4 4. dxe5 Bxf3 5. Qxf3 dxe5 6. Bc4 Nf6 7. Qb3 Qe7 8. Nc3 c6 9. Bg5 b5 10. Nxb5 cxb5 11. Bxb5+ Nbd7 12. O-O-O Rd8 13. Rxd7 Rxd7 14. Rd1 Qe6 15. Bxd7+ Nxd7 16. Qb8+ Nxb8 17. Rd8# 1-0`;
