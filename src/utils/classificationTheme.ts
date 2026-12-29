import type { MoveClassification } from '../types/chess';

export interface ClassificationMeta {
  label: string;
  symbol: string;
  /** Theme-aware foreground color CSS expression (>=4.5:1 on surface in both dark & light modes) */
  fgVar: string;
  /** Theme-aware badge background CSS expression */
  bgVar: string;
  /** Theme-aware badge text color on top of bgVar (>=4.5:1 contrast) */
  onBgVar: string;
  /** Soft translucent badge/row surface */
  softVar: string;
  /** Stroke/dot CSS expression for charts and SVG markers */
  strokeVar: string;
}

export const CLASSIFICATION_THEME: Record<MoveClassification, ClassificationMeta> = {
  brilliant: {
    label: 'Brilliant',
    symbol: '!!',
    fgVar: 'var(--cls-best-fg)',
    bgVar: 'var(--cls-best-bg)',
    onBgVar: 'var(--cls-best-on)',
    softVar: 'var(--cls-best-soft)',
    strokeVar: 'var(--cls-best-bg)',
  },
  great: {
    label: 'Great',
    symbol: '!',
    fgVar: 'var(--cls-inaccuracy-fg)',
    bgVar: 'var(--cls-inaccuracy-bg)',
    onBgVar: 'var(--cls-inaccuracy-on)',
    softVar: 'var(--cls-inaccuracy-soft)',
    strokeVar: 'var(--cls-inaccuracy-bg)',
  },
  best: {
    label: 'Best',
    symbol: '★',
    fgVar: 'var(--cls-best-fg)',
    bgVar: 'var(--cls-best-bg)',
    onBgVar: 'var(--cls-best-on)',
    softVar: 'var(--cls-best-soft)',
    strokeVar: 'var(--cls-best-bg)',
  },
  excellent: {
    label: 'Excellent',
    symbol: '✓',
    fgVar: 'var(--cls-best-fg)',
    bgVar: 'var(--cls-best-bg)',
    onBgVar: 'var(--cls-best-on)',
    softVar: 'var(--cls-best-soft)',
    strokeVar: 'var(--cls-best-bg)',
  },
  good: {
    label: 'Good',
    symbol: '✓',
    fgVar: 'var(--cls-best-fg)',
    bgVar: 'var(--cls-best-bg)',
    onBgVar: 'var(--cls-best-on)',
    softVar: 'var(--cls-best-soft)',
    strokeVar: 'var(--cls-best-bg)',
  },
  book: {
    label: 'Book',
    symbol: 'B',
    fgVar: 'var(--cls-book-fg)',
    bgVar: 'var(--cls-book-bg)',
    onBgVar: 'var(--cls-book-on)',
    softVar: 'var(--cls-book-soft)',
    strokeVar: 'var(--cls-book-bg)',
  },
  inaccuracy: {
    label: 'Inaccuracy',
    symbol: '?!',
    fgVar: 'var(--cls-inaccuracy-fg)',
    bgVar: 'var(--cls-inaccuracy-bg)',
    onBgVar: 'var(--cls-inaccuracy-on)',
    softVar: 'var(--cls-inaccuracy-soft)',
    strokeVar: 'var(--cls-inaccuracy-bg)',
  },
  mistake: {
    label: 'Mistake',
    symbol: '?',
    fgVar: 'var(--cls-mistake-fg)',
    bgVar: 'var(--cls-mistake-bg)',
    onBgVar: 'var(--cls-mistake-on)',
    softVar: 'var(--cls-mistake-soft)',
    strokeVar: 'var(--cls-mistake-bg)',
  },
  miss: {
    label: 'Miss',
    symbol: '✕',
    fgVar: 'var(--cls-blunder-fg)',
    bgVar: 'var(--cls-blunder-bg)',
    onBgVar: 'var(--cls-blunder-on)',
    softVar: 'var(--cls-blunder-soft)',
    strokeVar: 'var(--cls-blunder-bg)',
  },
  blunder: {
    label: 'Blunder',
    symbol: '??',
    fgVar: 'var(--cls-blunder-fg)',
    bgVar: 'var(--cls-blunder-bg)',
    onBgVar: 'var(--cls-blunder-on)',
    softVar: 'var(--cls-blunder-soft)',
    strokeVar: 'var(--cls-blunder-bg)',
  },
};

export function getClassificationMeta(cls: MoveClassification): ClassificationMeta {
  return CLASSIFICATION_THEME[cls];
}
