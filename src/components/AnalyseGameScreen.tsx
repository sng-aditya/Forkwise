import React, { useRef, useState } from 'react';
import { ClipboardPaste, FileUp, Grid3X3, Image as ImageIcon, Sparkles, Upload } from 'lucide-react';
import type { SavedPositionRecord } from '../services/positionStore';
import type { BoardTheme, PieceTheme } from '../types/chess';
import { parseSinglePgnWithReason } from '../utils/pgnTools';
import { ImageToAnalysisScreen } from './ImageToAnalysisScreen';

interface AnalyseGameScreenProps {
  ownerId: string;
  boardTheme: BoardTheme;
  pieceTheme: PieceTheme;
  initialTab?: 'pgn' | 'image';
  incomingImageDataUrl?: string | null;
  onClearIncomingImage?: () => void;
  onImportPgnOrFen: (text: string) => boolean;
  onStartBlankBoard: () => void;
  onLoadSampleGame: () => void;
  onConfirmPosition: (record: SavedPositionRecord) => void;
}

export const AnalyseGameScreen: React.FC<AnalyseGameScreenProps> = ({
  ownerId,
  boardTheme,
  pieceTheme,
  initialTab = 'pgn',
  incomingImageDataUrl,
  onClearIncomingImage,
  onImportPgnOrFen,
  onStartBlankBoard,
  onLoadSampleGame,
  onConfirmPosition,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [tab, setTab] = useState<'pgn' | 'image'>(initialTab);
  const [pasteText, setPasteText] = useState('');
  const [error, setError] = useState('');

  React.useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  React.useEffect(() => {
    if (incomingImageDataUrl) setTab('image');
  }, [incomingImageDataUrl]);

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        const ok = onImportPgnOrFen(reader.result.trim());
        if (!ok) {
          setError('Could not parse the uploaded PGN file. Please check the file contents.');
        } else {
          setError('');
        }
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  };

  const handlePasteSubmit = () => {
    const trimmed = pasteText.trim();
    if (!trimmed) return;
    const ok = onImportPgnOrFen(trimmed);
    if (!ok) {
      const diag = parseSinglePgnWithReason(trimmed);
      setError(diag.error || 'Invalid PGN or FEN notation. Please verify and try again.');
    } else {
      setError('');
      setPasteText('');
    }
  };

  const handleClipboardPaste = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (!text.trim()) {
        setError('Your clipboard is empty. Copy a PGN or FEN first.');
        return;
      }
      setPasteText(text);
      setError('');
    } catch {
      setError('Clipboard access was blocked. Press Ctrl+V inside the text box instead.');
    }
  };

  return (
    <div className="max-w-[1160px] mx-auto px-4 py-6 flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-2xl font-bold text-white">Analyse</h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Import a PGN, set up a board, or scan a chessboard screenshot.
          </p>
        </div>

        <div className="flex items-center bg-slate-900 p-1 rounded-xl border border-white/10 gap-1">
          <button
            onClick={() => setTab('pgn')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition ${
              tab === 'pgn' ? 'bg-emerald-600 text-white shadow' : 'text-slate-300 hover:text-white'
            }`}
          >
            <Upload className="w-3.5 h-3.5" />
            PGN / Board
          </button>
          <button
            onClick={() => setTab('image')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition ${
              tab === 'image' ? 'bg-emerald-600 text-white shadow' : 'text-slate-300 hover:text-white'
            }`}
          >
            <ImageIcon className="w-3.5 h-3.5" />
            From Screenshot
          </button>
        </div>
      </div>

      {tab === 'image' ? (
        <ImageToAnalysisScreen
          ownerId={ownerId}
          boardTheme={boardTheme}
          pieceTheme={pieceTheme}
          incomingImageDataUrl={incomingImageDataUrl}
          onClearIncomingImage={onClearIncomingImage}
          onConfirmPosition={onConfirmPosition}
        />
      ) : (
        <>

      {/* Three prominent PRD options */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-slate-900/80 border border-white/10 rounded-2xl p-6 flex flex-col justify-between gap-4 hover:border-emerald-500/40 transition">
          <div>
            <div className="w-11 h-11 rounded-xl bg-emerald-500/15 text-emerald-400 flex items-center justify-center mb-3">
              <FileUp className="w-5 h-5" />
            </div>
            <h3 className="text-base font-bold text-white">1. Upload PGN File</h3>
            <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">
              Import a `.pgn` file exported from Chess.com, Lichess, or any chess software.
            </p>
          </div>
          <div>
            <input
              ref={fileInputRef}
              type="file"
              accept=".pgn,.txt"
              onChange={handleFileUpload}
              className="hidden"
            />
            <button
              onClick={() => fileInputRef.current?.click()}
              className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold cursor-pointer transition"
            >
              Choose PGN File
            </button>
          </div>
        </div>

        <div className="bg-slate-900/80 border border-white/10 rounded-2xl p-6 flex flex-col justify-between gap-4 hover:border-sky-500/40 transition">
          <div>
            <div className="w-11 h-11 rounded-xl bg-sky-500/15 text-sky-400 flex items-center justify-center mb-3">
              <Upload className="w-5 h-5" />
            </div>
            <h3 className="text-base font-bold text-white">2. Paste PGN or FEN</h3>
            <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">
              Paste complete game notation or a single FEN position directly below.
            </p>
          </div>
          <button
            onClick={onLoadSampleGame}
            className="w-full py-2.5 rounded-xl bg-sky-600/20 hover:bg-sky-600/35 border border-sky-500/30 text-sky-300 text-xs font-semibold flex items-center justify-center gap-1.5 cursor-pointer transition"
          >
            <Sparkles className="w-3.5 h-3.5" />
            Try Sample Opera Game
          </button>
        </div>

        <div className="bg-slate-900/80 border border-white/10 rounded-2xl p-6 flex flex-col justify-between gap-4 hover:border-amber-500/40 transition">
          <div>
            <div className="w-11 h-11 rounded-xl bg-amber-500/15 text-amber-400 flex items-center justify-center mb-3">
              <Grid3X3 className="w-5 h-5" />
            </div>
            <h3 className="text-base font-bold text-white">3. Analyse on Board</h3>
            <p className="text-xs text-slate-400 mt-1.5 leading-relaxed">
              Start from the initial position, play moves freely, and explore Stockfish lines.
            </p>
          </div>
          <button
            onClick={onStartBlankBoard}
            className="w-full py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 border border-white/10 text-white text-xs font-semibold cursor-pointer transition"
          >
            Open Interactive Board
          </button>
        </div>
      </div>

      {/* Paste box */}
      <div className="bg-slate-900/80 border border-white/10 rounded-2xl p-5 flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="text-sm font-bold text-white">Paste PGN Notation or FEN String</label>
          <button
            type="button"
            onClick={() => void handleClipboardPaste()}
            className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-white/10 text-slate-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition"
          >
            <ClipboardPaste className="w-3.5 h-3.5" />
            Paste from Clipboard
          </button>
        </div>
        <textarea
          value={pasteText}
          onChange={(e) => {
            setPasteText(e.target.value);
            if (error) setError('');
          }}
          rows={6}
          placeholder={`[Event "Casual Game"]\n1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 ...`}
          className="w-full bg-slate-950 border border-white/15 rounded-xl p-3 text-xs font-mono text-slate-200 focus:outline-none focus:border-emerald-500"
        />
        {error && <p className="text-xs text-red-400">{error}</p>}
        <div className="flex justify-end">
          <button
            onClick={handlePasteSubmit}
            disabled={!pasteText.trim()}
            className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-xs font-semibold cursor-pointer transition"
          >
            Open in Analysis Workspace →
          </button>
        </div>
      </div>
        </>
      )}
    </div>
  );
};
