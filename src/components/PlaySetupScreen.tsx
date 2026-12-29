import { useCallback, useMemo, useState } from 'react';
import { Chess } from 'chess.js';
import { Bot, Clock, Link2, Play, RotateCcw, Sparkles, Users } from 'lucide-react';
import type { BoardTheme, PieceTheme, TimeControl } from '../types/chess';
import { CHESS_BOTS, BotAvatar, type ChessBot } from './BotAvatars';
import { ChessBoard } from './ChessBoard';
import { gameIdFromUrl, gameRequest, saveGameSession } from '../services/onlineGames';

const UNLIMITED_TIME: TimeControl = {
  id: 'unlimited',
  label: 'Unlimited',
  initialSeconds: 0,
  incrementSeconds: 0,
};

const CORE_PRESETS: { label: string; category: string }[] = [
  { label: '1+0', category: 'Bullet' },
  { label: '3+0', category: 'Blitz' },
  { label: '3+2', category: 'Blitz' },
  { label: '5+0', category: 'Blitz' },
  { label: '10+0', category: 'Rapid' },
  { label: '15+10', category: 'Rapid' },
  { label: '30+0', category: 'Classical' },
];

const BOT_DESCRIPTIONS: Record<string, string> = {
  pip: 'Forgiving & instructional. Great for learning fundamentals and basic tactics.',
  aria: 'Solid positional play with tactical awareness. A balanced club-level test.',
  vega: 'Sharp tactical vision and strong positional judgment. A demanding master-level opponent.',
  nova: 'Full-strength Stockfish 19. No artificial limits — a true superhuman challenge.',
};

function formatBotElo(elo: number): string {
  return elo >= 3000 ? '3500+' : String(elo);
}

const START_FEN = new Chess().fen();

interface Props {
  groups: { category: string; items: TimeControl[] }[];
  defaultBot: ChessBot;
  defaultTime: TimeControl;
  defaultName: string;
  boardTheme?: BoardTheme;
  pieceTheme?: PieceTheme;
  onStartBot: (bot: ChessBot, color: 'w' | 'b' | 'random', time: TimeControl) => void;
  onStartLocal?: (time: TimeControl, autoFlip: boolean) => void;
  onOnline: (id: string) => void;
}

function ColorSwatch({ side, size = 'md' }: { side: 'w' | 'b' | 'random'; size?: 'sm' | 'md' }) {
  const dim = size === 'sm' ? 'w-3 h-3' : 'w-4 h-4';
  if (side === 'w') {
    return (
      <span
        aria-hidden="true"
        className={`${dim} rounded-full shrink-0 border`}
        style={{
          background: '#f8fafc',
          borderColor: 'var(--line)',
          boxShadow: 'inset 0 -1px 2px rgba(0,0,0,0.18)',
        }}
      />
    );
  }
  if (side === 'b') {
    return (
      <span
        aria-hidden="true"
        className={`${dim} rounded-full shrink-0 border`}
        style={{
          background: '#18181b',
          borderColor: 'rgba(255,255,255,0.28)',
          boxShadow: 'inset 0 1px 2px rgba(255,255,255,0.16)',
        }}
      />
    );
  }
  return (
    <span
      aria-hidden="true"
      className={`${dim} rounded-full shrink-0 border overflow-hidden`}
      style={{
        background: 'linear-gradient(135deg, #f8fafc 50%, #18181b 50%)',
        borderColor: 'var(--line)',
      }}
    />
  );
}

export function PlaySetupScreen({
  groups,
  defaultBot,
  defaultTime,
  defaultName,
  boardTheme = 'classic',
  pieceTheme = 'cburnett',
  onStartBot,
  onOnline,
}: Props) {
  const [choice, setChoice] = useState<'bot' | 'friend'>('bot');
  const [bot, setBot] = useState(defaultBot);
  const [time, setTime] = useState<TimeControl>(() =>
    defaultTime.id === 'unlimited'
      ? groups.flatMap((g) => g.items).find((t) => t.label === '10+0') || defaultTime
      : defaultTime,
  );
  const [color, setColor] = useState<'w' | 'b' | 'random'>('w');
  const [name, setName] = useState(defaultName === 'Guest Analyst' ? '' : defaultName);
  const [link, setLink] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [custom, setCustom] = useState(false);
  const [showAllTimes, setShowAllTimes] = useState(false);
  const [minutes, setMinutes] = useState(10);
  const [increment, setIncrement] = useState(0);

  // Interactive preview board state
  const [previewFen, setPreviewFen] = useState(START_FEN);
  const [previewLastMove, setPreviewLastMove] = useState<{ from: string; to: string } | null>(null);
  const [previewPlies, setPreviewPlies] = useState(0);

  const handlePreviewMove = useCallback(
    (from: string, to: string, promotion?: 'q' | 'r' | 'b' | 'n'): boolean => {
      try {
        const next = new Chess(previewFen);
        const moved = next.move({ from, to, promotion: promotion || 'q' });
        if (!moved) return false;
        setPreviewFen(next.fen());
        setPreviewLastMove({ from: moved.from, to: moved.to });
        setPreviewPlies((p) => p + 1);
        return true;
      } catch {
        return false;
      }
    },
    [previewFen],
  );

  const handleResetPreview = useCallback(() => {
    setPreviewFen(START_FEN);
    setPreviewLastMove(null);
    setPreviewPlies(0);
  }, []);

  const allItems = useMemo(() => groups.flatMap((g) => g.items), [groups]);

  const coreTimeControls = useMemo(() => {
    return CORE_PRESETS.map((preset) => {
      const found = allItems.find((item) => item.label === preset.label);
      return found ? { ...preset, control: found } : null;
    }).filter((entry): entry is { label: string; category: string; control: TimeControl } => entry !== null);
  }, [allItems]);

  const selectedTime = custom
    ? {
        id: 'custom',
        label: `${minutes}+${increment}`,
        initialSeconds: minutes * 60,
        incrementSeconds: increment,
      }
    : time;

  const selectedCategory = useMemo(() => {
    if (custom) return 'Custom';
    for (const g of groups) {
      if (g.items.some((i) => i.id === time.id)) return g.category;
    }
    return 'Standard';
  }, [custom, groups, time.id]);

  const create = async () => {
    setError('');
    if (!name.trim()) {
      setError('Enter your player name to create an invite link.');
      return;
    }
    setBusy(true);
    try {
      const result = await gameRequest({
        action: 'create',
        name: name.trim(),
        color,
        initialSeconds: selectedTime.initialSeconds,
        incrementSeconds: selectedTime.incrementSeconds,
      });
      if (!result.sessionToken) throw new Error('Could not join the new game.');
      saveGameSession(result.game.id, result.sessionToken);
      onOnline(result.game.id);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not create game.');
    } finally {
      setBusy(false);
    }
  };

  const join = () => {
    setError('');
    const id = gameIdFromUrl(link);
    if (!id) {
      setError('Paste a valid Forkwise game link.');
      return;
    }
    onOnline(id);
  };

  const playerDisplayName = name.trim() || 'You';
  const boardOrientation: 'w' | 'b' = color === 'b' ? 'b' : 'w';

  return (
    <div className="fw-play-setup max-w-[1160px] w-full mx-auto px-4 md:px-6 py-4 md:py-5 flex flex-col gap-4">
      {/* Compact Header + 50/50 Mode Switcher */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="min-w-0">
          <h1
            className="fw-setup-title text-2xl md:text-[28px] font-bold tracking-tight leading-tight"
            style={{ color: 'var(--text)' }}
          >
            Play Chess
          </h1>
        </div>

        {/* 50/50 Mode Switcher */}
        <div
          className="fw-setup-switch grid grid-cols-2 w-full sm:w-auto sm:min-w-[300px] p-1 rounded-xl border shrink-0 gap-1"
          role="group"
          aria-label="Game mode"
          style={{
            background: 'var(--surface-inset)',
            borderColor: 'var(--line)',
          }}
        >
          <button
            type="button"
            aria-pressed={choice === 'bot'}
            onClick={() => {
              setChoice('bot');
              setError('');
            }}
            className="w-full px-3 py-2 rounded-lg text-[13px] font-semibold flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer transition-all"
            style={
              choice === 'bot'
                ? {
                    background: 'var(--accent)',
                    color: 'var(--on-accent)',
                    boxShadow: '0 2px 10px color-mix(in srgb, var(--accent) 28%, transparent)',
                  }
                : {
                    background: 'transparent',
                    color: 'var(--muted)',
                  }
            }
          >
            <Bot size={15} />
            Play Bot
          </button>
          <button
            type="button"
            aria-pressed={choice === 'friend'}
            onClick={() => {
              setChoice('friend');
              setError('');
            }}
            className="w-full px-3 py-2 rounded-lg text-[13px] font-semibold flex items-center justify-center gap-2 whitespace-nowrap cursor-pointer transition-all"
            style={
              choice === 'friend'
                ? {
                    background: 'var(--accent)',
                    color: 'var(--on-accent)',
                    boxShadow: '0 2px 10px color-mix(in srgb, var(--accent) 28%, transparent)',
                  }
                : {
                    background: 'transparent',
                    color: 'var(--muted)',
                  }
            }
          >
            <Users size={15} />
            Play a Friend
          </button>
        </div>
      </div>

      {/* Main 2-Column Layout: Setup Card + Live Chessboard */}
      <div className="fw-setup-layout grid grid-cols-1 lg:grid-cols-[minmax(370px,460px)_minmax(360px,1fr)] gap-5 items-start">
        {/* Left Column: Setup Card (always first on mobile) */}
        <section
          className="fw-setup-panel order-1 rounded-2xl p-4 md:p-5 flex flex-col gap-4"
          style={{
            background: 'var(--surface)',
            border: '1px solid var(--line)',
          }}
        >
          {choice === 'bot' ? (
            <>
              <div className="fw-setup-panel-heading flex items-center justify-between gap-2">
                <h2 className="text-[15px] font-semibold tracking-tight" style={{ color: 'var(--text)' }}>
                  Choose Opponent
                </h2>
                <span className="text-xs font-medium tabular-nums" style={{ color: 'var(--muted)' }}>
                  <span style={{ color: 'var(--accent)' }} className="font-semibold">
                    {bot.name}
                  </span>{' '}
                  · {formatBotElo(bot.elo)} Elo
                </span>
              </div>

              <div className="fw-setup-bots grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                {CHESS_BOTS.map((b) => {
                  const active = bot.id === b.id;
                  return (
                    <button
                      key={b.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setBot(b)}
                      className="fw-setup-bot group relative p-3 rounded-xl flex flex-col items-center justify-between text-center gap-2 cursor-pointer transition-all"
                      style={{
                        background: active ? 'var(--accent-soft)' : 'var(--surface-inset)',
                        border: active ? '1.5px solid var(--accent)' : '1px solid var(--line)',
                        boxShadow: active
                          ? '0 0 0 1px color-mix(in srgb, var(--accent) 22%, transparent), 0 8px 24px -10px color-mix(in srgb, var(--accent) 36%, transparent)'
                          : 'none',
                      }}
                    >
                      {active && (
                        <span
                          aria-hidden="true"
                          className="absolute top-2.5 right-2.5 w-2.5 h-2.5 rounded-full pointer-events-none"
                          style={{ background: 'var(--accent)', boxShadow: '0 0 0 2px var(--surface)' }}
                        />
                      )}
                      <div
                        className="fw-bot-avatar-wrap rounded-full p-0.5 flex items-center justify-center shrink-0 transition-transform duration-200 group-hover:scale-105"
                        style={{
                          boxShadow: active
                            ? '0 0 0 2px color-mix(in srgb, var(--accent) 45%, transparent)'
                            : 'none',
                        }}
                      >
                        <BotAvatar bot={b} className="w-full h-full" />
                      </div>
                      <div className="flex flex-col items-center gap-0.5">
                        <div className="text-[13px] font-bold leading-tight" style={{ color: 'var(--text)' }}>
                          {b.name}
                        </div>
                        <div
                          className="text-xs font-mono font-semibold tabular-nums"
                          style={{ color: 'var(--accent)' }}
                        >
                          {formatBotElo(b.elo)}
                        </div>
                        <div className="text-[10px] leading-snug mt-0.5 hidden sm:block" style={{ color: 'var(--muted)' }}>
                          {b.tagline}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>

              <div
                className="flex items-start gap-2.5 rounded-xl px-3.5 py-2.5 text-xs leading-relaxed"
                style={{
                  background: 'var(--surface-inset)',
                  border: '1px solid var(--line)',
                  color: 'var(--muted)',
                }}
              >
                <Sparkles size={14} className="shrink-0 mt-0.5" style={{ color: 'var(--accent)' }} />
                <span>
                  <strong style={{ color: 'var(--text)' }}>{bot.name} ({formatBotElo(bot.elo)}):</strong>{' '}
                  {BOT_DESCRIPTIONS[bot.id] || bot.tagline}
                </span>
              </div>
            </>
          ) : (
            <div className="flex flex-col gap-3.5">
              <div>
                <h2 className="text-[15px] font-semibold tracking-tight" style={{ color: 'var(--text)' }}>
                  Start a Friend Game
                </h2>
                <p className="text-xs mt-1 leading-relaxed" style={{ color: 'var(--muted)' }}>
                  Enter your name, pick a time control, and share the link. Clocks start when your friend joins.
                </p>
              </div>

              <label className="flex flex-col gap-1.5">
                <span className="text-xs font-medium" style={{ color: 'var(--muted)' }}>
                  Your Player Name
                </span>
                <input
                  maxLength={32}
                  value={name}
                  onChange={(e) => {
                    setName(e.target.value);
                    if (error) setError('');
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && name.trim() && !busy) void create();
                  }}
                  placeholder="Enter your name"
                  className="w-full rounded-xl px-3.5 py-2.5 text-sm transition-colors focus:outline-none"
                  style={{
                    background: 'var(--surface-inset)',
                    border: '1px solid var(--line)',
                    color: 'var(--text)',
                  }}
                />
              </label>

              {/* Time Control ONLY in Play a Friend */}
              <fieldset className="flex flex-col gap-2 pt-2.5 m-0 p-0 border-0 min-w-0" style={{ borderTop: '1px solid var(--line)' }}>
                <div className="flex items-center justify-between gap-2 w-full">
                  <legend
                    className="text-xs font-semibold flex items-center gap-1.5 p-0"
                    style={{ color: 'var(--text)' }}
                  >
                    <Clock size={14} style={{ color: 'var(--accent)' }} />
                    Time Control
                  </legend>
                  <span
                    className="text-[11px] font-mono font-bold tabular-nums px-2 py-0.5 rounded-md"
                    style={{
                      background: 'var(--accent-soft)',
                      color: 'var(--accent)',
                    }}
                  >
                    {selectedTime.label} · {selectedCategory}
                  </span>
                </div>

                <div className="grid grid-cols-4 gap-1.5">
                  {coreTimeControls.map(({ control, category }) => {
                    const active = !custom && time.id === control.id;
                    return (
                      <button
                        key={control.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => {
                          setTime(control);
                          setCustom(false);
                        }}
                        className="px-2 py-1.5 rounded-lg font-mono text-xs font-semibold tabular-nums flex flex-col items-center justify-center leading-tight cursor-pointer transition-all"
                        style={
                          active
                            ? {
                                background: 'var(--accent)',
                                color: 'var(--on-accent)',
                                border: '1px solid var(--accent)',
                              }
                            : {
                                background: 'var(--surface-inset)',
                                color: 'var(--text)',
                                border: '1px solid var(--line)',
                              }
                        }
                      >
                        <span>{control.label}</span>
                        <span
                          className="text-[9px] uppercase tracking-wider font-sans font-semibold mt-0.5"
                          style={{
                            color: active ? 'var(--on-accent)' : 'var(--subtle)',
                            opacity: active ? 0.85 : 1,
                          }}
                        >
                          {category}
                        </span>
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    aria-pressed={custom}
                    onClick={() => setCustom((v) => !v)}
                    className="px-2 py-1.5 rounded-lg text-[11px] font-semibold flex flex-col items-center justify-center leading-tight cursor-pointer transition-all"
                    style={
                      custom
                        ? {
                            background: 'var(--accent-soft)',
                            color: 'var(--accent)',
                            border: '1px solid var(--accent)',
                          }
                        : {
                            background: 'var(--surface-inset)',
                            color: 'var(--muted)',
                            border: '1px solid var(--line)',
                          }
                    }
                  >
                    <span>Custom</span>
                    <span className="text-[9px] uppercase tracking-wider mt-0.5" style={{ opacity: 0.8 }}>
                      {custom ? 'Active' : 'Set min'}
                    </span>
                  </button>
                </div>

                {custom && (
                  <div
                    className="grid grid-cols-2 gap-2.5 p-2.5 rounded-xl"
                    style={{
                      background: 'var(--surface-inset)',
                      border: '1px solid var(--line)',
                    }}
                  >
                    <label className="flex flex-col gap-1 text-[11px] font-medium" style={{ color: 'var(--muted)' }}>
                      Minutes
                      <input
                        type="number"
                        min={1}
                        max={180}
                        value={minutes}
                        onChange={(e) =>
                          setMinutes(Math.min(180, Math.max(1, Number(e.target.value) || 1)))
                        }
                        className="rounded-lg px-2.5 py-1.5 text-xs font-mono tabular-nums"
                        style={{
                          background: 'var(--surface)',
                          border: '1px solid var(--line)',
                          color: 'var(--text)',
                        }}
                      />
                    </label>
                    <label className="flex flex-col gap-1 text-[11px] font-medium" style={{ color: 'var(--muted)' }}>
                      Increment (sec)
                      <input
                        type="number"
                        min={0}
                        max={60}
                        value={increment}
                        onChange={(e) =>
                          setIncrement(Math.min(60, Math.max(0, Number(e.target.value) || 0)))
                        }
                        className="rounded-lg px-2.5 py-1.5 text-xs font-mono tabular-nums"
                        style={{
                          background: 'var(--surface)',
                          border: '1px solid var(--line)',
                          color: 'var(--text)',
                        }}
                      />
                    </label>
                  </div>
                )}

                <button
                  type="button"
                  aria-expanded={showAllTimes}
                  onClick={() => setShowAllTimes((v) => !v)}
                  className="text-[11px] font-semibold cursor-pointer w-fit hover:underline"
                  style={{ color: 'var(--accent)' }}
                >
                  {showAllTimes ? 'Hide extra controls' : 'More time controls (1+1, 5+3, Unlimited…)'}
                </button>

                {showAllTimes && (
                  <div className="flex flex-col gap-1.5 pt-1">
                    {groups.map((group) => (
                      <div key={group.category} className="fw-time-choice-group flex items-center gap-2">
                        <span
                          className="fw-time-choice-label w-16 text-[10px] font-bold uppercase tracking-wider shrink-0"
                          style={{ color: 'var(--subtle)' }}
                        >
                          {group.category}
                        </span>
                        <div className="fw-time-choice-options flex flex-wrap gap-1">
                          {group.items.map((item) => {
                            const active = !custom && time.id === item.id;
                            return (
                              <button
                                key={item.id}
                                type="button"
                                aria-pressed={active}
                                onClick={() => {
                                  setTime(item);
                                  setCustom(false);
                                }}
                                className="px-2 py-1 rounded-md font-mono text-[11px] font-semibold tabular-nums cursor-pointer transition-colors"
                                style={
                                  active
                                    ? {
                                        background: 'var(--accent)',
                                        color: 'var(--on-accent)',
                                        border: '1px solid var(--accent)',
                                      }
                                    : {
                                        background: 'var(--surface-inset)',
                                        color: 'var(--muted)',
                                        border: '1px solid var(--line)',
                                      }
                                }
                              >
                                {item.label}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </fieldset>
            </div>
          )}

          {/* Color Picker */}
          <fieldset className="flex flex-col gap-2 pt-2.5 m-0 p-0 border-0 min-w-0" style={{ borderTop: '1px solid var(--line)' }}>
            <legend className="text-xs font-medium p-0 mb-2" style={{ color: 'var(--muted)' }}>
              Play As
            </legend>
            <div className="grid grid-cols-3 gap-2">
              {([
                ['w', 'White'],
                ['random', 'Random'],
                ['b', 'Black'],
              ] as const).map(([val, label]) => {
                const active = color === val;
                return (
                  <button
                    key={val}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setColor(val)}
                    className="py-2 px-2.5 rounded-xl text-[13px] font-semibold flex items-center justify-center gap-2 cursor-pointer transition-all"
                    style={
                      active
                        ? {
                            background: 'var(--accent-soft)',
                            border: '1.5px solid var(--accent)',
                            color: 'var(--text)',
                          }
                        : {
                            background: 'var(--surface-inset)',
                            border: '1px solid var(--line)',
                            color: 'var(--muted)',
                          }
                    }
                  >
                    <ColorSwatch side={val} />
                    <span>{label}</span>
                  </button>
                );
              })}
            </div>
          </fieldset>

          {/* Error + Primary Launch CTA */}
          <div className="flex flex-col gap-2">
            {error && (
              <p role="alert" className="text-xs font-medium text-red-400">
                {error}
              </p>
            )}

            <button
              type="button"
              disabled={busy}
              onClick={() =>
                choice === 'bot' ? onStartBot(bot, color, UNLIMITED_TIME) : void create()
              }
              className="fw-setup-launch w-full py-3 rounded-xl text-sm font-bold flex items-center justify-center gap-2 cursor-pointer transition-all disabled:opacity-50"
              style={{
                background: 'var(--accent)',
                color: 'var(--on-accent)',
                border: '1px solid var(--accent)',
                boxShadow: '0 6px 20px -8px color-mix(in srgb, var(--accent) 55%, transparent)',
              }}
            >
              {choice === 'bot' ? (
                <>
                  <Play size={16} fill="currentColor" />
                  <span>
                    Play {bot.name} ({formatBotElo(bot.elo)})
                  </span>
                </>
              ) : (
                <span>{busy ? 'Creating Invite Link…' : 'Create Game Link'}</span>
              )}
            </button>
          </div>

          {/* Join by Invite Link (Play a Friend only) */}
          {choice === 'friend' && (
            <div className="pt-3 flex flex-col gap-2" style={{ borderTop: '1px solid var(--line)' }}>
              <span className="text-xs font-medium" style={{ color: 'var(--muted)' }}>
                Have an invite link?
              </span>
              <div className="flex gap-2">
                <input
                  aria-label="Forkwise game invite link"
                  value={link}
                  onChange={(e) => {
                    setLink(e.target.value);
                    if (error) setError('');
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && link.trim()) join();
                  }}
                  placeholder="Paste Forkwise game link"
                  className="flex-1 min-w-0 rounded-xl px-3 py-2 text-xs transition-colors focus:outline-none"
                  style={{
                    background: 'var(--surface-inset)',
                    border: '1px solid var(--line)',
                    color: 'var(--text)',
                  }}
                />
                <button
                  type="button"
                  disabled={!link.trim()}
                  onClick={join}
                  className="px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors disabled:opacity-45 shrink-0"
                  style={{
                    background: 'var(--surface-raised)',
                    border: '1px solid var(--line)',
                    color: 'var(--text)',
                  }}
                >
                  <Link2 size={14} /> Join
                </button>
              </div>
            </div>
          )}
        </section>

        {/* Right Column: Live Interactive Chessboard Preview */}
        <section
          aria-label="Live board preview"
          className="order-2 w-full max-w-[520px] mx-auto lg:max-w-[540px] flex flex-col gap-2"
        >
          {/* Top Opponent Strip */}
          <div
            className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl"
            style={{
              background: 'var(--surface)',
              border: '1px solid var(--line)',
            }}
          >
            {choice === 'bot' ? (
              <div className="flex items-center gap-2.5 min-w-0">
                <BotAvatar bot={bot} className="w-7 h-7 shrink-0" />
                <span className="text-[13px] font-bold truncate" style={{ color: 'var(--text)' }}>
                  {bot.name}
                </span>
                <span
                  className="text-[11px] font-mono font-semibold tabular-nums px-1.5 py-0.5 rounded-md shrink-0"
                  style={{
                    background: 'var(--accent-soft)',
                    color: 'var(--accent)',
                  }}
                >
                  {formatBotElo(bot.elo)}
                </span>
              </div>
            ) : (
              <div className="flex items-center gap-2.5 min-w-0">
                <span
                  aria-hidden="true"
                  className="w-7 h-7 rounded-full flex items-center justify-center shrink-0"
                  style={{
                    background: 'var(--surface-inset)',
                    border: '1px solid var(--line)',
                    color: 'var(--muted)',
                  }}
                >
                  <Users size={14} />
                </span>
                <span className="text-[13px] font-semibold truncate" style={{ color: 'var(--text)' }}>
                  Friend (Waiting)
                </span>
                <span
                  className="w-2 h-2 rounded-full shrink-0 animate-pulse"
                  style={{ background: 'var(--accent)' }}
                  aria-hidden="true"
                />
              </div>
            )}

            <button
              type="button"
              onClick={handleResetPreview}
              disabled={previewPlies === 0}
              title="Reset preview board"
              aria-label="Reset preview board"
              className="fw-compact-btn min-h-[40px] min-w-[40px] sm:min-h-[36px] sm:min-w-[36px] px-2.5 rounded-lg flex items-center justify-center gap-1.5 text-[11px] font-semibold cursor-pointer transition-colors disabled:opacity-35 disabled:cursor-default shrink-0"
              style={{
                background: 'var(--surface-inset)',
                border: '1px solid var(--line)',
                color: 'var(--muted)',
              }}
            >
              <RotateCcw size={13} />
              {previewPlies > 0 && <span className="pr-0.5">Reset</span>}
            </button>
          </div>

          {/* Crisp Interactive Board */}
          <div
            className="w-full rounded-xl overflow-hidden"
            style={{
              border: '1px solid var(--line)',
              boxShadow: '0 14px 36px -18px rgba(0, 0, 0, 0.45)',
            }}
          >
            <ChessBoard
              fen={previewFen}
              orientation={boardOrientation}
              theme={boardTheme}
              pieceTheme={pieceTheme}
              interactive={true}
              allowedColor="both"
              scrollFriendly={true}
              lastMove={previewLastMove}
              onMove={handlePreviewMove}
            />
          </div>

          {/* Bottom Player Strip */}
          <div
            className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl"
            style={{
              background: 'var(--surface)',
              border: '1px solid var(--line)',
            }}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              <ColorSwatch side={color} size="sm" />
              <span className="text-[13px] font-semibold truncate" style={{ color: 'var(--text)' }}>
                {playerDisplayName}
              </span>
              <span className="text-[11px] shrink-0" style={{ color: 'var(--muted)' }}>
                {color === 'w' ? 'White' : color === 'b' ? 'Black' : 'Random'}
              </span>
            </div>

            <span
              className="text-[11px] font-mono font-semibold tabular-nums shrink-0"
              style={{ color: 'var(--muted)' }}
            >
              {choice === 'friend' ? selectedTime.label : previewPlies > 0 ? `${Math.ceil(previewPlies / 2)} move${Math.ceil(previewPlies / 2) === 1 ? '' : 's'}` : 'Untimed'}
            </span>
          </div>
        </section>
      </div>
    </div>
  );
}
