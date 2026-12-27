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

function isEditableTarget(target: EventTarget | null): boolean {
  if (!target || !(target instanceof Element)) return false;
  if (target.closest(EDITABLE_SELECTOR)) return true;
  if (target instanceof HTMLElement && target.isContentEditable) return true;
  return false;
}

/**
 * Reusable keyboard shortcut hook for chess boards & analysis views.
 * - ArrowLeft / ArrowRight: prev / next move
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
            current.prev();
          }
          break;
        case 'ArrowRight':
          if (!hasModifier && current.next) {
            event.preventDefault();
            current.next();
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

    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [enabled]);
}
