import { useEffect, useRef } from 'react';
import { Crown, Handshake, RotateCcw, Search, ShieldAlert, X } from 'lucide-react';
import type { GameMode } from '../types/chess';
import type { ChessBot } from './BotAvatars';

interface Props {
  reason: string;
  result: string;
  mode: GameMode;
  bot: ChessBot;
  humanColor: 'w' | 'b';
  canReview: boolean;
  onDismiss: () => void;
  onRematch: () => void;
  onNewGame: () => void;
  onReview: () => void;
}

export function GameEndDialog({
  reason,
  result,
  mode,
  bot: _bot,
  humanColor,
  canReview,
  onDismiss,
  onRematch,
  onNewGame,
  onReview,
}: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);

  const isDraw = result === '1/2-1/2';
  const won = result === (humanColor === 'w' ? '1-0' : '0-1');
  const title = isDraw
    ? 'Game Drawn'
    : mode === 'ai'
      ? won
        ? 'Victory!'
        : 'Defeat'
      : result === '1-0'
        ? 'White Wins!'
        : 'Black Wins!';

  const score = isDraw ? '½ – ½' : result === '1-0' ? '1 – 0' : result === '0-1' ? '0 – 1' : 'Over';
  const accentColor = isDraw ? '#f59e0b' : mode === 'ai' && !won ? '#f87171' : '#a8d58d';
  const Icon = isDraw ? Handshake : mode === 'ai' && !won ? ShieldAlert : Crown;

  return (
    <dialog
      ref={dialog}
      className="fw-result-dialog"
      aria-labelledby="fw-game-dialog-title"
      onClick={(e) => {
        if (e.target === dialog.current) onDismiss();
      }}
      onCancel={(e) => {
        e.preventDefault();
        onDismiss();
      }}
      style={{
        margin: 'auto',
        width: 'min(400px, calc(100vw - 32px))',
        padding: 0,
        borderRadius: '20px',
        overflow: 'hidden',
        border: '1px solid #3a5141',
        background: 'linear-gradient(180deg, #1b2d24 0%, #121f18 100%)',
        color: '#f4f1df',
        boxShadow: '0 28px 70px rgba(0, 0, 0, 0.72)',
      }}
    >
      <div style={{ height: '4px', width: '100%', background: accentColor }} />

      <div
        style={{
          padding: '28px 24px 24px',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          textAlign: 'center',
          position: 'relative',
          gap: '8px',
        }}
      >
        <button
          aria-label="Close dialog"
          onClick={onDismiss}
          style={{
            position: 'absolute',
            top: '14px',
            right: '14px',
            width: '32px',
            height: '32px',
            borderRadius: '8px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            background: 'transparent',
            border: 'none',
            color: '#9bae9e',
            cursor: 'pointer',
          }}
        >
          <X size={18} />
        </button>

        <div
          style={{
            width: '56px',
            height: '56px',
            borderRadius: '16px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            background: `${accentColor}22`,
            border: `1px solid ${accentColor}55`,
            color: accentColor,
            marginBottom: '4px',
          }}
        >
          <Icon size={28} />
        </div>

        <span
          style={{
            padding: '3px 12px',
            borderRadius: '999px',
            fontSize: '12px',
            fontFamily: 'ui-monospace, SFMono-Regular, monospace',
            fontWeight: 700,
            letterSpacing: '0.06em',
            background: `${accentColor}1c`,
            color: accentColor,
          }}
        >
          {score}
        </span>

        <h2
          id="fw-game-dialog-title"
          style={{
            margin: '4px 0 0',
            fontSize: '28px',
            fontWeight: 700,
            lineHeight: 1.15,
            fontFamily: "Georgia, 'Times New Roman', serif",
            color: '#f4f1df',
          }}
        >
          {title}
        </h2>

        <p style={{ margin: 0, fontSize: '14px', color: '#c0d0c3' }}>{reason}</p>

        <div
          style={{
            width: '100%',
            display: 'flex',
            flexDirection: 'column',
            gap: '10px',
            marginTop: '18px',
          }}
        >
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
            <button
              className="fw-result-primary"
              onClick={onRematch}
              style={{
                height: '44px',
                borderRadius: '11px',
                background: '#a8d58d',
                border: '1px solid #b8df9e',
                color: '#172519',
                fontWeight: 700,
                fontSize: '13px',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '6px',
                whiteSpace: 'nowrap',
                cursor: 'pointer',
              }}
            >
              <RotateCcw size={15} />
              Rematch
            </button>
            <button
              className="fw-result-secondary"
              onClick={onNewGame}
              style={{
                height: '44px',
                borderRadius: '11px',
                background: '#213529',
                border: '1px solid #405746',
                color: '#e4efdf',
                fontWeight: 700,
                fontSize: '13px',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                whiteSpace: 'nowrap',
                cursor: 'pointer',
              }}
            >
              New Game
            </button>
          </div>

          {canReview && (
            <button
              className="fw-result-review"
              onClick={onReview}
              style={{
                height: '42px',
                width: '100%',
                borderRadius: '11px',
                background: 'rgba(168, 213, 141, 0.12)',
                border: '1px solid rgba(168, 213, 141, 0.35)',
                color: '#d7e4d4',
                fontWeight: 700,
                fontSize: '13px',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '8px',
                cursor: 'pointer',
              }}
            >
              <Search size={15} />
              Review Game &amp; Accuracy
            </button>
          )}
        </div>
      </div>
    </dialog>
  );
}
