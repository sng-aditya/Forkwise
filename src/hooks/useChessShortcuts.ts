import { useEffect, useRef } from 'react';

export interface ChessShortcutHandlers {
  prev?: () => void;
  next?: () => void;
  start?: () => void;
  end?: () => void;
  flip?: () => void;
  toggleEngine?: () => void;
  undo?: () => void;
}

const EDITABLE_SELECTOR = 'input, textarea, select, [contenteditable="true"]';
const HOLD_DELAY_MS = 240;
const HOLD_REPEAT_MS = 115;

function isEditableTarget(target: EventTarget | null): boolean {
  if (!target || !(target instanceof Element)) return false;
  if (target.closest(EDITABLE_SELECTOR)) return true;
  if (target instanceof HTMLElement && target.isContentEditable) return true;
  return false;
}

/**
 * Reusable keyboard shortcut hook for chess boards & analysis views.
 * - ArrowLeft / ArrowRight: prev / next move (smooth paced press-and-hold repeat)
 * - ArrowUp / ArrowDown: start / end (live) position
 * - f / F: flip board
 * - Space: toggle engine (calls preventDefault)
 * - z / Z: undo (only when Ctrl/Meta/Alt are not held)
 */
export function useChessShortcuts(
  handlers: ChessShortcutHandlers,
  enabled = true
): void {
  const handlersRef = useRef(handlers);
  handlersRef.current = handlers;

  useEffect(() => {
    if (!enabled) return;

    let activeHoldKey: 'ArrowLeft' | 'ArrowRight' | null = null;
    let holdDelayTimer: number | null = null;
    let holdRepeatTimer: number | null = null;

    const clearHold = () => {
      activeHoldKey = null;
      if (holdDelayTimer !== null) {
        window.clearTimeout(holdDelayTimer);
        holdDelayTimer = null;
      }
      if (holdRepeatTimer !== null) {
        window.clearInterval(holdRepeatTimer);
        holdRepeatTimer = null;
      }
    };

    const startHold = (key: 'ArrowLeft' | 'ArrowRight') => {
      if (activeHoldKey === key) return;
      clearHold();
      activeHoldKey = key;
      const invoke = () => {
        const current = handlersRef.current;
        if (key === 'ArrowLeft') current.prev?.();
        else current.next?.();
      };
      holdDelayTimer = window.setTimeout(() => {
        holdDelayTimer = null;
        if (activeHoldKey !== key) return;
        invoke();
        holdRepeatTimer = window.setInterval(() => {
          if (activeHoldKey !== key) return;
          invoke();
        }, HOLD_REPEAT_MS);
      }, HOLD_DELAY_MS);
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented) return;
      if (isEditableTarget(event.target) || isEditableTarget(document.activeElement)) {
        return;
      }

      const current = handlersRef.current;
      const hasModifier = event.ctrlKey || event.metaKey || event.altKey;

      switch (event.key) {
        case 'ArrowLeft':
          if (!hasModifier && current.prev) {
            event.preventDefault();
            if (event.repeat) return;
            current.prev();
            startHold('ArrowLeft');
          }
          break;
        case 'ArrowRight':
          if (!hasModifier && current.next) {
            event.preventDefault();
            if (event.repeat) return;
            current.next();
            startHold('ArrowRight');
          }
          break;
        case 'ArrowUp':
          if (!hasModifier && current.start) {
            event.preventDefault();
            current.start();
          }
          break;
        case 'ArrowDown':
          if (!hasModifier && current.end) {
            event.preventDefault();
            current.end();
          }
          break;
        case 'f':
        case 'F':
          if (!hasModifier && current.flip) {
            current.flip();
          }
          break;
        case ' ':
          if (!hasModifier && current.toggleEngine) {
            event.preventDefault();
            current.toggleEngine();
          }
          break;
        case 'z':
        case 'Z':
          if (!hasModifier && current.undo) {
            current.undo();
          }
          break;
        default:
          break;
      }
    };

    const handleKeyUp = (event: KeyboardEvent) => {
      if (event.key === activeHoldKey) {
        clearHold();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', clearHold);
    return () => {
      clearHold();
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', clearHold);
    };
  }, [enabled]);
}
