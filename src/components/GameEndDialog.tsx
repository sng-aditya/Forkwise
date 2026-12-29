import { useEffect, useRef } from 'react';
import {
  Clock,
  Crown,
  Flag,
  Handshake,
  Plus,
  RotateCcw,
  Search,
  ShieldAlert,
  X,
} from 'lucide-react';
import type { GameMode } from '../types/chess';
import type { ChessBot } from './BotAvatars';

interface Props {
  reason: string;
  result: string;
  mode: GameMode;
  bot: ChessBot;
  humanColor: 'w' | 'b';
  canReview: boolean;
  moveCount?: number;
  onDismiss: () => void;
  onRematch: () => void;
  onNewGame: () => void;
  onReview: () => void;
}

function getReasonIcon(reason: string, isDraw: boolean, isLoss: boolean) {
  const lower = reason.toLowerCase();
  if (lower.includes('time') || lower.includes('timeout')) return Clock;
  if (lower.includes('resign')) return Flag;
  if (isDraw) return Handshake;
  if (isLoss) return ShieldAlert;
  return Crown;
}

export function GameEndDialog({
  reason,
  result,
  mode,
  bot,
  humanColor,
  canReview,
  moveCount,
  onDismiss,
  onRematch,
  onNewGame,
  onReview,
}: Props) {
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onDismiss();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      element?.close();
    };
  }, [onDismiss]);

  const isDraw = result === '1/2-1/2';
  const won = result === (humanColor === 'w' ? '1-0' : '0-1');
  const isLoss = !isDraw && mode === 'ai' && !won;

  const title = isDraw
    ? 'Draw'
    : mode === 'ai'
      ? won
        ? 'Victory'
        : 'Defeat'
      : result === '1-0'
        ? 'White Wins'
        : 'Black Wins';

  const score =
    isDraw ? '½ – ½' : result === '1-0' ? '1 – 0' : result === '0-1' ? '0 – 1' : 'Over';

  const badgeColor = isDraw ? 'var(--cls-draw-fg)' : isLoss ? 'var(--danger)' : 'var(--accent)';
  const Icon = getReasonIcon(reason, isDraw, isLoss);

  const playerLabel = humanColor === 'w' ? 'White' : 'Black';
  const opponentLabel = mode === 'ai' ? `${bot.name} (${bot.elo})` : humanColor === 'w' ? 'Black' : 'White';

  return (
    <dialog
      ref={dialog}
      role="dialog"
      aria-modal="true"
      aria-labelledby="fw-game-dialog-title"
      className="fw-result-dialog"
      onClick={(e) => {
        if (e.target === dialog.current) onDismiss();
      }}
      onCancel={(e) => {
        e.preventDefault();
        onDismiss();
      }}
      style={{
        margin: 'auto',
        width: 'min(420px, calc(100vw - 28px))',
        padding: 0,
        borderRadius: 'var(--radius-panel)',
        overflow: 'hidden',
        border: '1px solid var(--line)',
        background: 'var(--surface)',
        color: 'var(--text)',
        boxShadow: 'var(--shadow-popover)',
      }}
    >
      {/* Top Accent Bar */}
      <div style={{ height: '3px', width: '100%', background: badgeColor }} />

      <div className="relative px-6 pt-7 pb-6 flex flex-col items-center text-center gap-3">
        {/* Close Icon Button */}
        <button
          type="button"
          aria-label="Close dialog"
          onClick={onDismiss}
          className="absolute top-3 right-3 w-9 h-9 rounded-lg flex items-center justify-center cursor-pointer transition-colors"
          style={{
            background: 'transparent',
            border: '1px solid transparent',
            color: 'var(--muted)',
          }}
        >
          <X size={18} aria-hidden="true" />
        </button>

        {/* Emblem */}
        <div
          className="w-14 h-14 rounded-2xl flex items-center justify-center"
          style={{
            background: 'var(--surface-inset)',
            border: `1px solid ${badgeColor}`,
            color: badgeColor,
          }}
        >
          <Icon size={26} aria-hidden="true" />
        </div>

        {/* Score Pill + Headline + Reason */}
        <div className="flex flex-col items-center gap-1">
          <span
            className="px-3 py-0.5 rounded-full text-xs font-mono font-bold tabular-nums tracking-wider"
            style={{
              background: 'var(--surface-inset)',
              border: '1px solid var(--line)',
              color: badgeColor,
            }}
          >
            {score}
          </span>
          <h2
            id="fw-game-dialog-title"
            className="text-2xl font-bold tracking-tight mt-1"
            style={{ color: 'var(--text)', margin: '4px 0 0' }}
          >
            {title}
          </h2>
          <p className="text-sm font-medium m-0" style={{ color: 'var(--muted)' }}>
            {reason}
          </p>
        </div>

        {/* Concise Game Summary */}
        <div
          className="w-full rounded-xl px-3.5 py-2.5 flex items-center justify-center gap-3 flex-wrap text-xs"
          style={{
            background: 'var(--surface-inset)',
            border: '1px solid var(--line)',
            color: 'var(--muted)',
          }}
        >
          <span className="inline-flex items-center gap-1.5 font-medium" style={{ color: 'var(--text)' }}>
            <span
              aria-hidden="true"
              className="w-2.5 h-2.5 rounded-full border"
              style={{
                background: humanColor === 'w' ? '#f8fafc' : '#18181b',
                borderColor: 'var(--line-strong)',
              }}
            />
            You ({playerLabel})
          </span>
          <span style={{ color: 'var(--subtle)' }}>vs</span>
          <span className="font-medium" style={{ color: 'var(--text)' }}>
            {opponentLabel}
          </span>
          {typeof moveCount === 'number' && moveCount > 0 && (
            <>
              <span style={{ color: 'var(--subtle)' }}>·</span>
              <span className="font-mono tabular-nums">{moveCount} moves</span>
            </>
          )}
        </div>

        {/* Evenly Aligned Action Grid */}
        <div className="w-full grid grid-cols-2 gap-2.5 mt-1">
          {canReview && (
            <button
              type="button"
              className="fw-result-primary h-11 rounded-xl text-[13px] font-bold flex items-center justify-center gap-2 cursor-pointer transition-all"
              onClick={onReview}
              style={{
                background: 'var(--accent)',
                border: '1px solid var(--accent)',
                color: 'var(--on-accent)',
              }}
            >
              <Search size={15} />
              <span>Analyse Game</span>
            </button>
          )}
          <button
            type="button"
            className={`${canReview ? 'fw-result-secondary' : 'fw-result-primary'} h-11 rounded-xl text-[13px] font-bold flex items-center justify-center gap-2 cursor-pointer transition-all`}
            onClick={onRematch}
            style={
              canReview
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
            <span>Rematch</span>
          </button>
          <button
            type="button"
            className="fw-result-secondary h-11 rounded-xl text-[13px] font-semibold flex items-center justify-center gap-2 cursor-pointer transition-all"
            onClick={onNewGame}
            style={{
              background: 'var(--surface-inset)',
              border: '1px solid var(--line)',
              color: 'var(--text)',
            }}
          >
            <Plus size={15} />
            <span>New Game</span>
          </button>
          <button
            type="button"
            className={`${canReview ? 'fw-result-secondary' : 'fw-result-secondary col-span-2'} h-11 rounded-xl text-[13px] font-semibold flex items-center justify-center gap-2 cursor-pointer transition-all`}
            onClick={onDismiss}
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
