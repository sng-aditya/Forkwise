import { useEffect, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import {
  ArrowLeft,
  Check,
  Clock,
  Copy,
  Crown,
  Handshake,
  Lightbulb,
  Link2,
  Plus,
  RotateCcw,
  RotateCw,
  Search,
  Share2,
  Undo2,
  Users,
  X,
} from 'lucide-react';
import { ChessBoard } from './ChessBoard';
import type { BoardTheme, PieceTheme } from '../types/chess';
import { ALL_TIME_CONTROLS } from '../utils/gameSetup';
import { playerInitials } from '../utils/playerName';
import { soundEngine } from '../utils/sound';
import {
  gameIdFromUrl,
  gameInviteUrl,
  gameRequest,
  readGameSession,
  saveGameSession,
  type OnlineGame,
} from '../services/onlineGames';
import {
  isRealtimeConfigured,
  subscribeToGameChannel,
  type GameApprovalRequestPayload,
  type GameChannelHandle,
  type GameRequestType,
} from '../services/realtime';

interface Props {
  id: string | null;
  defaultName: string;
  boardTheme: BoardTheme;
  pieceTheme: PieceTheme;
  onNewGame: () => void;
  onOpenGame?: (id: string) => void;
  onReview: (pgn: string) => void;
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const CORE_ONLINE_TIMES = ['1+0', '3+0', '3+2', '5+0', '10+0', '15+10', '30+0'];
const REQUEST_TIMEOUT_MS = 20_000;

function parseGameInput(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (UUID_RE.test(trimmed)) return trimmed.toLowerCase();
  return gameIdFromUrl(trimmed);
}

function ColorSwatch({ side }: { side: 'w' | 'b' | 'random' }) {
  if (side === 'w') {
    return (
      <span
        aria-hidden="true"
        className="w-3.5 h-3.5 rounded-full shrink-0 border"
        style={{ background: '#f8fafc', borderColor: 'var(--line)' }}
      />
    );
  }
  if (side === 'b') {
    return (
      <span
        aria-hidden="true"
        className="w-3.5 h-3.5 rounded-full shrink-0 border"
        style={{ background: '#18181b', borderColor: 'rgba(255,255,255,0.28)' }}
      />
    );
  }
  return (
    <span
      aria-hidden="true"
      className="w-3.5 h-3.5 rounded-full shrink-0 border"
      style={{
        background: 'linear-gradient(135deg, #f8fafc 50%, #18181b 50%)',
        borderColor: 'var(--line)',
      }}
    />
  );
}

function OnlineLobby({
  defaultName,
  onNewGame,
  onOpenGame,
}: {
  defaultName: string;
  onNewGame: () => void;
  onOpenGame?: (id: string) => void;
}) {
  const [name, setName] = useState(defaultName === 'Guest Analyst' ? '' : defaultName);
  const [color, setColor] = useState<'w' | 'b' | 'random'>('w');
  const [timeId, setTimeId] = useState('r100');
  const [joinLink, setJoinLink] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const selectedTime =
    ALL_TIME_CONTROLS.find((t) => t.id === timeId) ||
    ALL_TIME_CONTROLS[7] ||
    ALL_TIME_CONTROLS[0];

  const quickTimes = CORE_ONLINE_TIMES.map((label) =>
    ALL_TIME_CONTROLS.find((t) => t.label === label),
  ).filter((tc): tc is (typeof ALL_TIME_CONTROLS)[number] => Boolean(tc));

  const createGame = async () => {
    setError('');
    if (!name.trim()) {
      setError('Enter your player name.');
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
      if (onOpenGame) {
        onOpenGame(result.game.id);
      } else {
        window.location.href = gameInviteUrl(result.game.id);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not create game.');
    } finally {
      setBusy(false);
    }
  };

  const joinGame = () => {
    setError('');
    const parsedId = parseGameInput(joinLink);
    if (!parsedId) {
      setError('Paste a valid Forkwise game link or game ID.');
      return;
    }
    if (onOpenGame) {
      onOpenGame(parsedId);
    } else {
      window.location.href = gameInviteUrl(parsedId);
    }
  };

  return (
    <div className="fw-online-page max-w-[960px] w-full mx-auto px-4 md:px-6 py-5 flex flex-col gap-4">
      {/* Header */}
      <div className="fw-online-heading flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1
            className="text-2xl font-bold tracking-tight flex items-center gap-2.5"
            style={{ color: 'var(--text)' }}
          >
            <span
              className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
              style={{
                background: 'var(--accent-soft)',
                color: 'var(--accent)',
                border: '1px solid var(--line)',
              }}
            >
              <Users size={18} />
            </span>
            Play a Friend Online
          </h1>
          <p className="text-sm mt-1" style={{ color: 'var(--muted)' }}>
            Create a private invite link or join a live game using a shared link or ID.
          </p>
        </div>
        <button
          type="button"
          onClick={onNewGame}
          className="px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors"
          style={{
            background: 'var(--surface)',
            border: '1px solid var(--line)',
            color: 'var(--text)',
          }}
        >
          <ArrowLeft size={14} />
          Play setup
        </button>
      </div>

      {error && (
        <p role="alert" className="fw-setup-error text-xs font-medium text-red-400">
          {error}
        </p>
      )}

      <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-stretch">
        {/* Create Game Card */}
        <section
          className="md:col-span-7 rounded-2xl p-5 flex flex-col justify-between gap-4"
          style={{
            background: 'var(--surface)',
            border: '1px solid var(--line)',
          }}
        >
          <div className="flex flex-col gap-3.5">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-[15px] font-semibold" style={{ color: 'var(--text)' }}>
                  Create a new game
                </h2>
                <p className="text-xs mt-0.5" style={{ color: 'var(--muted)' }}>
                  The clock starts as soon as your friend joins.
                </p>
              </div>
              <span
                className="text-xs font-mono font-bold tabular-nums px-2 py-0.5 rounded-md"
                style={{ background: 'var(--accent-soft)', color: 'var(--accent)' }}
              >
                {selectedTime.label}
              </span>
            </div>

            <label className="flex flex-col gap-1.5 text-xs font-medium" style={{ color: 'var(--muted)' }}>
              Your name
              <input
                maxLength={32}
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  if (error) setError('');
                }}
                placeholder="Enter your name"
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && name.trim() && !busy) void createGame();
                }}
                className="rounded-xl px-3.5 py-2.5 text-sm focus:outline-none"
                style={{
                  background: 'var(--surface-inset)',
                  border: '1px solid var(--line)',
                  color: 'var(--text)',
                }}
              />
            </label>

            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-medium flex items-center gap-1.5" style={{ color: 'var(--muted)' }}>
                <Clock size={13} style={{ color: 'var(--accent)' }} />
                Time control
              </span>
              <div className="grid grid-cols-4 sm:grid-cols-7 gap-1.5">
                {quickTimes.map((tc) => {
                  const active = timeId === tc.id;
                  return (
                    <button
                      key={tc.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => setTimeId(tc.id)}
                      className="py-2 rounded-lg font-mono text-xs font-semibold tabular-nums cursor-pointer transition-all"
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
                      {tc.label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-medium" style={{ color: 'var(--muted)' }}>
                Play as
              </span>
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
                      className="py-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer transition-all"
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
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          <button
            type="button"
            disabled={busy}
            onClick={() => void createGame()}
            className="w-full py-3 rounded-xl font-bold text-sm cursor-pointer transition-all disabled:opacity-50"
            style={{
              background: 'var(--accent)',
              color: 'var(--on-accent)',
              border: '1px solid var(--accent)',
            }}
          >
            {busy ? 'Creating invite link…' : 'Create game link'}
          </button>
        </section>

        {/* Join Game Card */}
        <section
          className="md:col-span-5 rounded-2xl p-5 flex flex-col justify-between gap-4"
          style={{
            background: 'var(--surface)',
            border: '1px solid var(--line)',
          }}
        >
          <div className="flex flex-col gap-3">
            <div>
              <h2 className="text-[15px] font-semibold" style={{ color: 'var(--text)' }}>
                Join an existing game
              </h2>
              <p className="text-xs mt-0.5 leading-relaxed" style={{ color: 'var(--muted)' }}>
                Paste the Forkwise invite URL or the game UUID sent by your friend.
              </p>
            </div>

            <div className="flex flex-col gap-2">
              <input
                aria-label="Game invite link or ID"
                placeholder="Paste invite link or game ID"
                value={joinLink}
                onChange={(e) => {
                  setJoinLink(e.target.value);
                  if (error) setError('');
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && joinLink.trim()) joinGame();
                }}
                className="w-full rounded-xl px-3.5 py-2.5 text-sm focus:outline-none"
                style={{
                  background: 'var(--surface-inset)',
                  border: '1px solid var(--line)',
                  color: 'var(--text)',
                }}
              />
              <button
                type="button"
                disabled={!joinLink.trim()}
                onClick={joinGame}
                className="w-full py-2.5 rounded-xl text-sm font-semibold flex items-center justify-center gap-2 cursor-pointer transition-colors disabled:opacity-45"
                style={{
                  background: 'var(--surface-raised)',
                  border: '1px solid var(--line)',
                  color: 'var(--text)',
                }}
              >
                <Link2 size={15} /> Join game
              </button>
            </div>
          </div>

          <div
            className="rounded-xl p-3 text-xs leading-relaxed flex items-start gap-2.5"
            style={{
              background: 'var(--surface-inset)',
              border: '1px solid var(--line)',
              color: 'var(--muted)',
            }}
          >
            <Share2 size={14} className="shrink-0 mt-0.5" style={{ color: 'var(--accent)' }} />
            <span>
              Games sync instantly via real-time channels with automatic clock synchronization and rematch support.
            </span>
          </div>
        </section>
      </div>
    </div>
  );
}

function clockLabel(ms: number) {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

function ResultDialog({
  game,
  busy,
  onDismiss,
  onRematch,
  onNewGame,
  onReview,
}: {
  game: OnlineGame;
  busy: boolean;
  onDismiss: () => void;
  onRematch: () => void;
  onNewGame: () => void;
  onReview: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current;
    el?.showModal();
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onDismiss();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => {
      window.removeEventListener('keydown', handleKey);
      el?.close();
    };
  }, [onDismiss]);

  const requested = !!game.seat && game.rematchRequests.includes(game.seat);
  const opponentSeat = game.seat === 'w' ? 'b' : game.seat === 'b' ? 'w' : null;
  const opponentRequested = !!opponentSeat && game.rematchRequests.includes(opponentSeat);
  const isDraw = game.result === '1/2-1/2';
  const score = isDraw ? '½ – ½' : game.result === '1-0' ? '1 – 0' : '0 – 1';
  const badgeColor = isDraw ? 'var(--cls-draw-fg)' : 'var(--accent)';
  const Icon = isDraw ? Handshake : Crown;

  return (
    <dialog
      ref={ref}
      role="dialog"
      aria-modal="true"
      className="fw-result-dialog"
      aria-labelledby="online-result-title"
      onClick={(e) => {
        if (e.target === ref.current) onDismiss();
      }}
      onCancel={(e) => {
        e.preventDefault();
        onDismiss();
      }}
      style={{
        margin: 'auto',
        width: 'min(410px, calc(100vw - 28px))',
        padding: 0,
        borderRadius: 'var(--radius-panel)',
        overflow: 'hidden',
        border: '1px solid var(--line)',
        background: 'var(--surface)',
        color: 'var(--text)',
        boxShadow: 'var(--shadow-popover)',
      }}
    >
      <div style={{ height: '3px', width: '100%', background: badgeColor }} />
      <div className="relative px-6 pt-7 pb-6 flex flex-col items-center text-center gap-3">
        <button
          type="button"
          aria-label="Close dialog"
          onClick={onDismiss}
          className="absolute top-3 right-3 w-9 h-9 rounded-lg flex items-center justify-center cursor-pointer"
          style={{ background: 'transparent', border: 'none', color: 'var(--muted)' }}
        >
          <X size={18} />
        </button>

        <div
          className="w-14 h-14 rounded-2xl flex items-center justify-center"
          style={{
            background: 'var(--surface-inset)',
            border: `1px solid ${badgeColor}`,
            color: badgeColor,
          }}
        >
          <Icon size={26} />
        </div>

        <div className="flex flex-col items-center gap-1">
          <span
            className="px-3 py-0.5 rounded-full text-xs font-mono font-bold tabular-nums"
            style={{
              background: 'var(--surface-inset)',
              border: '1px solid var(--line)',
              color: badgeColor,
            }}
          >
            {score}
          </span>
          <h2 id="online-result-title" className="text-2xl font-bold mt-1 m-0" style={{ color: 'var(--text)' }}>
            Game finished
          </h2>
          <p className="text-sm m-0" style={{ color: 'var(--muted)' }}>
            {game.reason}
          </p>
        </div>

        {opponentRequested && !requested && (
          <p className="text-xs font-semibold m-0" style={{ color: 'var(--accent)' }}>
            Your opponent wants a rematch!
          </p>
        )}

        <div className="w-full grid grid-cols-2 gap-2.5 mt-1">
          {game.moves.length > 0 && (
            <button
              type="button"
              className="fw-result-primary h-11 rounded-xl text-[13px] font-bold flex items-center justify-center gap-2 cursor-pointer"
              onClick={onReview}
              style={{
                background: 'var(--accent)',
                border: '1px solid var(--accent)',
                color: 'var(--on-accent)',
              }}
            >
              <Search size={15} />
              <span>Analyse</span>
            </button>
          )}
          {game.seat && (
            <button
              type="button"
              disabled={busy || requested}
              onClick={onRematch}
              className={`${game.moves.length > 0 ? 'fw-result-secondary' : 'fw-result-primary'} h-11 rounded-xl text-[13px] font-bold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-55`}
              style={
                game.moves.length > 0
                  ? {
                      background: 'var(--surface-inset)',
                      border: '1px solid var(--line)',
                      color: 'var(--text)',
                    }
                  : {
                      background: 'var(--accent)',
                      border: '1px solid var(--accent)',
                      color: 'var(--on-accent)',
                    }
              }
            >
              <RotateCcw size={15} />
              <span>{requested ? 'Waiting…' : opponentRequested ? 'Accept rematch' : 'Rematch'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={onNewGame}
            className="fw-result-secondary h-11 rounded-xl text-[13px] font-semibold flex items-center justify-center gap-2 cursor-pointer"
            style={{
              background: 'var(--surface-inset)',
              border: '1px solid var(--line)',
              color: 'var(--text)',
            }}
          >
            <Plus size={15} />
            <span>New invite</span>
          </button>
          <button
            type="button"
            onClick={onDismiss}
            className="fw-result-secondary h-11 rounded-xl text-[13px] font-semibold flex items-center justify-center gap-2 cursor-pointer"
            style={{
              background: 'var(--surface-inset)',
              border: '1px solid var(--line)',
              color: 'var(--muted)',
            }}
          >
            <span>Close</span>
          </button>
        </div>
      </div>
    </dialog>
  );
}

export function OnlineGameScreen({
  id,
  defaultName,
  boardTheme,
  pieceTheme,
  onNewGame,
  onOpenGame,
  onReview,
}: Props) {
  if (!id) {
    return (
      <OnlineLobby
        defaultName={defaultName}
        onNewGame={onNewGame}
        onOpenGame={onOpenGame}
      />
    );
  }
  return (
    <ActiveOnlineGame
      id={id}
      defaultName={defaultName}
      boardTheme={boardTheme}
      pieceTheme={pieceTheme}
      onNewGame={onNewGame}
      onReview={onReview}
    />
  );
}

function ActiveOnlineGame({
  id,
  defaultName,
  boardTheme,
  pieceTheme,
  onNewGame,
  onReview,
}: Omit<Props, 'id' | 'onOpenGame'> & { id: string }) {
  const [snapshot, setSnapshot] = useState<{ game: OnlineGame; receivedAt: number } | null>(null);
  const [name, setName] = useState(defaultName === 'Guest Analyst' ? '' : defaultName);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [flipped, setFlipped] = useState(false);
  const [now, setNow] = useState(Date.now);
  const [dismissed, setDismissed] = useState<number | null>(null);
  const [showEndModal, setShowEndModal] = useState(false);
  const [confirmResign, setConfirmResign] = useState(false);
  const [controlsOpen, setControlsOpen] = useState(false);
  const [queued, setQueued] = useState<{
    from: string;
    to: string;
    promotion?: 'q' | 'r' | 'b' | 'n';
  } | null>(null);
  const [incomingRequest, setIncomingRequest] = useState<GameApprovalRequestPayload | null>(null);
  const [outgoingRequest, setOutgoingRequest] = useState<GameApprovalRequestPayload | null>(null);
  const [requestNotice, setRequestNotice] = useState<{ text: string; tone: 'success' | 'neutral' } | null>(null);
  const generation = useRef(0);
  const busyRef = useRef(false);
  const prevGameRef = useRef<{ number: number; movesLen: number; status: string } | null>(null);
  const lastLowTimeSecRef = useRef<{ w: number | null; b: number | null }>({ w: null, b: null });
  const channelRef = useRef<GameChannelHandle | null>(null);
  const seatRef = useRef<'w' | 'b' | null>(null);
  const incomingRequestRef = useRef<GameApprovalRequestPayload | null>(null);
  const outgoingRequestRef = useRef<GameApprovalRequestPayload | null>(null);
  const session = useRef(readGameSession(id));
  const game = snapshot?.game;

  useEffect(() => {
    seatRef.current = game?.seat ?? null;
  }, [game?.seat]);

  useEffect(() => {
    incomingRequestRef.current = incomingRequest;
  }, [incomingRequest]);

  useEffect(() => {
    outgoingRequestRef.current = outgoingRequest;
  }, [outgoingRequest]);

  useEffect(() => {
    session.current = readGameSession(id);
    prevGameRef.current = null;
    setIncomingRequest(null);
    setOutgoingRequest(null);
    setQueued(null);
  }, [id]);

  const showNotice = (text: string, tone: 'success' | 'neutral' = 'neutral') => {
    setRequestNotice({ text, tone });
  };

  useEffect(() => {
    if (!requestNotice) return;
    const timer = window.setTimeout(() => setRequestNotice(null), 3200);
    return () => window.clearTimeout(timer);
  }, [requestNotice]);

  // Subtle low-time audio cue when either player's clock ticks below 10s
  useEffect(() => {
    if (!game || !snapshot || game.status !== 'active' || game.initialSeconds <= 0) {
      lastLowTimeSecRef.current = { w: null, b: null };
      return;
    }
    const activeColor = game.turn;
    const remainingMs = game.clocks[activeColor] - Math.max(0, now - snapshot.receivedAt);
    const otherColor = activeColor === 'w' ? 'b' : 'w';
    lastLowTimeSecRef.current[otherColor] = null;

    if (remainingMs > 0 && remainingMs < 10_000) {
      const sec = Math.ceil(remainingMs / 1000);
      if (lastLowTimeSecRef.current[activeColor] !== sec) {
        lastLowTimeSecRef.current[activeColor] = sec;
        const player = soundEngine as { playLowTimeTick?: () => void };
        if (typeof player.playLowTimeTick === 'function') {
          player.playLowTimeTick();
        }
      }
    } else if (remainingMs >= 10_000) {
      lastLowTimeSecRef.current[activeColor] = null;
    }
  }, [game, snapshot, now]);

  // Play crisp sounds whenever a move is made or the game finishes in Play a Friend
  useEffect(() => {
    if (!game) return;
    const prev = prevGameRef.current;
    prevGameRef.current = { number: game.number, movesLen: game.moves.length, status: game.status };
    if (!prev || prev.number !== game.number) return;

    if (game.status === 'finished' && prev.status !== 'finished') {
      const won = !!game.seat && game.result === (game.seat === 'w' ? '1-0' : '0-1');
      soundEngine.playGameEnd(won);
      return;
    }

    if (game.moves.length > prev.movesLen) {
      try {
        const chess = new Chess();
        let last: ReturnType<Chess['move']> | null = null;
        for (const san of game.moves) last = chess.move(san);
        if (!last) return;
        if (chess.isCheck()) soundEngine.playCheck();
        else if (last.promotion) soundEngine.playPromote();
        else if (last.flags.includes('k') || last.flags.includes('q')) soundEngine.playCastle();
        else if (last.captured) soundEngine.playCapture();
        else soundEngine.playMove();
      } catch {
        soundEngine.playMove();
      }
    }
  }, [game]);

  // Delay the finish modal slightly after checkmate/stalemate/draw so players can see the final move
  useEffect(() => {
    if (!game || game.status !== 'finished') {
      setShowEndModal(false);
      return;
    }
    const instant = ['Resignation', 'Time expired', 'Draw by agreement'].includes(game.reason || '');
    const delay = instant ? 200 : 1400;
    const timer = window.setTimeout(() => setShowEndModal(true), delay);
    return () => window.clearTimeout(timer);
  }, [game?.status, game?.number, game?.reason]);

  useEffect(() => {
    let alive = true;
    let pending = false;
    const poll = async () => {
      if (pending || busyRef.current) return;
      pending = true;
      const current = generation.current;
      try {
        const result = await gameRequest({ action: 'state', id, sessionToken: session.current });
        if (alive && current === generation.current) {
          setSnapshot({ game: result.game, receivedAt: Date.now() });
          setError('');
        }
      } catch (e) {
        if (alive && current === generation.current)
          setError(e instanceof Error ? e.message : 'Could not refresh game.');
      } finally {
        pending = false;
      }
    };
    void poll();
    const channel = subscribeToGameChannel(id, () => {
      void poll();
    }, {
      onRequestTakeback: (payload) => {
        if (payload.by === seatRef.current) return;
        setIncomingRequest({ ...payload, expiresAt: Date.now() + REQUEST_TIMEOUT_MS });
      },
      onRequestHint: (payload) => {
        if (payload.by === seatRef.current) return;
        setIncomingRequest({ ...payload, expiresAt: Date.now() + REQUEST_TIMEOUT_MS });
      },
      onRespondRequest: (payload) => {
        const pendingOut = outgoingRequestRef.current;
        if (pendingOut && pendingOut.requestId === payload.requestId) {
          setOutgoingRequest(null);
          const label = payload.type === 'takeback' ? 'Takeback' : 'Hint';
          showNotice(
            payload.accepted ? `${label} request approved!` : `${label} request declined.`,
            payload.accepted ? 'success' : 'neutral'
          );
          if (payload.accepted) {
            void poll();
          }
        } else if (
          incomingRequestRef.current &&
          incomingRequestRef.current.requestId === payload.requestId
        ) {
          setIncomingRequest(null);
        }
      },
    });
    channelRef.current = channel;
    const pollInterval = isRealtimeConfigured ? 5000 : 900;
    const timer = window.setInterval(poll, pollInterval);
    return () => {
      alive = false;
      window.clearInterval(timer);
      channel.unsubscribe();
      channelRef.current = null;
    };
  }, [id]);

  const shouldTickClock = Boolean(
    (game?.status === 'active' && game.initialSeconds > 0) ||
    incomingRequest ||
    outgoingRequest
  );

  useEffect(() => {
    if (!shouldTickClock) return;
    const timer = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, [shouldTickClock]);

  useEffect(() => {
    if (!controlsOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setControlsOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [controlsOpen]);

  // Auto-decline incoming approval request when 20s expires
  useEffect(() => {
    if (!incomingRequest) return;
    if (now < incomingRequest.expiresAt) return;
    const seat = seatRef.current;
    if (seat) {
      channelRef.current?.respondToRequest({
        requestId: incomingRequest.requestId,
        type: incomingRequest.type,
        by: seat,
        accepted: false,
      });
    }
    const label = incomingRequest.type === 'takeback' ? 'Takeback' : 'Hint';
    setIncomingRequest(null);
    showNotice(`${label} request auto-declined (expired).`, 'neutral');
  }, [incomingRequest, now]);

  // Clear outgoing waiting state when 20s expires
  useEffect(() => {
    if (!outgoingRequest) return;
    if (now < outgoingRequest.expiresAt) return;
    const label = outgoingRequest.type === 'takeback' ? 'Takeback' : 'Hint';
    setOutgoingRequest(null);
    showNotice(`${label} request timed out.`, 'neutral');
  }, [outgoingRequest, now]);

  const sendApprovalRequest = (type: GameRequestType) => {
    if (!game || !game.seat || game.status !== 'active' || outgoingRequest) return;
    const channel = channelRef.current;
    if (!channel) return;
    const payload =
      type === 'takeback'
        ? channel.sendRequestTakeback(game.seat)
        : channel.sendRequestHint(game.seat);
    setOutgoingRequest({ ...payload, expiresAt: Date.now() + REQUEST_TIMEOUT_MS });
    showNotice(`Sent ${type} request — waiting 20s…`, 'neutral');
  };

  const respondIncomingRequest = (accepted: boolean) => {
    if (!incomingRequest || !game?.seat) return;
    channelRef.current?.respondToRequest({
      requestId: incomingRequest.requestId,
      type: incomingRequest.type,
      by: game.seat,
      accepted,
    });
    const label = incomingRequest.type === 'takeback' ? 'Takeback' : 'Hint';
    setIncomingRequest(null);
    showNotice(accepted ? `${label} approved.` : `${label} declined.`, accepted ? 'success' : 'neutral');
  };

  const act = async (action: string, extra: Record<string, unknown> = {}) => {
    if (busyRef.current) return;
    busyRef.current = true;
    generation.current++;
    setBusy(true);
    setError('');
    try {
      const result = await gameRequest({ action, id, sessionToken: session.current, ...extra });
      if (result.sessionToken) {
        session.current = result.sessionToken;
        saveGameSession(id, result.sessionToken);
      }
      setSnapshot({ game: result.game, receivedAt: Date.now() });
      setConfirmResign(false);
      channelRef.current?.broadcastUpdate(result.game);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not update game.');
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const sendMove = (from: string, to: string, promotion?: 'q' | 'r' | 'b' | 'n') => {
    if (busyRef.current) return false;
    void act('move', { uci: from + to + (promotion || '') });
    return true;
  };

  useEffect(() => {
    if (!queued || !game) return;
    if (game.status !== 'active') {
      setQueued(null);
      return;
    }
    if (game.turn !== game.seat || busyRef.current) return;
    setQueued(null);
    try {
      new Chess(game.fen).move(queued);
      void act('move', { uci: queued.from + queued.to + (queued.promotion || '') });
    } catch {
      setError('Premove cancelled because the position changed.');
    }
    // The latest server position determines whether the queued move can run.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [queued, game, busy]);

  const review = () => {
    if (!game) return;
    const chess = new Chess();
    chess.setHeader('White', game.players.w || 'White');
    chess.setHeader('Black', game.players.b || 'Black');
    chess.setHeader('Result', game.result);
    for (const move of game.moves) chess.move(move);
    onReview(chess.pgn());
  };

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(gameInviteUrl(id));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setError('Select and copy the invite link below.');
    }
  };

  const orientation = flipped ? (game?.seat === 'b' ? 'w' : 'b') : game?.seat || 'w';

  const playerBar = (color: 'w' | 'b') => {
    if (!game) return null;
    let ms = game.clocks[color];
    if (game.status === 'active' && game.turn === color && snapshot)
      ms -= Math.max(0, now - snapshot.receivedAt);
    const isTurn = game.status === 'active' && game.turn === color;
    const isLow = isTurn && game.initialSeconds > 0 && ms < 20_000;
    return (
      <div
        className={`fw-online-player ${isTurn ? 'active' : ''}`}
        style={{
          padding: '7px 10px',
          borderRadius: '11px',
          background: 'var(--surface)',
          border: isTurn ? '1px solid var(--accent)' : '1px solid var(--line)',
          marginBlock: '6px',
        }}
      >
        <span
          className="fw-online-initials w-8 h-8 rounded-lg flex items-center justify-center text-xs font-bold shrink-0"
          style={{
            background: color === 'w' ? '#f8fafc' : '#18181b',
            color: color === 'w' ? '#111827' : '#f8fafc',
            border: '1px solid var(--line)',
          }}
        >
          {playerInitials(game.players[color], color)}
        </span>
        <div className="min-w-0 flex flex-col">
          <strong className="text-[13px] font-semibold truncate" style={{ color: 'var(--text)' }}>
            {game.players[color] || (color === 'w' ? 'Waiting…' : 'Waiting…')}
          </strong>
          <span className="text-[10px] uppercase tracking-wider font-medium" style={{ color: 'var(--subtle)' }}>
            {color === 'w' ? 'White' : 'Black'}
            {game.seat === color ? ' · You' : ''}
          </span>
        </div>
        {game.initialSeconds > 0 && (
          <span
            className="fw-online-clock tabular-nums font-mono font-bold text-lg px-2.5 py-0.5 rounded-lg"
            style={
              isLow
                ? {
                    background: '#b91c1c',
                    color: '#fff',
                  }
                : isTurn
                  ? {
                      background: 'var(--accent)',
                      color: 'var(--on-accent)',
                    }
                  : {
                      background: 'var(--surface-inset)',
                      color: 'var(--muted)',
                      border: '1px solid var(--line)',
                    }
            }
          >
            {clockLabel(ms)}
          </span>
        )}
      </div>
    );
  };

  if (!game) {
    return (
      <div className="fw-online-page max-w-[640px] w-full mx-auto px-4 py-10 flex flex-col gap-3 items-start">
        <h1 className="text-2xl font-bold" style={{ color: 'var(--text)' }}>
          Shared game
        </h1>
        <p role="status" className="text-sm" style={{ color: 'var(--muted)' }}>
          {error || 'Loading game…'}
        </p>
        <button
          type="button"
          onClick={onNewGame}
          className="px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer"
          style={{
            background: 'var(--surface)',
            border: '1px solid var(--line)',
            color: 'var(--text)',
          }}
        >
          Back to play
        </button>
      </div>
    );
  }

  const bottom = orientation as 'w' | 'b';
  const top = bottom === 'w' ? 'b' : 'w';

  return (
    <div className={`fw-online-page ${game.status === 'active' ? 'fw-online-active' : ''}`}>
      {/* Heading */}
      <div className="fw-online-heading flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight" style={{ color: 'var(--text)' }}>
            Friend game
          </h1>
          <p className="text-xs sm:text-sm mt-0.5 flex items-center gap-2" style={{ color: 'var(--muted)' }}>
            <span
              className="w-2 h-2 rounded-full inline-block"
              style={{
                background:
                  game.status === 'active'
                    ? 'var(--accent)'
                    : game.status === 'waiting'
                      ? '#f59e0b'
                      : 'var(--subtle)',
              }}
            />
            {game.status === 'waiting'
              ? 'Waiting for opponent to join…'
              : game.status === 'finished'
                ? game.reason
                : 'Game in progress'}
          </p>
        </div>
        <div className="fw-online-heading-actions flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setFlipped((v) => !v)}
            className="text-xs font-semibold cursor-pointer"
          >
            <RotateCw size={15} /> Flip board
          </button>
          {game.status === 'active' && (
            <button
              type="button"
              className="fw-online-controls-toggle text-xs font-semibold cursor-pointer"
              aria-expanded={controlsOpen}
              onClick={() => setControlsOpen((v) => !v)}
            >
              Controls
            </button>
          )}
        </div>
      </div>

      {/* Invite Banner (Creator waiting) */}
      {game.status === 'waiting' && game.seat && (
        <div
          className="fw-invite-box rounded-2xl p-4 flex flex-col gap-2.5"
          style={{
            background: 'var(--surface)',
            border: '1px solid var(--accent)',
            boxShadow: '0 0 0 1px color-mix(in srgb, var(--accent) 20%, transparent)',
          }}
        >
          <div className="flex items-center gap-2">
            <Share2 size={15} style={{ color: 'var(--accent)' }} />
            <strong className="text-sm font-semibold" style={{ color: 'var(--text)' }}>
              Invite your friend to start
            </strong>
          </div>
          <p className="text-xs m-0" style={{ color: 'var(--muted)' }}>
            Share this private link. The clock starts automatically when they join.
          </p>
          <div className="fw-join-link">
            <input
              readOnly
              aria-label="Game invite link"
              value={gameInviteUrl(id)}
              onFocus={(e) => e.target.select()}
              className="font-mono text-xs"
            />
            <button
              type="button"
              onClick={() => void copy()}
              className="text-xs font-bold cursor-pointer shrink-0"
              style={
                copied
                  ? {
                      background: 'var(--accent)',
                      color: 'var(--on-accent)',
                      border: '1px solid var(--accent)',
                    }
                  : {
                      background: 'var(--accent-soft)',
                      color: 'var(--accent)',
                      border: '1px solid var(--accent)',
                    }
              }
            >
              {copied ? <Check size={15} /> : <Copy size={15} />}
              {copied ? 'Copied' : 'Copy link'}
            </button>
          </div>
        </div>
      )}

      {/* Join Banner (Invitee waiting) */}
      {!game.seat && game.status === 'waiting' && (
        <div
          className="fw-invite-box rounded-2xl p-4 flex flex-col gap-2.5"
          style={{
            background: 'var(--surface)',
            border: '1px solid var(--accent)',
          }}
        >
          <strong className="text-sm font-semibold" style={{ color: 'var(--text)' }}>
            Enter your name to join &amp; play
          </strong>
          <p className="text-xs m-0" style={{ color: 'var(--muted)' }}>
            Pick a display name to sit at the board and start the game.
          </p>
          <div className="fw-join-link">
            <input
              aria-label="Your player name"
              placeholder="Enter your name"
              maxLength={32}
              value={name}
              onChange={(e) => setName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && name.trim() && !busy) void act('join', { name });
              }}
            />
            <button
              type="button"
              disabled={busy || !name.trim()}
              onClick={() => void act('join', { name })}
              style={{
                background: 'var(--accent)',
                color: 'var(--on-accent)',
                border: '1px solid var(--accent)',
              }}
            >
              Join game
            </button>
          </div>
        </div>
      )}

      {/* Opponent Rematch Banner */}
      {game.status === 'finished' &&
        game.seat &&
        (() => {
          const opp = game.seat === 'w' ? 'b' : 'w';
          const oppAsked = game.rematchRequests.includes(opp);
          const iAsked = game.rematchRequests.includes(game.seat);
          if (!oppAsked || iAsked) return null;
          return (
            <div
              className="fw-invite-box rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3"
              role="status"
              style={{
                background: 'var(--surface)',
                border: '1px solid var(--accent)',
              }}
            >
              <strong className="text-sm font-semibold" style={{ color: 'var(--text)' }}>
                {game.players[opp] || 'Your opponent'} requested a rematch!
              </strong>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void act('rematch')}
                  className="px-4 py-2 rounded-xl text-xs font-bold cursor-pointer"
                  style={{
                    background: 'var(--accent)',
                    color: 'var(--on-accent)',
                    border: '1px solid var(--accent)',
                  }}
                >
                  Accept rematch
                </button>
                <button
                  type="button"
                  onClick={onNewGame}
                  className="px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer"
                  style={{
                    background: 'var(--surface-inset)',
                    color: 'var(--text)',
                    border: '1px solid var(--line)',
                  }}
                >
                  New invite
                </button>
              </div>
            </div>
          );
        })()}

      {error && (
        <p role="alert" className="fw-setup-error text-xs font-medium text-red-400">
          {error}
        </p>
      )}

      {requestNotice && (
        <div
          role="status"
          className="rounded-xl px-3.5 py-2 text-xs font-medium flex items-center justify-between gap-2"
          style={{
            background: requestNotice.tone === 'success' ? 'var(--accent-soft)' : 'var(--surface)',
            border:
              requestNotice.tone === 'success' ? '1px solid var(--accent)' : '1px solid var(--line)',
            color: requestNotice.tone === 'success' ? 'var(--accent)' : 'var(--muted)',
          }}
        >
          <span>{requestNotice.text}</span>
          <button
            type="button"
            aria-label="Dismiss notification"
            onClick={() => setRequestNotice(null)}
            className="p-0.5 rounded cursor-pointer"
            style={{ background: 'transparent', border: 'none', color: 'inherit' }}
          >
            <X size={13} />
          </button>
        </div>
      )}

      {incomingRequest && (() => {
        const remainingMs = Math.max(0, incomingRequest.expiresAt - now);
        const pct = Math.max(0, Math.min(100, (remainingMs / REQUEST_TIMEOUT_MS) * 100));
        const secLeft = Math.max(0, Math.ceil(remainingMs / 1000));
        const isTakeback = incomingRequest.type === 'takeback';
        const opponentName = game.players[incomingRequest.by] || 'Opponent';
        const announcement = `${opponentName} asked for a ${isTakeback ? 'move takeback' : 'hint'}. 20 seconds to respond.`;
        return (
          <>
            <div key={incomingRequest.requestId} className="sr-only" aria-live="polite" aria-atomic="true">
              {announcement}
            </div>
            <div
              role="alertdialog"
              aria-modal="false"
              aria-labelledby="incoming-request-title"
              aria-label={`${isTakeback ? 'Takeback' : 'Hint'} approval request`}
              className="fixed bottom-[calc(20px+env(safe-area-inset-bottom,0px))] right-[calc(14px+env(safe-area-inset-right,0px))] z-50 w-[min(340px,calc(100vw-28px))] rounded-2xl overflow-hidden shadow-2xl"
              style={{
                background: 'var(--surface)',
                border: '1px solid var(--accent)',
                boxShadow: '0 18px 48px rgba(0, 0, 0, 0.45)',
              }}
            >
              <div className="p-4 flex flex-col gap-3">
                <div className="flex items-start gap-3">
                  <span
                    className="w-9 h-9 rounded-xl flex items-center justify-center shrink-0"
                    style={{
                      background: 'var(--accent-soft)',
                      color: 'var(--accent)',
                      border: '1px solid var(--line)',
                    }}
                  >
                    {isTakeback ? <Undo2 size={16} /> : <Lightbulb size={16} />}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between gap-2">
                      <strong id="incoming-request-title" className="text-sm font-semibold" style={{ color: 'var(--text)' }}>
                        {isTakeback ? 'Takeback requested' : 'Hint requested'}
                      </strong>
                      <span
                        className="text-[11px] font-mono font-bold tabular-nums px-1.5 py-0.5 rounded"
                        style={{ background: 'var(--surface-inset)', color: 'var(--accent)' }}
                      >
                        {secLeft}s
                      </span>
                    </div>
                    <p className="text-xs mt-0.5 m-0" style={{ color: 'var(--muted)' }}>
                      {opponentName} asked for a {isTakeback ? 'move takeback' : 'hint'}.
                    </p>
                  </div>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => respondIncomingRequest(true)}
                    className="py-2 rounded-xl text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
                    style={{
                      background: 'var(--accent)',
                      color: 'var(--on-accent)',
                      border: '1px solid var(--accent)',
                    }}
                  >
                    <Check size={14} /> Approve
                  </button>
                  <button
                    type="button"
                    onClick={() => respondIncomingRequest(false)}
                    className="py-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
                    style={{
                      background: 'var(--surface-inset)',
                      color: 'var(--text)',
                      border: '1px solid var(--line)',
                    }}
                  >
                    <X size={14} /> Decline
                  </button>
                </div>
              </div>
              <div
                className="w-full h-1"
                style={{ background: 'var(--surface-inset)' }}
                aria-hidden="true"
              >
                <div
                  style={{
                    height: '100%',
                    width: `${pct}%`,
                    background: 'var(--accent)',
                    transition: 'width 250ms linear',
                  }}
                />
              </div>
            </div>
          </>
        );
      })()}

      <div className="fw-online-layout">
        <div className="fw-online-board">
          {playerBar(top)}
          <ChessBoard
            fen={game.fen}
            orientation={bottom}
            theme={boardTheme}
            pieceTheme={pieceTheme}
            interactive={game.status === 'active' && !!game.seat && !busy}
            allowedColor={game.seat || 'both'}
            premoveColor={game.seat || undefined}
            queuedPremove={queued}
            onPremove={(from, to, promotion) => setQueued({ from, to, promotion })}
            showAnnotationTools
            onMove={sendMove}
            lastMove={(() => {
              if (!game.moves.length) return null;
              try {
                const chess = new Chess();
                const move = game.moves.map((san) => chess.move(san)).at(-1);
                return move ? { from: move.from, to: move.to } : null;
              } catch {
                return null;
              }
            })()}
          />
          {playerBar(bottom)}
        </div>

        <div className={`fw-online-side ${controlsOpen ? 'is-open' : ''}`}>
          {game.status === 'active' && (
            <button
              type="button"
              className="fw-online-controls-close"
              onClick={() => setControlsOpen(false)}
            >
              Close controls
            </button>
          )}
          <div className="flex items-center justify-between gap-2">
            <h2 className="m-0 text-base font-semibold" style={{ color: 'var(--text)' }}>
              Game controls
            </h2>
            <span
              className="text-xs font-mono font-semibold tabular-nums px-2 py-0.5 rounded-md"
              style={{
                background: 'var(--surface-inset)',
                border: '1px solid var(--line)',
                color: 'var(--muted)',
              }}
            >
              {game.initialSeconds
                ? `${game.initialSeconds / 60}+${game.incrementSeconds}`
                : 'Unlimited'}{' '}
              · #{game.number}
            </span>
          </div>

          {queued && (
            <button type="button" onClick={() => setQueued(null)}>
              Cancel premove
            </button>
          )}

          {game.status === 'active' && game.seat && (
            <>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={busy || Boolean(outgoingRequest) || game.moves.length === 0}
                  onClick={() => sendApprovalRequest('takeback')}
                  className="flex items-center justify-center gap-1.5 text-xs font-medium"
                  title="Request a takeback from your opponent"
                >
                  <Undo2 size={13} />
                  <span>
                    {outgoingRequest?.type === 'takeback'
                      ? `Wait ${Math.max(1, Math.ceil((outgoingRequest.expiresAt - now) / 1000))}s`
                      : 'Takeback'}
                  </span>
                </button>
                <button
                  type="button"
                  disabled={busy || Boolean(outgoingRequest)}
                  onClick={() => sendApprovalRequest('hint')}
                  className="flex items-center justify-center gap-1.5 text-xs font-medium"
                  title="Request permission to view a hint"
                >
                  <Lightbulb size={13} />
                  <span>
                    {outgoingRequest?.type === 'hint'
                      ? `Wait ${Math.max(1, Math.ceil((outgoingRequest.expiresAt - now) / 1000))}s`
                      : 'Hint'}
                  </span>
                </button>
              </div>

              {game.drawOffer && game.drawOffer !== game.seat ? (
                <div className="fw-dialog-actions">
                  <span className="text-xs font-medium" style={{ color: 'var(--accent)' }}>
                    Opponent offers a draw
                  </span>
                  <button type="button" disabled={busy} onClick={() => void act('acceptDraw')}>
                    Accept
                  </button>
                  <button type="button" disabled={busy} onClick={() => void act('declineDraw')}>
                    Decline
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  disabled={busy || !!game.drawOffer}
                  onClick={() => void act('offerDraw')}
                >
                  {game.drawOffer ? 'Draw offered' : 'Offer draw'}
                </button>
              )}

              {confirmResign ? (
                <div className="fw-dialog-actions">
                  <span className="text-xs font-medium" style={{ color: 'var(--muted)' }}>
                    Resign this game?
                  </span>
                  <button type="button" disabled={busy} onClick={() => void act('resign')}>
                    Confirm resign
                  </button>
                  <button type="button" onClick={() => setConfirmResign(false)}>
                    Cancel
                  </button>
                </div>
              ) : (
                <button type="button" onClick={() => setConfirmResign(true)}>
                  Resign
                </button>
              )}
            </>
          )}

          {game.status === 'finished' && (
            <button type="button" onClick={() => setDismissed(null)}>
              View result
            </button>
          )}
          {game.moves.length > 0 && (
            <button type="button" onClick={review}>
              Review game
            </button>
          )}
          {game.status === 'active' && (
            <button type="button" onClick={onNewGame}>
              Back to play setup
            </button>
          )}

          <div className="fw-online-moves pt-2" style={{ borderTop: '1px solid var(--line)' }}>
            <h3 className="text-xs font-semibold uppercase tracking-wider mb-1.5" style={{ color: 'var(--subtle)' }}>
              Moves
            </h3>
            <div className="text-xs font-mono tabular-nums">
              {game.moves.length === 0 ? (
                <span style={{ color: 'var(--subtle)' }}>No moves yet</span>
              ) : (
                Array.from({ length: Math.ceil(game.moves.length / 2) }, (_, i) => (
                  <span key={i}>
                    {i + 1}. {game.moves[i * 2]} {game.moves[i * 2 + 1] || ''}
                  </span>
                ))
              )}
            </div>
          </div>
        </div>
      </div>

      {game.status === 'finished' && showEndModal && dismissed !== game.number && (
        <ResultDialog
          game={game}
          busy={busy}
          onDismiss={() => setDismissed(game.number)}
          onRematch={() => void act('rematch')}
          onNewGame={onNewGame}
          onReview={review}
        />
      )}
    </div>
  );
}
