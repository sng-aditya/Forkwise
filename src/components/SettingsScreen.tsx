import React, { useState } from 'react';
import { Cpu, Monitor, Moon, RotateCcw, Sliders, Sun } from 'lucide-react';
import type { AppScreen, BoardTheme, PieceTheme, SoundPack, ThemeMode, UserPreferences } from '../types/chess';
import {
  DEFAULT_CLASSIFICATION_RULES,
  DEFAULT_ENGINE_CONFIG,
} from '../types/chess';
import { PIECE_THEMES, ChessPiece } from '../utils/chessPieces';
import { SOUND_PACKS, previewSoundEvent, soundEngine, type SoundPreviewEvent } from '../utils/sound';
import { BOARD_THEMES } from './ChessBoard';
import { ConfirmDialog } from './ConfirmDialog';
import { Toast, type ToastMessage } from './Toast';

interface SettingsScreenProps {
  preferences: UserPreferences;
  onUpdatePreferences: (next: UserPreferences) => void;
  onNavigate?: (screen: AppScreen) => void;
}

export const SettingsScreen: React.FC<SettingsScreenProps> = ({
  preferences,
  onUpdatePreferences,
  onNavigate,
}) => {
  const { engineConfig, classificationRules } = preferences;
  const [section, setSection] = useState<'appearance' | 'engine' | 'rules'>('appearance');
  const [confirmReset, setConfirmReset] = useState<'appearance' | 'engine' | 'rules' | null>(null);
  const [inaccHint, setInaccHint] = useState<string | null>(null);
  const [mistakeHint, setMistakeHint] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastMessage | null>(null);

  const showToast = (message: string, tone: ToastMessage['tone'] = 'success') => {
    setToast({ id: Date.now(), message, tone });
  };

  const updateEngine = (patch: Partial<typeof engineConfig>) => {
    onUpdatePreferences({
      ...preferences,
      engineConfig: { ...engineConfig, ...patch },
    });
  };

  const updateRules = (patch: Partial<typeof classificationRules>) => {
    onUpdatePreferences({
      ...preferences,
      classificationRules: { ...classificationRules, ...patch },
    });
  };

  return (
    <div className="w-full min-w-0 max-w-[960px] mx-auto px-4 py-6 flex flex-col gap-5 overflow-x-hidden">
      <h1 className="text-xl font-bold text-white flex items-center gap-2">
        <Sliders className="w-5 h-5 text-emerald-400" aria-hidden="true" />
        Profile & Settings
      </h1>
      <div
        role="tablist"
        aria-label="Settings sections"
        className="fw-settings-tabs overflow-x-auto flex-nowrap sm:flex-wrap"
      >
        {([['appearance', 'Appearance'], ['engine', 'Engine'], ['rules', 'Rules']] as const).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={section === id}
            aria-pressed={section === id}
            className="shrink-0 whitespace-nowrap"
            onClick={() => setSection(id)}
          >
            {label}
          </button>
        ))}
      </div>

      {/* Board & Appearance */}
      {section === 'appearance' && <div className="w-full min-w-0 bg-slate-900/80 border border-white/10 rounded-2xl p-4 sm:p-5 flex flex-col gap-4">
        <div className="flex flex-col gap-2 pb-3 border-b border-white/10">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-white">Theme</h3>
              <span className="text-[11px] text-slate-400">
                Follow your device setting or choose light or dark mode.
              </span>
            </div>
          </div>
          <div
            role="radiogroup"
            aria-label="Theme mode"
            className="grid grid-cols-3 gap-2 max-w-sm"
          >
            {(
              [
                ['system', 'System', Monitor],
                ['light', 'Light', Sun],
                ['dark', 'Dark', Moon],
              ] as Array<[ThemeMode, string, React.ComponentType<{ className?: string }>]>
            ).map(([mode, label, Icon]) => {
              const active = preferences.themeMode === mode;
              return (
                <button
                  key={mode}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => onUpdatePreferences({ ...preferences, themeMode: mode })}
                  className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition ${
                    active
                      ? 'bg-emerald-600 text-white border-emerald-500'
                      : 'bg-slate-950/60 border-white/10 text-slate-300 hover:bg-slate-800'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                  {label}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-white">Board, Pieces & Audio</h3>
            <span className="text-[11px] text-slate-400">
              {BOARD_THEMES[preferences.boardTheme].name} · {PIECE_THEMES[preferences.pieceTheme].name}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setConfirmReset('appearance')}
            className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-white/10 text-xs font-semibold text-slate-200 flex items-center gap-1.5 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            Reset to Default
          </button>
        </div>

        {/* Live 4x4 preview so users immediately see board theme + piece style */}
        <div className="flex items-center justify-center sm:justify-start gap-4 bg-slate-950/60 border border-white/10 rounded-xl p-3">
          <div className="grid grid-cols-4 grid-rows-4 w-36 h-36 rounded-lg overflow-hidden ring-1 ring-white/15 shrink-0 shadow-md">
            {([
              ['rb', 'nb', 'qb', 'kb'],
              ['pb', 'pb', null, 'pb'],
              [null, null, 'pw', null],
              ['rw', 'nw', 'qw', 'kw'],
            ] as const).map((row, r) =>
              row.map((cell, c) => {
                const isLight = (r + c) % 2 === 0;
                const colors = BOARD_THEMES[preferences.boardTheme];
                return (
                  <div
                    key={`${r}-${c}`}
                    style={{ backgroundColor: isLight ? colors.light : colors.dark }}
                    className="flex items-center justify-center"
                  >
                    {cell && (
                      <div className="w-[86%] h-[86%]">
                        <ChessPiece
                          type={cell[0] as 'p' | 'n' | 'b' | 'r' | 'q' | 'k'}
                          color={cell[1] as 'w' | 'b'}
                          theme={preferences.pieceTheme}
                        />
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
          <div className="text-xs text-slate-300 flex flex-col gap-1">
            <div className="font-semibold text-white">Live Preview</div>
            <p className="text-[11px] text-slate-400">
              Updates instantly when you change board theme or piece style.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <label className="flex flex-col gap-1.5 min-w-0">
            <span className="text-slate-400">Board Theme</span>
            <select
              value={preferences.boardTheme}
              onChange={(e) =>
                onUpdatePreferences({ ...preferences, boardTheme: e.target.value as BoardTheme })
              }
              className="w-full min-w-0 bg-slate-950 border border-white/15 rounded-lg px-3 py-2 text-white"
            >
              {Object.entries(BOARD_THEMES).map(([k, v]) => (
                <option key={k} value={k}>
                  {v.name}
                </option>
              ))}
            </select>
          </label>

          <label className="flex flex-col gap-1.5 min-w-0">
            <span className="text-slate-400">Piece Style</span>
            <select
              value={preferences.pieceTheme}
              onChange={(e) =>
                onUpdatePreferences({ ...preferences, pieceTheme: e.target.value as PieceTheme })
              }
              className="w-full min-w-0 bg-slate-950 border border-white/15 rounded-lg px-3 py-2 text-white"
            >
              {Object.entries(PIECE_THEMES).map(([k, v]) => (
                <option key={k} value={k}>
                  {v.name}
                </option>
              ))}
            </select>
          </label>

          <label className="flex flex-col gap-1.5 min-w-0">
            <span className="text-slate-400">Default Orientation</span>
            <select
              value={preferences.defaultOrientation}
              onChange={(e) =>
                onUpdatePreferences({
                  ...preferences,
                  defaultOrientation: e.target.value as 'w' | 'b',
                })
              }
              className="w-full min-w-0 bg-slate-950 border border-white/15 rounded-lg px-3 py-2 text-white"
            >
              <option value="w">White at Bottom</option>
              <option value="b">Black at Bottom</option>
            </select>
          </label>

          <label className="flex flex-col gap-1.5 min-w-0">
            <span className="text-slate-400">Sound Pack</span>
            <div className="flex gap-2 min-w-0">
              <select
                value={preferences.soundPack || 'classic'}
                onChange={(e) => {
                  const nextPack = e.target.value as SoundPack;
                  soundEngine.pack = nextPack;
                  soundEngine.playCapture();
                  onUpdatePreferences({ ...preferences, soundPack: nextPack });
                }}
                className="flex-1 min-w-0 w-full bg-slate-950 border border-white/15 rounded-lg px-3 py-2 text-white"
              >
                {Object.entries(SOUND_PACKS).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v.name}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() => {
                  soundEngine.pack = preferences.soundPack || 'classic';
                  soundEngine.playCapture();
                }}
                className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-white/10 text-xs font-semibold text-white cursor-pointer shrink-0"
              >
                Test
              </button>
            </div>
          </label>

          <label className="flex items-center gap-2.5 pt-5 cursor-pointer">
            <input
              type="checkbox"
              checked={preferences.soundEnabled}
              onChange={(e) =>
                onUpdatePreferences({ ...preferences, soundEnabled: e.target.checked })
              }
              className="accent-emerald-500 w-4 h-4"
            />
            <span className="text-slate-200 font-medium">Enable Sound Effects</span>
          </label>

          <div className="sm:col-span-2 flex flex-col gap-1.5 min-w-0 pt-1">
            <span className="text-slate-400">Sound Preview</span>
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  ['move', 'Move'],
                  ['capture', 'Capture'],
                  ['castle', 'Castle'],
                  ['check', 'Check'],
                  ['end', 'End'],
                  ['low-time', 'Low Time'],
                ] as Array<[SoundPreviewEvent, string]>
              ).map(([event, label]) => (
                <button
                  key={event}
                  type="button"
                  onClick={() => {
                    soundEngine.enabled = preferences.soundEnabled;
                    soundEngine.pack = preferences.soundPack || 'classic';
                    previewSoundEvent(event);
                  }}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-white/10 text-[11px] font-semibold text-slate-200 hover:text-white cursor-pointer transition shrink-0"
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>}

      {/* Stockfish Engine Configuration */}
      {section === 'engine' && <div className="bg-slate-900/80 border border-white/10 rounded-2xl p-5 flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <Cpu className="w-4 h-4 text-sky-400" />
            Stockfish WASM Engine Settings
          </h3>
          <button
            type="button"
            onClick={() => setConfirmReset('engine')}
            className="text-xs text-slate-400 hover:text-white flex items-center gap-1 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            Reset Defaults
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
          <label className="flex flex-col gap-1.5">
            <span className="text-slate-300">
              Analysis Depth: <strong className="text-emerald-400">{engineConfig.depth}</strong>
            </span>
            <input
              type="range"
              min={8}
              max={22}
              value={engineConfig.depth}
              onChange={(e) => updateEngine({ depth: Number(e.target.value) })}
              className="accent-emerald-500 cursor-pointer"
            />
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="text-slate-300">
              Candidate Lines (MultiPV):{' '}
              <strong className="text-sky-400">{engineConfig.multiPv}</strong>
            </span>
            <input
              type="range"
              min={1}
              max={5}
              value={engineConfig.multiPv}
              onChange={(e) => updateEngine({ multiPv: Number(e.target.value) })}
              className="accent-sky-500 cursor-pointer"
            />
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="text-slate-300">
              Time Limit per Move (ms, 0 = use Depth):{' '}
              <strong className="text-amber-300">{engineConfig.movetimeMs} ms</strong>
            </span>
            <input
              type="range"
              min={0}
              max={3000}
              step={100}
              value={engineConfig.movetimeMs}
              onChange={(e) => updateEngine({ movetimeMs: Number(e.target.value) })}
              className="accent-amber-500 cursor-pointer"
            />
          </label>

          <label className="flex flex-col gap-1.5">
            <span className="text-slate-300">
              Hash Table Size: <strong className="text-slate-200">{engineConfig.hashMb} MB</strong>
            </span>
            <input
              type="range"
              min={8}
              max={64}
              step={8}
              value={engineConfig.hashMb}
              onChange={(e) => updateEngine({ hashMb: Number(e.target.value) })}
              className="accent-slate-400 cursor-pointer"
            />
          </label>
        </div>
      </div>}

      {/* Configurable Classification Rules */}
      {section === 'rules' && (() => {
        const defaultInacc = DEFAULT_CLASSIFICATION_RULES.inaccuracyMaxLoss;
        const defaultMistake = DEFAULT_CLASSIFICATION_RULES.mistakeMaxLoss;
        const isLichessDefault =
          Math.abs(classificationRules.inaccuracyMaxLoss - defaultInacc) < 1e-6 &&
          Math.abs(classificationRules.mistakeMaxLoss - defaultMistake) < 1e-6;
        const blunderThreshold = Number(
          (classificationRules.mistakeMaxLoss + 0.1).toFixed(2)
        );

        return (
          <div className="bg-slate-900/80 border border-white/10 rounded-2xl p-5 flex flex-col gap-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-col gap-1">
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-bold text-white">Classification Rules Engine</h3>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide border ${
                      isLichessDefault
                        ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                        : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                    }`}
                  >
                    {isLichessDefault ? 'Lichess Defaults' : 'Custom Mode'}
                  </span>
                </div>
                <p className="text-[11px] text-slate-400">
                  Winning Chances loss (ΔWC) thresholds on the 0.00 to 1.00 scale. Persists automatically and applies to full-game analysis.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setConfirmReset('rules')}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-white/10 text-xs font-semibold text-slate-200 flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                Reset to Lichess Defaults
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
              <label className="flex flex-col gap-1 bg-slate-950/50 border border-white/10 rounded-xl p-3">
                <span className="text-slate-300 font-semibold">Inaccuracy (?!) Min ΔWC</span>
                <input
                  type="number"
                  step="0.01"
                  min="0.02"
                  max="0.40"
                  aria-describedby={inaccHint ? 'inacc-clamp-hint' : undefined}
                  value={classificationRules.inaccuracyMaxLoss}
                  onChange={(e) => {
                    const nextInacc = Number(e.target.value);
                    if (!Number.isFinite(nextInacc)) {
                      setInaccHint('Enter a valid number between 0.02 and 0.40.');
                      return;
                    }
                    const clamped = Math.max(0.02, Math.min(0.4, nextInacc));
                    const nextMistake =
                      classificationRules.mistakeMaxLoss <= clamped
                        ? Number(Math.min(0.6, clamped + 0.05).toFixed(2))
                        : classificationRules.mistakeMaxLoss;
                    if (clamped !== nextInacc) {
                      setInaccHint(`Clamped to ${clamped.toFixed(2)} (allowed range: 0.02–0.40).`);
                    } else if (nextMistake !== classificationRules.mistakeMaxLoss) {
                      setInaccHint(`Mistake threshold adjusted to ${nextMistake.toFixed(2)} to stay above Inaccuracy.`);
                    } else {
                      setInaccHint(null);
                    }
                    updateRules({
                      inaccuracyMaxLoss: clamped,
                      mistakeMaxLoss: nextMistake,
                    });
                  }}
                  className="bg-slate-950 border border-white/15 rounded-lg px-2.5 py-1.5 text-white font-mono"
                />
                {inaccHint && (
                  <span id="inacc-clamp-hint" role="alert" className="text-[11px] text-amber-300 font-medium">
                    {inaccHint}
                  </span>
                )}
                <span className="text-[10px] text-slate-500">Default: {defaultInacc.toFixed(2)} (10%)</span>
              </label>

              <label className="flex flex-col gap-1 bg-slate-950/50 border border-white/10 rounded-xl p-3">
                <span className="text-slate-300 font-semibold">Mistake (?) Min ΔWC</span>
                <input
                  type="number"
                  step="0.01"
                  min="0.05"
                  max="0.60"
                  aria-describedby={mistakeHint ? 'mistake-clamp-hint' : undefined}
                  value={classificationRules.mistakeMaxLoss}
                  onChange={(e) => {
                    const nextMistake = Number(e.target.value);
                    if (!Number.isFinite(nextMistake)) {
                      setMistakeHint('Enter a valid number between 0.05 and 0.60.');
                      return;
                    }
                    const minAllowed = Number(Math.max(0.05, classificationRules.inaccuracyMaxLoss + 0.01).toFixed(2));
                    const clamped = Math.max(minAllowed, Math.min(0.6, nextMistake));
                    if (clamped !== nextMistake) {
                      setMistakeHint(`Clamped to ${clamped.toFixed(2)} (allowed range: ${minAllowed.toFixed(2)}–0.60).`);
                    } else {
                      setMistakeHint(null);
                    }
                    updateRules({ mistakeMaxLoss: clamped });
                  }}
                  className="bg-slate-950 border border-white/15 rounded-lg px-2.5 py-1.5 text-white font-mono"
                />
                {mistakeHint && (
                  <span id="mistake-clamp-hint" role="alert" className="text-[11px] text-amber-300 font-medium">
                    {mistakeHint}
                  </span>
                )}
                <span className="text-[10px] text-slate-500">Default: {defaultMistake.toFixed(2)} (20%)</span>
              </label>

              <div className="flex flex-col gap-1 bg-slate-950/50 border border-white/10 rounded-xl p-3">
                <span className="text-slate-300 font-semibold">Blunder (??) Min ΔWC</span>
                <div className="bg-slate-900/80 border border-white/10 rounded-lg px-2.5 py-1.5 text-rose-300 font-mono">
                  {blunderThreshold.toFixed(2)}
                </div>
                <span className="text-[10px] text-slate-500">
                  Derived: Mistake + 0.10 (Lichess default: 0.30)
                </span>
              </div>
            </div>
          </div>
        );
      })()}

      {/* About & Privacy inside Profile (since footer is hidden on mobile/PWA) */}
      {onNavigate && (
        <div className="bg-slate-900/80 border border-white/10 rounded-2xl p-4 flex flex-col gap-2">
          <button
            type="button"
            onClick={() => onNavigate('about')}
            className="w-full py-2.5 px-3 rounded-xl bg-slate-950/60 hover:bg-slate-800 border border-white/5 text-left text-xs font-semibold text-slate-200 cursor-pointer transition"
          >
            About Us
          </button>
          <button
            type="button"
            onClick={() => onNavigate('privacy')}
            className="w-full py-2.5 px-3 rounded-xl bg-slate-950/60 hover:bg-slate-800 border border-white/5 text-left text-xs font-semibold text-slate-200 cursor-pointer transition"
          >
            Privacy Policy
          </button>
        </div>
      )}
      <ConfirmDialog
        open={confirmReset !== null}
        title={
          confirmReset === 'appearance'
            ? 'Reset appearance to defaults?'
            : confirmReset === 'engine'
            ? 'Reset engine settings?'
            : 'Reset classification rules?'
        }
        description={
          confirmReset === 'appearance'
            ? 'This restores board theme, piece style, sound pack, and default orientation.'
            : confirmReset === 'engine'
            ? 'This restores Stockfish depth, MultiPV, move time, and hash size to defaults.'
            : 'This restores all winning-chances (ΔWC) thresholds to Lichess defaults.'
        }
        confirmLabel="Reset Defaults"
        cancelLabel="Cancel"
        variant="destructive"
        onCancel={() => setConfirmReset(null)}
        onConfirm={() => {
          const target = confirmReset;
          setConfirmReset(null);
          if (target === 'appearance') {
            soundEngine.pack = 'classic';
            onUpdatePreferences({
              ...preferences,
              boardTheme: 'classic',
              pieceTheme: 'cburnett',
              soundPack: 'classic',
              soundEnabled: true,
              defaultOrientation: 'w',
            });
            showToast('Appearance reset to defaults.');
          } else if (target === 'engine') {
            updateEngine(DEFAULT_ENGINE_CONFIG);
            showToast('Engine settings reset to defaults.');
          } else if (target === 'rules') {
            setInaccHint(null);
            setMistakeHint(null);
            updateRules(DEFAULT_CLASSIFICATION_RULES);
            showToast('Classification rules reset to Lichess defaults.');
          }
        }}
      />
      <Toast toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
};
