import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  Check,
  CheckCircle2,
  Clipboard,
  Copy,
  Eraser,
  Image as ImageIcon,
  Link2,
  Loader2,
  RotateCw,
  Trash2,
  Upload,
} from 'lucide-react';
import {
  recogniseChessboardFromImage,
  validateChessPosition,
  warmUpLocalRecognizer,
  type RecognitionProgress,
  type RecognitionResult,
} from '../services/positionRecognition';
import {
  buildShareablePositionUrl,
  deleteSharedPosition,
  loadAllPositions,
  saveSharedPosition,
  type PositionVisibility,
  type SavedPositionRecord,
} from '../services/positionStore';
import type { BoardTheme, PieceTheme } from '../types/chess';
import { ChessPiece } from '../utils/chessPieces';
import { BOARD_THEMES } from './ChessBoard';

type PieceCode = 'P' | 'N' | 'B' | 'R' | 'Q' | 'K' | 'p' | 'n' | 'b' | 'r' | 'q' | 'k';

const WHITE_PIECES: PieceCode[] = ['K', 'Q', 'R', 'B', 'N', 'P'];
const BLACK_PIECES: PieceCode[] = ['k', 'q', 'r', 'b', 'n', 'p'];
const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
const RANKS = ['8', '7', '6', '5', '4', '3', '2', '1'];

function placementToGrid(placement: string): (PieceCode | null)[][] {
  const ranks = placement.split('/');
  const grid: (PieceCode | null)[][] = [];
  for (let r = 0; r < 8; r++) {
    const row: (PieceCode | null)[] = [];
    const rankStr = ranks[r] || '8';
    for (const ch of rankStr) {
      if (ch >= '1' && ch <= '8') {
        for (let i = 0; i < parseInt(ch, 10); i++) row.push(null);
      } else if ('pnbrqkPNBRQK'.includes(ch)) {
        row.push(ch as PieceCode);
      }
    }
    while (row.length < 8) row.push(null);
    grid.push(row.slice(0, 8));
  }
  return grid;
}

function rotateGrid180(grid: (PieceCode | null)[][]): (PieceCode | null)[][] {
  return [...grid].reverse().map((row) => [...row].reverse());
}

function gridToPlacement(grid: (PieceCode | null)[][]): string {
  return grid
    .map((row) => {
      let out = '';
      let empty = 0;
      for (const cell of row) {
        if (!cell) {
          empty++;
        } else {
          if (empty > 0) {
            out += String(empty);
            empty = 0;
          }
          out += cell;
        }
      }
      if (empty > 0) out += String(empty);
      return out;
    })
    .join('/');
}

interface ImageToAnalysisScreenProps {
  ownerId: string;
  boardTheme: BoardTheme;
  pieceTheme: PieceTheme;
  incomingImageDataUrl?: string | null;
  onClearIncomingImage?: () => void;
  onConfirmPosition: (record: SavedPositionRecord) => void;
}

export const ImageToAnalysisScreen: React.FC<ImageToAnalysisScreenProps> = ({
  ownerId,
  boardTheme,
  pieceTheme,
  incomingImageDataUrl,
  onClearIncomingImage,
  onConfirmPosition,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraInputRef = useRef<HTMLInputElement | null>(null);

  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [progress, setProgress] = useState<RecognitionProgress | null>(null);
  const [recognitionResult, setRecognitionResult] = useState<RecognitionResult | null>(null);

  // Interactive 64-square position editor state
  const [grid, setGrid] = useState<(PieceCode | null)[][]>(() =>
    placementToGrid('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR')
  );
  const [selectedBrush, setSelectedBrush] = useState<PieceCode | 'erase'>('erase');
  const [orientation, setOrientation] = useState<'w' | 'b'>('w');
  const [sideToMove, setSideToMove] = useState<'w' | 'b'>('w');
  const [castling, setCastling] = useState({ K: false, Q: false, k: false, q: false });
  const [enPassant, setEnPassant] = useState('-');
  const [visibility, setVisibility] = useState<PositionVisibility>('unlisted');

  const [savedPositions, setSavedPositions] = useState<SavedPositionRecord[]>(() =>
    loadAllPositions()
  );
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [pasteHint, setPasteHint] = useState('');
  const [showManualEditor, setShowManualEditor] = useState(false);

  const hasDetectedBoard =
    Boolean(recognitionResult) &&
    recognitionResult!.confidence > 0;
  const shouldShowEditor = showManualEditor || hasDetectedBoard;

  const placement = gridToPlacement(grid);
  const castlingStr =
    `${castling.K ? 'K' : ''}${castling.Q ? 'Q' : ''}${castling.k ? 'k' : ''}${castling.q ? 'q' : ''}` ||
    '-';
  const epStr = /^[a-h][36]$/.test(enPassant.trim()) ? enPassant.trim() : '-';
  const fullFen = `${placement} ${sideToMove} ${castlingStr} ${epStr} 0 1`;
  const validation = validateChessPosition(fullFen);

  const processDataUrl = async (dataUrl: string) => {
    warmUpLocalRecognizer();
    setPasteHint('');
    setImageUrl(dataUrl);
    setRecognitionResult(null);
    const res = await recogniseChessboardFromImage(dataUrl, setProgress);
    setRecognitionResult(res);
    setGrid(placementToGrid(res.piecePlacement));
    setOrientation(res.orientation === 'black' ? 'b' : 'w');
    setCastling({
      K: res.inferredCastling.includes('K'),
      Q: res.inferredCastling.includes('Q'),
      k: res.inferredCastling.includes('k'),
      q: res.inferredCastling.includes('q'),
    });
  };

  const processFile = (file: File) => {
    if (!file.type.startsWith('image/')) {
      setPasteHint('Please upload a valid image file (PNG, JPG, or WebP).');
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      if (typeof reader.result === 'string') {
        await processDataUrl(reader.result);
      }
    };
    reader.onerror = () => {
      setPasteHint('Could not read the selected image file. Please try another file.');
    };
    reader.readAsDataURL(file);
  };

  // Auto-process screenshot pasted globally from anywhere in Forkwise
  useEffect(() => {
    if (!incomingImageDataUrl) return;
    processDataUrl(incomingImageDataUrl);
    onClearIncomingImage?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [incomingImageDataUrl]);

  const handlePasteFromClipboardButton = async () => {
    warmUpLocalRecognizer();
    setPasteHint('');
    try {
      if (!navigator.clipboard || !navigator.clipboard.read) {
        setPasteHint('Press Ctrl+V directly to paste your screenshot.');
        return;
      }
      const items = await navigator.clipboard.read();
      for (const item of items) {
        const imgType = item.types.find((t) => t.startsWith('image/'));
        if (imgType) {
          const blob = await item.getType(imgType);
          processFile(new File([blob], 'pasted.png', { type: imgType }));
          return;
        }
      }
      setPasteHint('No image found in clipboard. Take a screenshot (Win+Shift+S / PrtSc) first.');
    } catch {
      setPasteHint('Clipboard access blocked — just press Ctrl+V on this page.');
    }
  };

  // Clipboard image paste support (Ctrl+V)
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of items) {
        if (item.type.startsWith('image/')) {
          const f = item.getAsFile();
          if (f) {
            processFile(f);
            break;
          }
        }
      }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  });

  const handleSquareClick = (r: number, c: number) => {
    setGrid((prev) => {
      const copy = prev.map((row) => [...row]);
      if (selectedBrush === 'erase') {
        copy[r][c] = null;
      } else if (copy[r][c] === selectedBrush) {
        copy[r][c] = null;
      } else {
        copy[r][c] = selectedBrush;
      }
      return copy;
    });
  };

  const handleConfirm = () => {
    if (!validation.valid) return;
    const record = saveSharedPosition({
      owner_id: ownerId,
      source_type: imageUrl ? 'image_upload' : 'manual_setup',
      fen: fullFen,
      piece_placement: placement,
      orientation: orientation === 'w' ? 'white' : 'black',
      side_to_move: sideToMove === 'w' ? 'white' : 'black',
      castling_rights_known: castlingStr !== '-',
      en_passant_known: epStr !== '-',
      recognition_confidence: recognitionResult?.confidence ?? 1,
      visibility,
    });
    setSavedPositions(loadAllPositions());
    onConfirmPosition(record);
  };

  const handleCopyLink = (id: string) => {
    const url = buildShareablePositionUrl(id);
    navigator.clipboard
      .writeText(url)
      .then(() => {
        setCopiedId(id);
        setTimeout(() => setCopiedId(null), 1800);
      })
      .catch(() => {
        setPasteHint('Could not copy link automatically. Please copy it from the address bar.');
      });
  };

  const displayRanks = orientation === 'w' ? [0, 1, 2, 3, 4, 5, 6, 7] : [7, 6, 5, 4, 3, 2, 1, 0];
  const displayFiles = orientation === 'w' ? [0, 1, 2, 3, 4, 5, 6, 7] : [7, 6, 5, 4, 3, 2, 1, 0];
  const themeColors = BOARD_THEMES[boardTheme];

  const isProcessing = progress && progress.stage !== 'done';

  return (
    <div className="max-w-[1220px] mx-auto px-4 py-6 flex flex-col gap-5">
      <div>
        <h2 className="text-2xl font-bold text-white flex items-center gap-2">
          <ImageIcon className="w-6 h-6 text-emerald-400" />
          Analyse from Image
        </h2>
      </div>

      {/* Upload Dropzone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          warmUpLocalRecognizer();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setIsDragging(false);
          const f = e.dataTransfer.files?.[0];
          if (f) processFile(f);
        }}
        className={`rounded-2xl border-2 border-dashed p-6 transition text-center ${
          isDragging
            ? 'border-emerald-400 bg-emerald-500/10'
            : 'border-white/15 bg-slate-900/75 hover:border-emerald-500/40'
        }`}
      >
        <div className="flex flex-col items-center gap-3">
          <Upload className="w-7 h-7 text-emerald-400" />
          <div className="flex flex-wrap items-center justify-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/png,image/jpeg,image/webp"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) processFile(f);
                e.target.value = '';
              }}
              className="hidden"
            />
            <button
              onClick={() => {
                warmUpLocalRecognizer();
                fileInputRef.current?.click();
              }}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <ImageIcon className="w-3.5 h-3.5" />
              Upload Image
            </button>

            <button
              onClick={handlePasteFromClipboardButton}
              className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Clipboard className="w-3.5 h-3.5" />
              Paste
            </button>

            <input
              ref={cameraInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) processFile(f);
                e.target.value = '';
              }}
              className="hidden"
            />
            <button
              onClick={() => {
                warmUpLocalRecognizer();
                cameraInputRef.current?.click();
              }}
              className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-white/10 text-slate-200 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            >
              <Camera className="w-3.5 h-3.5 text-sky-400" />
              Camera
            </button>
          </div>
          {pasteHint && <span className="text-[11px] text-amber-300">{pasteHint}</span>}
        </div>
      </div>

      {/* 5-Stage Processing Bar */}
      {isProcessing && progress && (
        <div className="bg-slate-900 border border-sky-500/30 rounded-2xl p-4 flex flex-col gap-2">
          <div className="flex items-center justify-between text-xs text-sky-300 font-semibold">
            <span className="flex items-center gap-2">
              <Loader2 className="w-4 h-4 animate-spin" />
              {progress.label}
            </span>
            <span>{progress.percent}%</span>
          </div>
          <div className="h-2 bg-slate-800 rounded-full overflow-hidden">
            <div
              className="h-full bg-sky-500 transition-all duration-200"
              style={{ width: `${progress.percent}%` }}
            />
          </div>
        </div>
      )}

      {/* Recognition Status Banner */}
      {recognitionResult && recognitionResult.usedLocalOnnx && recognitionResult.confidence > 0 && (
        <div
          className={`rounded-2xl p-3.5 flex flex-wrap items-center justify-between gap-2 text-xs border ${
            recognitionResult.reliable && recognitionResult.isValidFen
              ? 'bg-emerald-500/10 border-emerald-500/35 text-emerald-200'
              : 'bg-amber-500/10 border-amber-500/35 text-amber-200'
          }`}
        >
          <div className="flex items-center gap-2 font-semibold">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>
              Position detected ({(recognitionResult.confidence * 100).toFixed(1)}% confidence) —
              there may be slight inaccuracies, please verify before analysing.
            </span>
          </div>
          <span className="font-mono text-[11px] opacity-85">
            {recognitionResult.orientation} at bottom
          </span>
        </div>
      )}

      {/* Non-chess / unrecognized image prompt */}
      {recognitionResult && recognitionResult.confidence === 0 && !showManualEditor && (
        <div className="bg-amber-500/10 border border-amber-500/35 rounded-2xl p-5 flex flex-wrap items-center justify-between gap-3 text-xs text-amber-200">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="w-5 h-5 text-amber-400 shrink-0 mt-0.5" />
            <div>
              <div className="font-bold text-white text-sm">
                Could not detect a chessboard in this image
              </div>
              <p className="text-amber-100/85 mt-0.5">
                Please upload a clear, cropped chessboard screenshot (PNG, JPG, or WEBP), or open
                the manual editor to set up the position yourself.
              </p>
            </div>
          </div>
          <button
            onClick={() => setShowManualEditor(true)}
            className="px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-white/15 text-white font-semibold cursor-pointer shrink-0"
          >
            Manual Board Setup
          </button>
        </div>
      )}

      {/* Subtle option to open editor directly when no image uploaded */}
      {!imageUrl && !shouldShowEditor && (
        <div className="flex justify-center">
          <button
            onClick={() => setShowManualEditor(true)}
            className="text-xs text-slate-400 hover:text-white underline underline-offset-4 cursor-pointer"
          >
            Or set up a board position manually →
          </button>
        </div>
      )}

      {/* Recognition Warnings */}
      {recognitionResult && recognitionResult.warnings.length > 0 && (
        <div className="bg-amber-500/10 border border-amber-500/30 rounded-2xl p-4 flex flex-col gap-1.5 text-xs text-amber-200">
          {recognitionResult.warnings.map((w, i) => (
            <div key={i} className="flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
              <span>{w}</span>
            </div>
          ))}
        </div>
      )}

      {/* Side-by-Side Reference Image + Interactive 64-Square Editor (only shown after detection or manual open) */}
      {shouldShowEditor && (
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* Left: Uploaded Image Reference */}
        {imageUrl && (
          <div className="lg:col-span-5 bg-slate-900/80 border border-white/10 rounded-2xl p-4 flex flex-col gap-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-white">Uploaded Reference Screenshot</span>
              <button
                onClick={() => {
                  setImageUrl(null);
                  setRecognitionResult(null);
                  setProgress(null);
                }}
                className="text-red-300 hover:text-red-200 cursor-pointer"
              >
                Remove
              </button>
            </div>
            <img
              src={imageUrl}
              alt="Uploaded chessboard reference"
              className="w-full rounded-xl border border-white/10 object-contain max-h-[420px] bg-slate-950"
            />
          </div>
        )}

        {/* Right/Main: Interactive 64-Square Editor */}
        <div
          className={`${
            imageUrl ? 'lg:col-span-7' : 'lg:col-span-12'
          } bg-slate-900/80 border border-white/10 rounded-2xl p-4 flex flex-col gap-4`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-white">Verify & Edit Reconstructed Position</h3>
            <div className="flex items-center gap-2 text-xs">
              <button
                onClick={() => {
                  setGrid((g) => rotateGrid180(g));
                  setOrientation((o) => (o === 'w' ? 'b' : 'w'));
                }}
                className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 flex items-center gap-1 cursor-pointer"
              >
                <RotateCw className="w-3.5 h-3.5" />
                Rotate 180°
              </button>
              <button
                onClick={() => setGrid(placementToGrid('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR'))}
                className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
              >
                Start Pos
              </button>
              <button
                onClick={() => setGrid(placementToGrid('8/8/8/8/8/8/8/8'))}
                className="px-2.5 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
              >
                Clear
              </button>
            </div>
          </div>

          {/* Piece Palette */}
          <div className="flex flex-wrap items-center gap-1.5 bg-slate-950/70 p-2 rounded-xl border border-white/10">
            {[...WHITE_PIECES, ...BLACK_PIECES].map((code) => {
              const isWhite = code === code.toUpperCase();
              const type = code.toLowerCase() as 'p' | 'n' | 'b' | 'r' | 'q' | 'k';
              return (
                <button
                  key={code}
                  onClick={() => setSelectedBrush(code)}
                  className={`w-9 h-9 rounded-lg p-1 transition cursor-pointer ${
                    selectedBrush === code
                      ? 'bg-emerald-600 ring-2 ring-white'
                      : 'bg-slate-800 hover:bg-slate-700'
                  }`}
                  title={`Place ${isWhite ? 'White' : 'Black'} ${type.toUpperCase()}`}
                >
                  <ChessPiece type={type} color={isWhite ? 'w' : 'b'} theme={pieceTheme} />
                </button>
              );
            })}
            <button
              onClick={() => setSelectedBrush('erase')}
              className={`px-2.5 h-9 rounded-lg text-xs font-semibold flex items-center gap-1 cursor-pointer ${
                selectedBrush === 'erase'
                  ? 'bg-red-600 text-white ring-2 ring-white'
                  : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
              }`}
            >
              <Eraser className="w-3.5 h-3.5" />
              Erase
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
            {/* Editable Board */}
            <div className="md:col-span-7 flex justify-center">
              <div className="grid grid-cols-8 grid-rows-8 w-full max-w-[360px] aspect-square rounded-xl overflow-hidden shadow-xl ring-1 ring-white/15">
                {displayRanks.map((r) =>
                  displayFiles.map((c) => {
                    const isLight = (r + c) % 2 === 0;
                    const cell = grid[r][c];
                    return (
                      <button
                        key={`${r}-${c}`}
                        onClick={() => handleSquareClick(r, c)}
                        style={{ backgroundColor: isLight ? themeColors.light : themeColors.dark }}
                        className="relative flex items-center justify-center cursor-pointer hover:brightness-110 transition"
                        title={`${FILES[c]}${RANKS[r]}`}
                      >
                        {cell && (
                          <div className="w-[86%] h-[86%]">
                            <ChessPiece
                              type={cell.toLowerCase() as 'p' | 'n' | 'b' | 'r' | 'q' | 'k'}
                              color={cell === cell.toUpperCase() ? 'w' : 'b'}
                              theme={pieceTheme}
                            />
                          </div>
                        )}
                      </button>
                    );
                  })
                )}
              </div>
            </div>

            {/* Position Metadata Controls */}
            <div className="md:col-span-5 flex flex-col gap-3 text-xs">
              <div>
                <span className="text-slate-400 font-semibold block mb-1.5">Side to Move</span>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    onClick={() => setSideToMove('w')}
                    className={`py-1.5 rounded-lg font-semibold cursor-pointer ${
                      sideToMove === 'w'
                        ? 'bg-emerald-600 text-white'
                        : 'bg-slate-800 text-slate-300'
                    }`}
                  >
                    White to move
                  </button>
                  <button
                    onClick={() => setSideToMove('b')}
                    className={`py-1.5 rounded-lg font-semibold cursor-pointer ${
                      sideToMove === 'b'
                        ? 'bg-emerald-600 text-white'
                        : 'bg-slate-800 text-slate-300'
                    }`}
                  >
                    Black to move
                  </button>
                </div>
              </div>

              <div>
                <span className="text-slate-400 font-semibold block mb-1.5">Pawn Direction</span>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      if (orientation !== 'w') {
                        setGrid((g) => rotateGrid180(g));
                        setOrientation('w');
                      }
                    }}
                    className={`py-1.5 rounded-lg font-semibold cursor-pointer ${
                      orientation === 'w'
                        ? 'bg-emerald-600 text-white'
                        : 'bg-slate-800 text-slate-300'
                    }`}
                  >
                    White ↑
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (orientation !== 'b') {
                        setGrid((g) => rotateGrid180(g));
                        setOrientation('b');
                      }
                    }}
                    className={`py-1.5 rounded-lg font-semibold cursor-pointer ${
                      orientation === 'b'
                        ? 'bg-emerald-600 text-white'
                        : 'bg-slate-800 text-slate-300'
                    }`}
                  >
                    Black ↑
                  </button>
                </div>
              </div>

              <div>
                <span className="text-slate-400 font-semibold block mb-1">
                  Castling Rights
                </span>
                <div className="grid grid-cols-2 gap-1.5">
                  {(['K', 'Q', 'k', 'q'] as const).map((k) => (
                    <label
                      key={k}
                      className="flex items-center gap-1.5 bg-slate-950/70 px-2.5 py-1.5 rounded-lg border border-white/10 cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={castling[k]}
                        onChange={(e) => setCastling((c) => ({ ...c, [k]: e.target.checked }))}
                        className="accent-emerald-500"
                      />
                      <span>
                        {k === 'K'
                          ? 'W King-side'
                          : k === 'Q'
                            ? 'W Queen-side'
                            : k === 'k'
                              ? 'B King-side'
                              : 'B Queen-side'}
                      </span>
                    </label>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <label className="flex flex-col gap-1">
                  <span className="text-slate-400">En Passant</span>
                  <input
                    type="text"
                    value={enPassant}
                    onChange={(e) => setEnPassant(e.target.value)}
                    placeholder="- or e3"
                    className="bg-slate-950 border border-white/15 rounded-lg px-2 py-1.5 text-white font-mono"
                  />
                </label>

                <label className="flex flex-col gap-1">
                  <span className="text-slate-400">Link Visibility</span>
                  <select
                    value={visibility}
                    onChange={(e) => setVisibility(e.target.value as PositionVisibility)}
                    className="bg-slate-950 border border-white/15 rounded-lg px-2 py-1.5 text-white"
                  >
                    <option value="public">Public</option>
                    <option value="unlisted">Unlisted</option>
                    <option value="private">Private</option>
                  </select>
                </label>
              </div>

              <div className="bg-slate-950/80 border border-white/10 rounded-lg p-2 font-mono text-[10px] text-slate-300 break-all">
                {fullFen}
              </div>

              {validation.valid ? (
                <div className="text-emerald-400 flex items-center gap-1.5 font-semibold">
                  <CheckCircle2 className="w-4 h-4" />
                  Valid chess position
                </div>
              ) : (
                <div className="text-red-400 flex items-start gap-1.5 font-semibold">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{validation.error}</span>
                </div>
              )}

              <button
                onClick={handleConfirm}
                disabled={!validation.valid}
                className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white text-xs font-bold cursor-pointer transition shadow"
              >
                Open Analysis Board →
              </button>
            </div>
          </div>
        </div>
      </div>
      )}

      {/* Saved Shareable Positions */}
      {savedPositions.length > 0 && (
        <div className="bg-slate-900/80 border border-white/10 rounded-2xl p-4 flex flex-col gap-3">
          <h3 className="text-sm font-bold text-white flex items-center gap-2">
            <Link2 className="w-4 h-4 text-sky-400" />
            Saved Shareable Positions ({savedPositions.length})
          </h3>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {savedPositions.map((pos) => (
              <div
                key={pos.position_id}
                className="bg-slate-950/75 border border-white/10 rounded-xl p-3 flex items-center justify-between gap-2 text-xs"
              >
                <div className="min-w-0">
                  <div className="font-mono font-bold text-emerald-400">{pos.position_id}</div>
                  <div className="text-[10px] text-slate-400 truncate font-mono">{pos.fen}</div>
                  <div className="text-[10px] text-slate-500 capitalize">
                    {pos.visibility} • {pos.side_to_move} to move
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    onClick={() => onConfirmPosition(pos)}
                    className="px-2.5 py-1 rounded-lg bg-sky-600 hover:bg-sky-500 text-white font-semibold cursor-pointer"
                  >
                    Open
                  </button>
                  <button
                    onClick={() => handleCopyLink(pos.position_id)}
                    className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 cursor-pointer"
                    title="Copy shareable URL"
                  >
                    {copiedId === pos.position_id ? (
                      <Check className="w-3.5 h-3.5 text-emerald-400" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                  </button>
                  <button
                    type="button"
                    aria-label="Delete saved position"
                    onClick={() => {
                      if (!window.confirm('Delete this saved position link?')) return;
                      deleteSharedPosition(pos.position_id);
                      setSavedPositions(loadAllPositions());
                    }}
                    className="p-1.5 rounded-lg bg-slate-800 hover:bg-red-900/60 text-red-300 cursor-pointer"
                    title="Revoke / Delete position"
                  >
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
