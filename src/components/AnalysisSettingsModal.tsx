import React, { useEffect } from 'react';
import { Cloud, Cpu, X } from 'lucide-react';
import type { EngineConfig } from '../types/chess';

export type ReviewPreset = 'quick' | 'standard' | 'deep';

export interface ReviewAnalysisSettings {
  preset: ReviewPreset;
  nodes: number;
  hashMb: number;
  useCloudEval: boolean;
}

export const REVIEW_PRESETS: Record<
  ReviewPreset,
  { label: string; nodes: number; shortNodes: string; secPerPly: number; hint: string }
> = {
  quick: {
    label: 'Quick',
    nodes: 100_000,
    shortNodes: '100k',
    secPerPly: 0.25,
    hint: 'Fastest — ideal for phones & quick checks',
  },
  standard: {
    label: 'Standard',
    nodes: 400_000,
    shortNodes: '400k',
    secPerPly: 0.65,
    hint: 'Balanced — consistent deterministic horizon',
  },
  deep: {
    label: 'Deep',
    nodes: 1_000_000,
    shortNodes: '1M',
    secPerPly: 1.5,
    hint: 'Highest accuracy — best on desktop',
  },
};

export const DEFAULT_REVIEW_SETTINGS: ReviewAnalysisSettings = {
  preset: 'standard',
  nodes: REVIEW_PRESETS.standard.nodes,
  hashMb: 32,
  useCloudEval: true,
};

export const HASH_OPTIONS = [16, 32, 64, 128, 256] as const;

export const REVIEW_SETTINGS_STORAGE_KEY = 'forkwise_review_settings_v1';

export function loadReviewSettings(): ReviewAnalysisSettings {
  try {
    const raw = localStorage.getItem(REVIEW_SETTINGS_STORAGE_KEY);
    if (!raw) return DEFAULT_REVIEW_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<ReviewAnalysisSettings>;
    const preset: ReviewPreset =
      parsed.preset === 'quick' || parsed.preset === 'standard' || parsed.preset === 'deep'
        ? parsed.preset
        : 'standard';
    const presetInfo = REVIEW_PRESETS[preset];
    const hashMb = HASH_OPTIONS.includes(parsed.hashMb as (typeof HASH_OPTIONS)[number])
      ? (parsed.hashMb as number)
      : DEFAULT_REVIEW_SETTINGS.hashMb;
    return {
      preset,
      nodes: typeof parsed.nodes === 'number' && parsed.nodes > 0 ? parsed.nodes : presetInfo.nodes,
      hashMb,
      useCloudEval: typeof parsed.useCloudEval === 'boolean' ? parsed.useCloudEval : true,
    };
  } catch {
    return DEFAULT_REVIEW_SETTINGS;
  }
}

export function saveReviewSettings(settings: ReviewAnalysisSettings): void {
  try {
    localStorage.setItem(REVIEW_SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

export function toReviewEngineConfig(
  base: EngineConfig,
  settings: ReviewAnalysisSettings
): EngineConfig {
  return {
    ...base,
    nodes: settings.nodes,
    hashMb: settings.hashMb,
    useCloudEval: settings.useCloudEval,
    reviewPreset: settings.preset,
    movetimeMs: 0,
  };
}

interface AnalysisSettingsModalProps {
  open: boolean;
  totalPlies: number;
  settings: ReviewAnalysisSettings;
  onChange: (next: ReviewAnalysisSettings) => void;
  onClose: () => void;
  onRunReview: (settings: ReviewAnalysisSettings) => void;
}

export const AnalysisSettingsModal: React.FC<AnalysisSettingsModalProps> = ({
  open,
  totalPlies,
  settings,
  onChange,
  onClose,
  onRunReview,
}) => {
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const presetInfo = REVIEW_PRESETS[settings.preset];
  const positions = Math.max(1, totalPlies + 1);
  const rawEstimateSec = Math.round(positions * presetInfo.secPerPly);
  const estSeconds = settings.useCloudEval
    ? Math.max(3, Math.round(rawEstimateSec * 0.72))
    : Math.max(4, rawEstimateSec);
  const estLabel =
    estSeconds >= 60
      ? `~${Math.floor(estSeconds / 60)}m ${estSeconds % 60}s`
      : `~${estSeconds}s`;

  const hashIndex = Math.max(
    0,
    HASH_OPTIONS.indexOf(settings.hashMb as (typeof HASH_OPTIONS)[number])
  );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ backgroundColor: 'rgba(0, 0, 0, 0.55)' }}
      onClick={onClose}
      role="presentation"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="fw-analysis-settings-title"
        className="w-full max-w-md rounded-2xl p-5 flex flex-col gap-4 shadow-2xl"
        style={{
          backgroundColor: 'var(--surface)',
          border: '1px solid var(--line)',
          color: 'var(--text)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-2">
          <div>
            <h2
              id="fw-analysis-settings-title"
              className="text-base font-bold m-0"
              style={{ color: 'var(--text)' }}
            >
              Analysis Settings
            </h2>
            <p className="text-xs m-0 mt-0.5" style={{ color: 'var(--muted)' }}>
              Deterministic <span className="font-mono">go nodes</span> horizon across devices
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close analysis settings"
            className="w-9 h-9 rounded-lg flex items-center justify-center cursor-pointer transition"
            style={{
              backgroundColor: 'var(--surface-raised)',
              color: 'var(--muted)',
              border: '1px solid var(--line)',
            }}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Mode Toggle: This Device vs Cloud Assist */}
        <div className="flex flex-col gap-1.5">
          <span className="text-[11px] font-semibold uppercase tracking-wide" style={{ color: 'var(--muted)' }}>
            Evaluation Source
          </span>
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => onChange({ ...settings, useCloudEval: false })}
              className="min-h-[44px] px-3 py-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition"
              style={{
                backgroundColor: !settings.useCloudEval ? 'var(--accent)' : 'var(--surface-raised)',
                color: !settings.useCloudEval ? 'var(--on-accent)' : 'var(--text)',
                border: `1px solid ${!settings.useCloudEval ? 'var(--accent)' : 'var(--line)'}`,
              }}
            >
              <Cpu className="w-3.5 h-3.5" aria-hidden="true" />
              This Device
            </button>
            <button
              type="button"
              onClick={() => onChange({ ...settings, useCloudEval: true })}
              className="min-h-[44px] px-3 py-2 rounded-xl text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition"
              style={{
                backgroundColor: settings.useCloudEval ? 'var(--accent)' : 'var(--surface-raised)',
                color: settings.useCloudEval ? 'var(--on-accent)' : 'var(--text)',
                border: `1px solid ${settings.useCloudEval ? 'var(--accent)' : 'var(--line)'}`,
              }}
            >
              <Cloud className="w-3.5 h-3.5" aria-hidden="true" />
              Cloud Assist
            </button>
          </div>
          <p className="text-[11px] m-0" style={{ color: 'var(--muted)' }}>
            {settings.useCloudEval
              ? 'Uses free Lichess Cloud Eval (depth 40–75) for known positions, then local Stockfish.'
              : 'Runs 100% locally in your browser with identical node budget on every move.'}
          </p>
        </div>

        {/* Quality Preset */}
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-semibold uppercase tracking-wide" style={{ color: 'var(--muted)' }}>
              Quality (Nodes per Position)
            </span>
            <span className="text-xs font-mono font-semibold tabular-nums" style={{ color: 'var(--accent)' }}>
              {presetInfo.nodes.toLocaleString()} nodes
            </span>
          </div>
          <div className="grid grid-cols-3 gap-2">
            {(['quick', 'standard', 'deep'] as ReviewPreset[]).map((key) => {
              const p = REVIEW_PRESETS[key];
              const active = settings.preset === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => onChange({ ...settings, preset: key, nodes: p.nodes })}
                  className="min-h-[44px] px-2.5 py-2 rounded-xl text-xs font-semibold flex flex-col items-center justify-center gap-0.5 cursor-pointer transition"
                  style={{
                    backgroundColor: active ? 'var(--accent)' : 'var(--surface-raised)',
                    color: active ? 'var(--on-accent)' : 'var(--text)',
                    border: `1px solid ${active ? 'var(--accent)' : 'var(--line)'}`,
                  }}
                >
                  <span>{p.label}</span>
                  <span
                    className="text-[10px] font-mono tabular-nums opacity-85"
                  >
                    {p.shortNodes}
                  </span>
                </button>
              );
            })}
          </div>
          <p className="text-[11px] m-0" style={{ color: 'var(--muted)' }}>
            {presetInfo.hint}
          </p>
        </div>

        {/* Hash Slider */}
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center justify-between">
            <label
              htmlFor="fw-review-hash-slider"
              className="text-[11px] font-semibold uppercase tracking-wide"
              style={{ color: 'var(--muted)' }}
            >
              Hash Memory
            </label>
            <span className="text-xs font-mono font-semibold tabular-nums" style={{ color: 'var(--text)' }}>
              {settings.hashMb} MB
            </span>
          </div>
          <input
            id="fw-review-hash-slider"
            type="range"
            min={0}
            max={HASH_OPTIONS.length - 1}
            step={1}
            value={hashIndex}
            onChange={(e) => {
              const nextHash = HASH_OPTIONS[Number(e.target.value)] ?? 32;
              onChange({ ...settings, hashMb: nextHash });
            }}
            className="w-full accent-[var(--accent)] cursor-pointer"
          />
          <div className="flex justify-between text-[10px] font-mono tabular-nums" style={{ color: 'var(--muted)' }}>
            {HASH_OPTIONS.map((mb) => (
              <span key={mb}>{mb}</span>
            ))}
          </div>
        </div>

        {/* Summary & CTA */}
        <div
          className="rounded-xl px-3 py-2.5 flex items-center justify-between text-xs"
          style={{
            backgroundColor: 'var(--surface-inset)',
            border: '1px solid var(--line)',
          }}
        >
          <span style={{ color: 'var(--muted)' }}>
            Estimated time ({positions} positions)
          </span>
          <span className="font-semibold tabular-nums" style={{ color: 'var(--text)' }}>
            {estLabel}
          </span>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] px-4 rounded-xl text-xs font-semibold cursor-pointer transition"
            style={{
              backgroundColor: 'var(--surface-raised)',
              color: 'var(--text)',
              border: '1px solid var(--line)',
            }}
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              onRunReview(settings);
              onClose();
            }}
            className="flex-1 min-h-[44px] px-4 rounded-xl text-sm font-bold cursor-pointer transition"
            style={{
              backgroundColor: 'var(--accent)',
              color: 'var(--on-accent)',
            }}
          >
            Run Review ({presetInfo.shortNodes})
          </button>
        </div>
      </div>
    </div>
  );
};
