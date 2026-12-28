import React, { useEffect } from 'react';
import { X } from 'lucide-react';

export interface ToastMessage {
  id: number;
  message: string;
  tone?: 'info' | 'success' | 'error';
}

interface ToastProps {
  toast: ToastMessage | null;
  onDismiss: () => void;
  durationMs?: number;
}

export const Toast: React.FC<ToastProps> = ({
  toast,
  onDismiss,
  durationMs = 3500,
}) => {
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(onDismiss, durationMs);
    return () => window.clearTimeout(timer);
  }, [toast, onDismiss, durationMs]);

  if (!toast) return null;

  const toneClass =
    toast.tone === 'error'
      ? 'border-[var(--danger)]'
      : toast.tone === 'success'
      ? 'border-[var(--accent)]'
      : 'border-[var(--line-strong,var(--line))]';

  return (
    <div
      role="status"
      aria-live="polite"
      aria-atomic="true"
      className={`fw-toast fixed left-1/2 -translate-x-1/2 bottom-[74px] lg:bottom-6 z-[90] flex items-center gap-3 px-4 py-2.5 min-h-[44px] max-w-[calc(100vw-32px)] rounded-xl border bg-[var(--surface)] text-[var(--text)] shadow-xl ${toneClass}`}
    >
      <span className="text-sm font-medium">{toast.message}</span>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Dismiss notification"
        className="fw-compact-btn shrink-0 p-1 rounded-lg text-[var(--muted)] hover:text-[var(--text)] hover:bg-[var(--surface-raised)] cursor-pointer"
      >
        <X className="w-4 h-4" aria-hidden="true" />
      </button>
    </div>
  );
};
