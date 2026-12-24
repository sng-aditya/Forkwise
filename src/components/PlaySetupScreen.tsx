import { useState } from 'react';
import { Link2, Play, Users } from 'lucide-react';
import type { TimeControl } from '../types/chess';
import { CHESS_BOTS, BotAvatar, type ChessBot } from './BotAvatars';
import { gameIdFromUrl, gameRequest, saveGameSession } from '../services/onlineGames';

const UNLIMITED_TIME: TimeControl = {
  id: 'unlimited',
  label: 'Unlimited',
  initialSeconds: 0,
  incrementSeconds: 0,
};

interface Props {
  groups: { category: string; items: TimeControl[] }[];
  defaultBot: ChessBot;
  defaultTime: TimeControl;
  defaultName: string;
  onStartBot: (bot: ChessBot, color: 'w' | 'b' | 'random', time: TimeControl) => void;
  onStartLocal: (time: TimeControl, autoFlip: boolean) => void;
  onOnline: (id: string) => void;
}

export function PlaySetupScreen({
  groups,
  defaultBot,
  defaultTime,
  defaultName,
  onStartBot,
  onStartLocal,
  onOnline,
}: Props) {
  const [choice, setChoice] = useState<'bot' | 'friend' | 'local'>('bot');
  const [autoFlip, setAutoFlip] = useState(true);
  const [bot, setBot] = useState(defaultBot);
  const [time, setTime] = useState(defaultTime);
  const [color, setColor] = useState<'w' | 'b' | 'random'>('w');
  const [name, setName] = useState(defaultName === 'Guest Analyst' ? '' : defaultName);
  const [link, setLink] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [custom, setCustom] = useState(false);
  const [minutes, setMinutes] = useState(10);
  const [increment, setIncrement] = useState(0);

  const selectedTime = custom
    ? {
        id: 'custom',
        label: `${minutes}+${increment}`,
        initialSeconds: minutes * 60,
        incrementSeconds: increment,
      }
    : time;

  const create = async () => {
    setError('');
    if (!name.trim()) {
      setError('Enter your player name.');
      return;
    }
    setBusy(true);
    try {
      const result = await gameRequest({
        action: 'create',
        name,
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
    const id = gameIdFromUrl(link);
    if (!id) {
      setError('Paste a valid Forkwise game link.');
      return;
    }
    onOnline(id);
  };

  return (
    <div className="fw-play-setup max-w-[1180px] w-full mx-auto px-4 md:px-6 py-7 flex flex-col gap-6">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1
            className="text-3xl font-bold text-[#f4f1df] tracking-tight"
            style={{ fontFamily: "Georgia, 'Times New Roman', serif" }}
          >
            Play Chess
          </h1>
          <p className="text-sm text-[#9bae9e] mt-1">
            {choice === 'bot'
              ? 'Challenge a bot at your skill level.'
              : choice === 'local' ? 'Play together on this device.' : 'Create a shareable link and play a friend online.'}
          </p>
        </div>

        {/* Mode Switcher */}
        <div className="inline-flex bg-[#112019] p-1 rounded-xl border border-[#30493c] gap-1">
          <button
            aria-pressed={choice === 'bot'}
            onClick={() => {
              setChoice('bot');
              setError('');
            }}
            className={`px-4 py-2 rounded-lg text-xs font-semibold flex items-center gap-2 cursor-pointer transition ${
              choice === 'bot'
                ? 'bg-[#a8d58d] text-[#172519] shadow'
                : 'text-[#c0d0c3] hover:text-white'
            }`}
          >
            <Play size={15} /> Play Bot
          </button>
          <button
            aria-pressed={choice === 'local'}
            onClick={() => { setChoice('local'); setError(''); }}
            className={`px-4 py-2 rounded-lg text-xs font-semibold ${choice === 'local' ? 'bg-[#a8d58d] text-[#172519]' : 'text-[#c0d0c3]'}`}
          >Local two-player</button>
          <button
            aria-pressed={choice === 'friend'}
            onClick={() => {
              setChoice('friend');
              setError('');
            }}
            className={`px-4 py-2 rounded-lg text-xs font-semibold flex items-center gap-2 cursor-pointer transition ${
              choice === 'friend'
                ? 'bg-[#a8d58d] text-[#172519] shadow'
                : 'text-[#c0d0c3] hover:text-white'
            }`}
          >
            <Users size={15} /> Play a Friend
          </button>
        </div>
      </div>

      {/* Wide 2-Column Desktop Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left Column: Bot Grid OR Friend Invite */}
        <div className="lg:col-span-7 bg-[#17251e] border border-[#2e4036] rounded-2xl p-5 flex flex-col gap-4">
          {choice === 'bot' ? (
            <>
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-[#f4f1df]">Choose a Bot</h2>
                <span className="text-xs text-[#9bae9e]">
                  Selected:{' '}
                  <strong className="text-[#a8d58d]">
                    {bot.name} ({bot.elo})
                  </strong>
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-5 gap-2.5">
                {CHESS_BOTS.map((b) => {
                  const active = bot.id === b.id;
                  return (
                    <button
                      key={b.id}
                      aria-pressed={active}
                      onClick={() => setBot(b)}
                      className={`p-3 rounded-xl border flex flex-col items-center text-center gap-1.5 cursor-pointer transition ${
                        active
                          ? 'bg-[#254031] border-[#a8d58d] shadow-md'
                          : 'bg-[#112019] border-[#2e4036] hover:border-[#54705a]'
                      }`}
                    >
                      <BotAvatar bot={b} className="w-11 h-11" />
                      <div className="text-xs font-bold text-[#f4f1df] leading-tight">{b.name}</div>
                      <div className="text-[11px] font-mono text-[#a8d58d]">{b.elo}</div>
                      <div className="text-[10px] text-[#9bae9e]">{b.tier}</div>
                    </button>
                  );
                })}
              </div>
            </>
          ) : choice === 'local' ? (
            <div className="flex flex-col gap-4">
              <h2 className="text-base font-semibold">Pass &amp; play</h2>
              <p className="text-sm text-[#b4c2b7]">Take turns on the same board.</p>
              <label className="flex items-center gap-3 min-h-11">
                <input type="checkbox" checked={autoFlip} onChange={e => setAutoFlip(e.target.checked)} />
                Flip the board after each move
              </label>
            </div>
          ) : (
            <div className="flex flex-col gap-4">
              <div>
                <h2 className="text-sm font-bold text-[#f4f1df]">Play a Friend via Link</h2>
                <p className="text-xs text-[#9bae9e] mt-1">
                  Enter your name, pick a time control, and share the generated invite link with
                  your friend. The clock starts when they join.
                </p>
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-xs text-[#9bae9e] font-medium">Your Player Name</label>
                <input
                  maxLength={32}
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Enter your name"
                  className="w-full bg-[#112019] border border-[#3a5141] rounded-xl px-3 py-2.5 text-sm text-[#f4f1df] focus:outline-none focus:border-[#a8d58d]"
                />
              </div>

              <div className="pt-3 border-t border-[#2e4036] flex flex-col gap-2">
                <span className="text-xs font-semibold text-[#9bae9e]">
                  Have an invite link?
                </span>
                <div className="flex gap-2">
                  <input
                    value={link}
                    onChange={(e) => setLink(e.target.value)}
                    placeholder="Paste Forkwise game link"
                    className="flex-1 bg-[#112019] border border-[#3a5141] rounded-xl px-3 py-2 text-xs text-[#f4f1df]"
                  />
                  <button
                    disabled={!link.trim()}
                    onClick={join}
                    className="px-4 py-2 rounded-xl bg-[#213529] hover:bg-[#304b37] border border-[#405746] text-xs font-semibold text-[#f4f1df] disabled:opacity-45 flex items-center gap-1.5 cursor-pointer"
                  >
                    <Link2 size={14} /> Join
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Right Column: Launch Panel (Time Control ONLY for Friend links) */}
        <div className="lg:col-span-5 bg-[#17251e] border border-[#2e4036] rounded-2xl p-5 flex flex-col gap-4">
          {choice !== 'bot' && (
            <>
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-[#f4f1df]">Time Control</h2>
                <span className="text-xs font-mono text-[#a8d58d] font-bold">
                  {selectedTime.label}
                </span>
              </div>

              <div className="flex flex-col gap-2">
                {groups.map((group) => (
                  <div key={group.category} className="flex items-center gap-2 flex-wrap">
                    <span className="w-16 text-[10px] font-bold uppercase tracking-wider text-[#7c9181]">
                      {group.category}
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {group.items.map((item) => {
                        const active = !custom && time.id === item.id;
                        return (
                          <button
                            key={item.id}
                            onClick={() => {
                              setTime(item);
                              setCustom(false);
                            }}
                            className={`px-2.5 py-1 rounded-lg font-mono text-xs font-semibold border cursor-pointer transition ${
                              active
                                ? 'bg-[#a8d58d] text-[#172519] border-[#b8df9e]'
                                : 'bg-[#112019] text-[#c0d0c3] border-[#2e4036] hover:border-[#54705a]'
                            }`}
                          >
                            {item.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>

              <button
                onClick={() => setCustom((v) => !v)}
                className="text-xs font-semibold text-[#9bc9a8] hover:text-white cursor-pointer w-fit"
              >
                {custom ? 'Hide Custom Time' : '+ Custom Time'}
              </button>

              {custom && (
                <div className="grid grid-cols-2 gap-2.5 text-xs">
                  <label className="flex flex-col gap-1 text-[#9bae9e]">
                    Minutes
                    <input
                      type="number"
                      min={1}
                      max={180}
                      value={minutes}
                      onChange={(e) =>
                        setMinutes(Math.min(180, Math.max(1, Number(e.target.value) || 1)))
                      }
                      className="bg-[#112019] border border-[#3a5141] rounded-lg px-2.5 py-1.5 text-white font-mono"
                    />
                  </label>
                  <label className="flex flex-col gap-1 text-[#9bae9e]">
                    Increment (s)
                    <input
                      type="number"
                      min={0}
                      max={60}
                      value={increment}
                      onChange={(e) =>
                        setIncrement(Math.min(60, Math.max(0, Number(e.target.value) || 0)))
                      }
                      className="bg-[#112019] border border-[#3a5141] rounded-lg px-2.5 py-1.5 text-white font-mono"
                    />
                  </label>
                </div>
              )}
            </>
          )}

          {choice === 'bot' && (
            <div className="flex items-center gap-3.5 bg-[#112019] border border-[#2e4036] rounded-xl p-3.5">
              <BotAvatar bot={bot} className="w-12 h-12" />
              <div>
                <div className="text-sm font-bold text-[#f4f1df]">
                  {bot.name}{' '}
                  <span className="text-xs font-mono text-[#a8d58d]">{bot.elo} Elo</span>
                </div>
                <div className="text-xs text-[#9bae9e]">{bot.tagline}</div>
              </div>
            </div>
          )}

          {choice !== 'local' && <div className={`flex flex-col gap-1.5 ${choice === 'friend' ? 'pt-2 border-t border-[#2e4036]' : ''}`}>
            <span className="text-xs font-semibold text-[#9bae9e]">Play As</span>
            <div className="grid grid-cols-3 gap-1.5">
              {([
                ['w', 'White'],
                ['random', 'Random'],
                ['b', 'Black'],
              ] as const).map(([val, label]) => (
                <button
                  key={val}
                  aria-pressed={color === val}
                  onClick={() => setColor(val)}
                  className={`py-2 rounded-lg text-xs font-semibold border cursor-pointer transition ${
                    color === val
                      ? 'bg-[#254031] border-[#a8d58d] text-[#f4f1df]'
                      : 'bg-[#112019] border-[#2e4036] text-[#9bae9e] hover:text-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>}

          {error && (
            <p role="alert" className="text-xs text-red-400">
              {error}
            </p>
          )}

          <button
            disabled={busy}
            onClick={() =>
              choice === 'bot'
                ? onStartBot(bot, color, UNLIMITED_TIME)
                : choice === 'local' ? onStartLocal(selectedTime, autoFlip)
                : void create()
            }
            className="w-full py-3 mt-1 rounded-xl bg-[#a8d58d] hover:bg-[#bee7a3] text-[#172519] text-sm font-bold cursor-pointer transition shadow-md disabled:opacity-50"
          >
            {choice === 'bot'
              ? `Play vs ${bot.name} (${bot.elo})`
              : choice === 'local' ? 'Start local game'
              : busy
                ? 'Creating Link…'
                : 'Create Game Link'}
          </button>
        </div>
      </div>
    </div>
  );
}
