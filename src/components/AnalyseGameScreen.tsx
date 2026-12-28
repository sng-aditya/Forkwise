import React, { useRef, useState } from 'react';
import { ClipboardPaste, FileUp, Grid3X3, Image as ImageIcon, Microscope, Sparkles, Upload } from 'lucide-react';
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

  const MAX_PGN_FILE_BYTES = 2 * 1024 * 1024;

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > MAX_PGN_FILE_BYTES) {
      setError('File is too large (max 2 MB). Please upload a smaller PGN or text file.');
      e.target.value = '';
      return;
    }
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
    reader.onerror = () => {
      setError('Could not read the uploaded file. Please try again.');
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
          <h1 className="text-2xl font-bold" style={{ color: 'var(--text)' }}>
            Analyse
          </h1>
          <p className="text-xs mt-0.5" style={{ color: 'var(--muted)' }}>
            Import a PGN, set up a board, or scan a chessboard screenshot.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div
            role="tablist"
            aria-label="Analysis input method"
            className="flex items-center p-1 rounded-xl border gap-1"
            style={{ backgroundColor: 'var(--surface-inset)', borderColor: 'var(--line)' }}
          >
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'pgn'}
              onClick={() => setTab('pgn')}
              className="px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors"
              style={
                tab === 'pgn'
                  ? { backgroundColor: 'var(--accent)', color: 'var(--on-accent)' }
                  : { color: 'var(--muted)' }
              }
            >
              <Upload className="w-3.5 h-3.5" />
              PGN / Board
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'image'}
              onClick={() => setTab('image')}
              className="px-3.5 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors"
              style={
                tab === 'image'
                  ? { backgroundColor: 'var(--accent)', color: 'var(--on-accent)' }
                  : { color: 'var(--muted)' }
              }
            >
              <ImageIcon className="w-3.5 h-3.5" />
              From Screenshot
            </button>
          </div>
          <button
            type="button"
            onClick={onStartBlankBoard}
            className="px-3.5 py-2 rounded-xl border text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors"
            style={{
              backgroundColor: 'var(--warn-soft)',
              borderColor: 'var(--warn)',
              color: 'var(--warn)',
            }}
          >
            <Microscope className="w-3.5 h-3.5" />
            Open Board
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
      {/* Paste box on top */}
      <div
        className="border rounded-2xl p-5 flex flex-col gap-3"
        style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--line)' }}
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label
            htmlFor="analyse-pgn-input"
            className="text-sm font-bold"
            style={{ color: 'var(--text)' }}
          >
            Paste PGN Notation or FEN String
          </label>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onLoadSampleGame}
              className="px-3 py-1.5 rounded-lg border text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors"
              style={{
                backgroundColor: 'var(--accent-soft)',
                borderColor: 'var(--accent)',
                color: 'var(--accent)',
              }}
            >
              <Sparkles className="w-3.5 h-3.5" />
              Sample Game
            </button>
            <button
              type="button"
              onClick={() => void handleClipboardPaste()}
              className="px-3 py-1.5 rounded-lg border text-xs font-semibold flex items-center gap-1.5 cursor-pointer transition-colors"
              style={{
                backgroundColor: 'var(--surface-raised)',
                borderColor: 'var(--line)',
                color: 'var(--text)',
              }}
            >
              <ClipboardPaste className="w-3.5 h-3.5" />
              Paste
            </button>
          </div>
        </div>
        <textarea
          id="analyse-pgn-input"
          value={pasteText}
          onChange={(e) => {
            setPasteText(e.target.value);
            if (error) setError('');
          }}
          rows={5}
          placeholder={`[Event "Game"]\n1. e4 e5 2. Nf3 Nc6 ...`}
          className="w-full border rounded-xl p-3 text-xs font-mono focus:outline-none focus:ring-1"
          style={{
            backgroundColor: 'var(--surface-inset)',
            borderColor: 'var(--line)',
            color: 'var(--text)',
          }}
        />
        {error && (
          <p role="alert" className="text-xs font-medium" style={{ color: 'var(--danger)' }}>
            {error}
          </p>
        )}
        <div className="flex justify-end">
          <button
            type="button"
            onClick={handlePasteSubmit}
            disabled={!pasteText.trim()}
            className="px-5 py-2.5 rounded-xl disabled:opacity-40 text-xs font-semibold cursor-pointer transition-opacity"
            style={{ backgroundColor: 'var(--accent)', color: 'var(--on-accent)' }}
          >
            Analyse →
          </button>
        </div>
      </div>

      {/* Two clean secondary options: Analyse on Board then Upload PGN File */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <button
          type="button"
          onClick={onStartBlankBoard}
          className="border rounded-2xl p-5 flex items-center gap-4 text-left transition-colors cursor-pointer"
          style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--line)' }}
        >
          <div
            className="w-11 h-11 rounded-xl flex items-center justify-center shrink-0"
            style={{ backgroundColor: 'var(--warn-soft)', color: 'var(--warn)' }}
          >
            <Grid3X3 className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold" style={{ color: 'var(--text)' }}>
              Analyse on Board
            </h2>
            <p className="text-xs mt-0.5" style={{ color: 'var(--muted)' }}>
              Start from a fresh interactive board.
            </p>
          </div>
        </button>

        <div
          className="border rounded-2xl p-5 flex items-center justify-between gap-4 transition-colors"
          style={{ backgroundColor: 'var(--surface)', borderColor: 'var(--line)' }}
        >
          <div className="flex items-center gap-4 min-w-0">
            <div
              className="w-11 h-11 rounded-xl flex items-center justify-center shrink-0"
              style={{ backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' }}
            >
              <FileUp className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base font-bold" style={{ color: 'var(--text)' }}>
                Upload PGN File
              </h2>
              <p className="text-xs mt-0.5" style={{ color: 'var(--muted)' }}>
                .pgn or .txt file (max 2 MB)
              </p>
            </div>
          </div>
          <input
            ref={fileInputRef}
            type="file"
            accept=".pgn,.txt"
            onChange={handleFileUpload}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="px-4 py-2 rounded-xl text-xs font-semibold cursor-pointer transition-opacity shrink-0"
            style={{ backgroundColor: 'var(--accent)', color: 'var(--on-accent)' }}
          >
            Upload
          </button>
        </div>
      </div>
        </>
      )}
    </div>
  );
};
