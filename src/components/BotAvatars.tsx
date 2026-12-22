import React from 'react';

export interface ChessBot {
  id: string;
  name: string;
  elo: number;
  tier: string;
  tagline: string;
  bg: string;
  accent: string;
  shape: 'rook' | 'pawn' | 'knight' | 'bishop' | 'queen' | 'king' | 'owl' | 'fox' | 'shield' | 'star';
}

export const CHESS_BOTS: ChessBot[] = [
  { id: 'pip', name: 'Pip', elo: 600, tier: 'Beginner', tagline: 'Just learning the rules', bg: '#0d9488', accent: '#99f6e4', shape: 'pawn' },
  { id: 'nora', name: 'Nora', elo: 800, tier: 'Beginner', tagline: 'Loves early queen moves', bg: '#0284c7', accent: '#bae6fd', shape: 'owl' },
  { id: 'milo', name: 'Milo', elo: 1000, tier: 'Casual', tagline: 'Spots simple forks', bg: '#65a30d', accent: '#d9f99d', shape: 'fox' },
  { id: 'aria', name: 'Aria', elo: 1200, tier: 'Casual', tagline: 'Solid centre control', bg: '#16a34a', accent: '#bbf7d0', shape: 'knight' },
  { id: 'kavi', name: 'Kavi', elo: 1500, tier: 'Intermediate', tagline: 'Tricky opening traps', bg: '#ca8a04', accent: '#fef08a', shape: 'bishop' },
  { id: 'elena', name: 'Elena', elo: 1800, tier: 'Club', tagline: 'Sharp tactical defender', bg: '#ea580c', accent: '#fed7aa', shape: 'rook' },
  { id: 'viktor', name: 'Viktor', elo: 2000, tier: 'Advanced', tagline: 'Patient endgame grinder', bg: '#dc2626', accent: '#fecaca', shape: 'shield' },
  { id: 'sora', name: 'Sora', elo: 2200, tier: 'Master', tagline: 'Relentless attacking play', bg: '#9333ea', accent: '#e9d5ff', shape: 'queen' },
  { id: 'marcus', name: 'Marcus', elo: 2500, tier: 'Grandmaster', tagline: 'Deep positional mastery', bg: '#4f46e5', accent: '#c7d2fe', shape: 'king' },
  { id: 'nova', name: 'Nova', elo: 2850, tier: 'Max', tagline: 'Uncompromising precision', bg: '#0f172a', accent: '#34d399', shape: 'star' },
];

export const BotAvatar: React.FC<{ bot: ChessBot; className?: string }> = ({
  bot,
  className = 'w-11 h-11',
}) => {
  return (
    <svg viewBox="0 0 64 64" className={`${className} rounded-full shrink-0`}>
      <defs>
        <linearGradient id={`bot-${bot.id}`} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor={bot.bg} />
          <stop offset="100%" stopColor="#0f172a" />
        </linearGradient>
      </defs>
      <circle cx="32" cy="32" r="30" fill={`url(#bot-${bot.id})`} stroke={bot.accent} strokeWidth="2.5" />
      {bot.shape === 'pawn' && (
        <g fill={bot.accent}>
          <circle cx="32" cy="23" r="8" />
          <path d="M20 48c0-9 5-15 12-15s12 6 12 15H20z" />
        </g>
      )}
      {bot.shape === 'knight' && (
        <g fill={bot.accent}>
          <path d="M21 48h22V34c0-10-6-18-16-18l-2 5-8 6 4 5 7-3c0 6-7 10-7 19z" />
          <circle cx="29" cy="24" r="2" fill={bot.bg} />
        </g>
      )}
      {bot.shape === 'bishop' && (
        <g fill={bot.accent}>
          <circle cx="32" cy="14" r="3.5" />
          <path d="M32 18c-8 6-9 17-4 25h8c5-8 4-19-4-25z" />
          <rect x="20" y="45" width="24" height="4" rx="2" />
        </g>
      )}
      {bot.shape === 'rook' && (
        <g fill={bot.accent}>
          <path d="M19 16h5v5h5v-5h6v5h5v-5h5v11l-4 4v13l3 4H20l3-4V31l-4-4V16z" />
        </g>
      )}
      {bot.shape === 'queen' && (
        <g fill={bot.accent}>
          <circle cx="17" cy="21" r="3" />
          <circle cx="27" cy="16" r="3" />
          <circle cx="37" cy="16" r="3" />
          <circle cx="47" cy="21" r="3" />
          <path d="M19 46h26l3-21-9 9-7-13-7 13-9-9 3 21z" />
        </g>
      )}
      {bot.shape === 'king' && (
        <g fill={bot.accent}>
          <rect x="30" y="11" width="4" height="12" rx="2" />
          <rect x="26" y="15" width="12" height="4" rx="2" />
          <path d="M20 47h24l3-15c0-6-6-10-15-10s-15 4-15 10l3 15z" />
        </g>
      )}
      {bot.shape === 'owl' && (
        <g fill={bot.accent}>
          <circle cx="24" cy="28" r="7" />
          <circle cx="40" cy="28" r="7" />
          <circle cx="24" cy="28" r="3" fill={bot.bg} />
          <circle cx="40" cy="28" r="3" fill={bot.bg} />
          <polygon points="32,33 28,40 36,40" />
          <path d="M22 44c3 4 17 4 20 0" stroke={bot.accent} strokeWidth="3" fill="none" strokeLinecap="round" />
        </g>
      )}
      {bot.shape === 'fox' && (
        <g fill={bot.accent}>
          <polygon points="18,16 28,28 16,32" />
          <polygon points="46,16 36,28 48,32" />
          <polygon points="18,32 46,32 32,48" />
          <circle cx="27" cy="34" r="2" fill={bot.bg} />
          <circle cx="37" cy="34" r="2" fill={bot.bg} />
        </g>
      )}
      {bot.shape === 'shield' && (
        <g fill={bot.accent}>
          <path d="M32 14l16 7v11c0 9-7 15-16 18-9-3-16-9-16-18V21l16-7z" />
          <path d="M32 22v19M24 31h16" stroke={bot.bg} strokeWidth="3.5" strokeLinecap="round" />
        </g>
      )}
      {bot.shape === 'star' && (
        <g fill={bot.accent}>
          <polygon points="32,12 37.5,25 51,26 40.5,35 44,49 32,41.5 20,49 23.5,35 13,26 26.5,25" />
        </g>
      )}
    </svg>
  );
};
