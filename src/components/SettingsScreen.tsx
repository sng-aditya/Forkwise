import React, { useState } from 'react';
import { Cpu, RotateCcw, Sliders } from 'lucide-react';
import type { AppScreen, BoardTheme, PieceTheme, SoundPack, UserPreferences } from '../types/chess';
import {
  DEFAULT_CLASSIFICATION_RULES,
  DEFAULT_ENGINE_CONFIG,
} from '../types/chess';
import { PIECE_THEMES, ChessPiece } from '../utils/chessPieces';
import { SOUND_PACKS, soundEngine } from '../utils/sound';
import { BOARD_THEMES } from './ChessBoard';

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
      <h2 className="text-xl font-bold text-white flex items-center gap-2">
        <Sliders className="w-5 h-5 text-emerald-400" />
        Profile & Settings
      </h2>
      <div className="fw-settings-tabs overflow-x-auto flex-nowrap sm:flex-wrap" aria-label="Settings sections">
        {([['appearance', 'Appearance'], ['engine', 'Engine'], ['rules', 'Rules']] as const).map(([id, label]) =>
          <button key={id} className="shrink-0 whitespace-nowrap" aria-pressed={section === id} onClick={() => setSection(id)}>{label}</button>
        )}
      </div>

      {/* Board & Appearance */}
      {section === 'appearance' && <div className="w-full min-w-0 bg-slate-900/80 border border-white/10 rounded-2xl p-4 sm:p-5 flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-bold text-white">Board, Pieces & Audio</h3>
            <span className="text-[11px] text-slate-400">
              {BOARD_THEMES[preferences.boardTheme].name} · {PIECE_THEMES[preferences.pieceTheme].name}
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              soundEngine.pack = 'classic';
              onUpdatePreferences({
                ...preferences,
                boardTheme: 'classic',
                pieceTheme: 'cburnett',
                soundPack: 'classic',
                soundEnabled: true,
                defaultOrientation: 'w',
              });
            }}
            className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-white/10 text-xs font-semibold text-slate-200 flex items-center gap-1.5 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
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
            onClick={() => updateEngine(DEFAULT_ENGINE_CONFIG)}
            className="text-xs text-slate-400 hover:text-white flex items-center gap-1 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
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
      {section === 'rules' && <div className="bg-slate-900/80 border border-white/10 rounded-2xl p-5 flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-sm font-bold text-white">Classification Rules Engine</h3>
            <p className="text-[11px] text-slate-400">
              Expected Points Lost thresholds (0.00 to 1.00). Configurable, never hardcoded.
            </p>
          </div>
          <button
            onClick={() => updateRules(DEFAULT_CLASSIFICATION_RULES)}
            className="text-xs text-slate-400 hover:text-white flex items-center gap-1 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset Defaults
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
          <label className="flex flex-col gap-1">
            <span className="text-slate-400">Excellent Max Loss</span>
            <input
              type="number"
              step="0.005"
              min="0.005"
              max="0.1"
              value={classificationRules.excellentMaxLoss}
              onChange={(e) => updateRules({ excellentMaxLoss: Number(e.target.value) })}
              className="bg-slate-950 border border-white/15 rounded-lg px-2.5 py-1.5 text-white font-mono"
            />
          </label>

          <label className="flex flex-col gap-1">
            <span className="text-slate-400">Good Max Loss</span>
            <input
              type="number"
              step="0.01"
              min="0.01"
              max="0.15"
              value={classificationRules.goodMaxLoss}
              onChange={(e) => updateRules({ goodMaxLoss: Number(e.target.value) })}
              className="bg-slate-950 border border-white/15 rounded-lg px-2.5 py-1.5 text-white font-mono"
            />
          </label>

          <label className="flex flex-col gap-1">
            <span className="text-slate-400">Inaccuracy Max Loss</span>
            <input
              type="number"
              step="0.01"
              min="0.02"
              max="0.25"
              value={classificationRules.inaccuracyMaxLoss}
              onChange={(e) => updateRules({ inaccuracyMaxLoss: Number(e.target.value) })}
              className="bg-slate-950 border border-white/15 rounded-lg px-2.5 py-1.5 text-white font-mono"
            />
          </label>

          <label className="flex flex-col gap-1">
            <span className="text-slate-400">Mistake Max Loss</span>
            <input
              type="number"
              step="0.02"
              min="0.05"
              max="0.4"
              value={classificationRules.mistakeMaxLoss}
              onChange={(e) => updateRules({ mistakeMaxLoss: Number(e.target.value) })}
              className="bg-slate-950 border border-white/15 rounded-lg px-2.5 py-1.5 text-white font-mono"
            />
          </label>
        </div>
      </div>}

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
    </div>
  );
};
