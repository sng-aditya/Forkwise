import { useEffect, useRef, useState } from 'react';
import { Chess } from 'chess.js';
import { Copy, RotateCw, X } from 'lucide-react';
import { ChessBoard } from './ChessBoard';
import type { BoardTheme, PieceTheme } from '../types/chess';
import { playerInitials } from '../utils/playerName';
import { soundEngine } from '../utils/sound';
import { gameInviteUrl, gameRequest, readGameSession, saveGameSession, type OnlineGame } from '../services/onlineGames';
import { isRealtimeConfigured, subscribeToGameChannel, type GameChannelHandle } from '../services/realtime';

interface Props {
  id: string;
  defaultName: string;
  boardTheme: BoardTheme;
  pieceTheme: PieceTheme;
  onNewGame: () => void;
  onReview: (pgn: string) => void;
}

function clockLabel(ms: number) {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

function ResultDialog({ game, busy, onDismiss, onRematch, onNewGame, onReview }: {
  game: OnlineGame; busy: boolean; onDismiss: () => void; onRematch: () => void; onNewGame: () => void; onReview: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const el = ref.current; el?.showModal(); return () => el?.close(); }, []);
  const requested = !!game.seat && game.rematchRequests.includes(game.seat);
  const opponentSeat = game.seat === 'w' ? 'b' : game.seat === 'b' ? 'w' : null;
  const opponentRequested = !!opponentSeat && game.rematchRequests.includes(opponentSeat);
  return <dialog ref={ref} className="fw-game-dialog" aria-labelledby="online-result-title"
    onCancel={e => { e.preventDefault(); onDismiss(); }}>
    <div className="fw-dialog-top"><span>Game result</span><button aria-label="Close" onClick={onDismiss}><X size={18} /></button></div>
    <div className="fw-result-score">{game.result === '1/2-1/2' ? '½ – ½' : game.result === '1-0' ? '1 – 0' : '0 – 1'}</div>
    <h2 id="online-result-title">Game finished</h2><p>{game.reason}</p>
    {opponentRequested && !requested && <p style={{ color: '#a8d58d', fontWeight: 600 }}>Your opponent wants a rematch!</p>}
    <div className="fw-dialog-actions">
      {game.seat && <button className="fw-primary" disabled={busy || requested} onClick={onRematch}>
        {requested ? 'Waiting for opponent' : opponentRequested ? 'Accept rematch' : 'Request rematch'}
      </button>}
      <button className="fw-secondary" onClick={onNewGame}>New invite</button>
      {game.moves.length > 0 && <button className="fw-dialog-review" onClick={onReview}>Review game</button>}
    </div>
  </dialog>;
}

export function OnlineGameScreen({ id, defaultName, boardTheme, pieceTheme, onNewGame, onReview }: Props) {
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
  const [queued, setQueued] = useState<{ from: string; to: string; promotion?: 'q' | 'r' | 'b' | 'n' } | null>(null);
  const generation = useRef(0);
  const busyRef = useRef(false);
  const prevGameRef = useRef<{ number: number; movesLen: number; status: string } | null>(null);
  const channelRef = useRef<GameChannelHandle | null>(null);
  const session = useRef(readGameSession(id));
  const game = snapshot?.game;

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
        if (alive && current === generation.current) setError(e instanceof Error ? e.message : 'Could not refresh game.');
      } finally { pending = false; }
    };
    void poll();
    const channel = subscribeToGameChannel(id, () => {
      void poll();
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
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 250);
    return () => window.clearInterval(timer);
  }, []);

  const act = async (action: string, extra: Record<string, unknown> = {}) => {
    if (busyRef.current) return;
    busyRef.current = true;
    generation.current++;
    setBusy(true); setError('');
    try {
      const result = await gameRequest({ action, id, sessionToken: session.current, ...extra });
      if (result.sessionToken) {
        session.current = result.sessionToken;
        saveGameSession(id, result.sessionToken);
      }
      setSnapshot({ game: result.game, receivedAt: Date.now() });
      setConfirmResign(false);
      channelRef.current?.broadcastUpdate(result.game);
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not update game.'); }
    finally { busyRef.current = false; setBusy(false); }
  };
  const sendMove = (from: string, to: string, promotion?: 'q' | 'r' | 'b' | 'n') => {
    if (busyRef.current) return false;
    void act('move', { uci: from + to + (promotion || '') });
    return true;
  };
  useEffect(() => {
    if (!queued || !game) return;
    if (game.status !== 'active') { setQueued(null); return; }
    if (game.turn !== game.seat || busyRef.current) return;
    setQueued(null);
    try {
      new Chess(game.fen).move(queued);
      void act('move', { uci: queued.from + queued.to + (queued.promotion || '') });
    } catch { setError('Premove cancelled because the position changed.'); }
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
    try { await navigator.clipboard.writeText(gameInviteUrl(id)); setCopied(true); window.setTimeout(() => setCopied(false), 2000); }
    catch { setError('Select and copy the invite link below.'); }
  };
  const orientation = flipped ? (game?.seat === 'b' ? 'w' : 'b') : (game?.seat || 'w');
  const playerBar = (color: 'w' | 'b') => {
    if (!game) return null;
    let ms = game.clocks[color];
    if (game.status === 'active' && game.turn === color && snapshot) ms -= Math.max(0, now - snapshot.receivedAt);
    return <div className={`fw-online-player ${game.status === 'active' && game.turn === color ? 'active' : ''}`}>
      <span className="fw-online-initials">{playerInitials(game.players[color], color)}</span>
      <strong>{game.players[color] || (color === 'w' ? 'White' : 'Black')}</strong>
      {game.initialSeconds > 0 && <span className="fw-online-clock">{clockLabel(ms)}</span>}
    </div>;
  };

  if (!game) return <div className="fw-online-page"><h1>Shared game</h1><p role="status">{error || 'Loading game…'}</p><button onClick={onNewGame}>Back to play</button></div>;
  const bottom = orientation as 'w' | 'b';
  const top = bottom === 'w' ? 'b' : 'w';
  return <div className={`fw-online-page ${game.status === 'active' ? 'fw-online-active' : ''}`}>
    <div className="fw-online-heading"><div><h1>Friend game</h1>
      <p>{game.status === 'waiting' ? 'Waiting for your opponent' : game.status === 'finished' ? game.reason : 'Game in progress'}</p>
    </div><div className="fw-online-heading-actions">
      <button onClick={() => setFlipped(v => !v)}><RotateCw size={17} /> Flip board</button>
      {game.status === 'active' && <button className="fw-online-controls-toggle" aria-expanded={controlsOpen}
        onClick={() => setControlsOpen(v => !v)}>Controls</button>}
    </div></div>
    {game.status === 'waiting' && game.seat && <div className="fw-invite-box">
      <strong>Invite your friend</strong><p>Share this link. The clock starts when they join.</p>
      <div className="fw-join-link"><input readOnly aria-label="Game invite link" value={gameInviteUrl(id)} onFocus={e => e.target.select()} />
        <button onClick={() => void copy()}><Copy size={17} /> {copied ? 'Copied' : 'Copy link'}</button></div>
    </div>}
    {!game.seat && game.status === 'waiting' && <div className="fw-invite-box">
      <strong>Enter your name to join &amp; play</strong>
      <p>Pick a display name to sit at the board and make your first move.</p>
      <div className="fw-join-link">
        <input
          autoFocus
          aria-label="Your player name"
          placeholder="Enter your name"
          maxLength={32}
          value={name}
          onChange={e => setName(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter' && name.trim() && !busy) void act('join', { name }); }}
        />
        <button disabled={busy || !name.trim()} onClick={() => void act('join', { name })}>Join game</button>
      </div>
    </div>}
    {game.status === 'finished' && game.seat && (() => {
      const opp = game.seat === 'w' ? 'b' : 'w';
      const oppAsked = game.rematchRequests.includes(opp);
      const iAsked = game.rematchRequests.includes(game.seat);
      if (!oppAsked || iAsked) return null;
      return <div className="fw-invite-box" role="status">
        <strong>{game.players[opp] || 'Your opponent'} requested a rematch!</strong>
        <div className="fw-dialog-actions">
          <button className="fw-primary" disabled={busy} onClick={() => void act('rematch')}>Accept rematch</button>
          <button className="fw-secondary" onClick={onNewGame}>New invite</button>
        </div>
      </div>;
    })()}
    {error && <p role="alert" className="fw-setup-error">{error}</p>}
    <div className="fw-online-layout">
      <div className="fw-online-board">
        {playerBar(top)}
        <ChessBoard fen={game.fen} orientation={bottom} theme={boardTheme} pieceTheme={pieceTheme}
          interactive={game.status === 'active' && !!game.seat && !busy}
          allowedColor={game.seat || 'both'} premoveColor={game.seat || undefined}
          queuedPremove={queued} onPremove={(from, to, promotion) => setQueued({ from, to, promotion })}
          showAnnotationTools onMove={sendMove}
          lastMove={(() => {
            if (!game.moves.length) return null;
            try {
              const chess = new Chess();
              const move = game.moves.map(san => chess.move(san)).at(-1);
              return move ? { from: move.from, to: move.to } : null;
            } catch {
              return null;
            }
          })()} />
        {playerBar(bottom)}
      </div>
      <div className={`fw-online-side ${controlsOpen ? 'is-open' : ''}`}>
        {game.status === 'active' && <button className="fw-online-controls-close" onClick={() => setControlsOpen(false)}>Close controls</button>}
        <h2>Game controls</h2>
        <p>{game.initialSeconds ? `${game.initialSeconds / 60} + ${game.incrementSeconds}` : 'Unlimited'} · Game {game.number}</p>
        {queued && <button onClick={() => setQueued(null)}>Cancel premove</button>}
        {game.status === 'active' && game.seat && <>
          {game.drawOffer && game.drawOffer !== game.seat ? <div className="fw-dialog-actions">
            <span>Opponent offers a draw</span>
            <button disabled={busy} onClick={() => void act('acceptDraw')}>Accept</button>
            <button disabled={busy} onClick={() => void act('declineDraw')}>Decline</button>
          </div> : <button disabled={busy || !!game.drawOffer} onClick={() => void act('offerDraw')}>{game.drawOffer ? 'Draw offered' : 'Offer draw'}</button>}
          {confirmResign ? <div className="fw-dialog-actions"><span>Resign this game?</span>
            <button disabled={busy} onClick={() => void act('resign')}>Confirm resign</button>
            <button onClick={() => setConfirmResign(false)}>Cancel</button></div>
            : <button onClick={() => setConfirmResign(true)}>Resign</button>}
        </>}
        {game.status === 'finished' && <button onClick={() => setDismissed(null)}>View result</button>}
        {game.moves.length > 0 && <button onClick={review}>Review game</button>}
        {game.status === 'active' && <button onClick={onNewGame}>Back to play setup</button>}
        <div className="fw-online-moves"><h3>Moves</h3>
          <div>{Array.from({ length: Math.ceil(game.moves.length / 2) }, (_, i) =>
            <span key={i}>{i + 1}. {game.moves[i * 2]} {game.moves[i * 2 + 1] || ''}</span>)}</div>
        </div>
      </div>
    </div>
    {game.status === 'finished' && showEndModal && dismissed !== game.number && <ResultDialog game={game} busy={busy}
      onDismiss={() => setDismissed(game.number)} onRematch={() => void act('rematch')} onNewGame={onNewGame} onReview={review} />}
  </div>;
}
