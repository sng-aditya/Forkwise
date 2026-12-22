import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  ChevronDown,
  FolderOpen,
  Grid3X3,
  LayoutDashboard,
  LogIn,
  LogOut,
  Moon,
  Settings,
  Sun,
  TrendingUp,
  User,
} from 'lucide-react';
import type { AppScreen, UserAccount } from '../types/chess';

interface UserMenuProps {
  user: UserAccount;
  isLight: boolean;
  onNavigate: (screen: AppScreen) => void;
  onTheme: () => void;
  onSignIn: () => void;
  onSignOut: () => void;
}

export function UserMenu({
  user,
  isLight,
  onNavigate,
  onTheme,
  onSignIn,
  onSignOut,
}: UserMenuProps) {
  const [open, setOpen] = useState(false);
  const container = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (event: MouseEvent | PointerEvent | TouchEvent) => {
      if (container.current && !container.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setOpen(false);
        trigger.current?.focus();
      }
    };
    // Use capture phase so clicks on the chessboard or other stopping-propagation elements still close the menu!
    document.addEventListener('pointerdown', handleOutside, true);
    document.addEventListener('mousedown', handleOutside, true);
    document.addEventListener('touchstart', handleOutside, true);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('pointerdown', handleOutside, true);
      document.removeEventListener('mousedown', handleOutside, true);
      document.removeEventListener('touchstart', handleOutside, true);
      document.removeEventListener('keydown', handleKey);
    };
  }, [open]);

  const navigate = (screen: AppScreen) => {
    setOpen(false);
    onNavigate(screen);
  };

  return (
    <div className="fw-user-menu" ref={container}>
      <button
        ref={trigger}
        className="fw-user-trigger"
        aria-expanded={open}
        aria-controls="fw-account-panel"
        onClick={() => setOpen((v) => !v)}
      >
        <span className="fw-user-avatar">
          <User size={19} />
        </span>
        <span className="fw-user-name">{user.isGuest ? 'Guest' : user.displayName}</span>
        <ChevronDown size={16} />
      </button>

      {open && (
        <div id="fw-account-panel" className="fw-account-panel">
          <div className="fw-account-heading">
            <strong>{user.displayName}</strong>
            <span>{user.isGuest ? 'Guest workspace' : user.email}</span>
          </div>
          <button onClick={() => navigate('dashboard')}>
            <LayoutDashboard size={18} /> My dashboard
          </button>
          <button onClick={() => navigate('library')}>
            <FolderOpen size={18} /> My games
          </button>
          <button onClick={() => navigate('performance')}>
            <TrendingUp size={18} /> My performance
          </button>
          <button onClick={() => navigate('weaknesses')}>
            <AlertTriangle size={18} /> My weaknesses
          </button>
          <button onClick={() => navigate('settings')}>
            <Grid3X3 size={18} /> Board &amp; sound tools
          </button>
          <button onClick={() => navigate('settings')}>
            <Settings size={18} /> Settings
          </button>
          <button
            onClick={() => {
              onTheme();
              setOpen(false);
              trigger.current?.focus();
            }}
          >
            {isLight ? <Moon size={18} /> : <Sun size={18} />} Use {isLight ? 'dark' : 'light'}{' '}
            theme
          </button>
          <div className="fw-account-divider" />
          <button
            onClick={() => {
              setOpen(false);
              if (user.isGuest) onSignIn();
              else onSignOut();
            }}
          >
            {user.isGuest ? <LogIn size={18} /> : <LogOut size={18} />}{' '}
            {user.isGuest ? 'Sign in / register' : 'Sign out'}
          </button>
        </div>
      )}
    </div>
  );
}
