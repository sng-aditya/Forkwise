import { Chess } from 'chess.js';
import type { Recognizer } from '@scoriiu/fenshot';
import ortWasmMjsUrl from '../assets/ort/ort-wasm-simd-threaded.mjs?url';
import ortWasmUrl from '../assets/ort/ort-wasm-simd-threaded.wasm?url';

export type RecognitionStage =
  | 'detecting_board'
  | 'identifying_orientation'
  | 'recognising_pieces'
  | 'reconstructing_position'
  | 'validating_position'
  | 'done';

export interface RecognitionResult {
  piecePlacement: string;
  orientation: 'white' | 'black';
  inferredCastling: string;
  boardBounds: { x: number; y: number; width: number; height: number } | null;
  confidence: number;
  minConfidence: number;
  reliable: boolean;
  plausible: boolean;
  warnings: string[];
  usedExternalApi: boolean;
  usedLocalOnnx: boolean;
  isValidFen: boolean;
  validationError: string | null;
}

export interface RecognitionProgress {
  stage: RecognitionStage;
  label: string;
  percent: number;
}

type FenshotModule = typeof import('@scoriiu/fenshot');

let fenshotModulePromise: Promise<FenshotModule> | null = null;
let recognizerPromise: Promise<Recognizer> | null = null;
let warmUpStarted = false;

function loadFenshotModule(): Promise<FenshotModule> {
  if (!fenshotModulePromise) {
    fenshotModulePromise = import('@scoriiu/fenshot');
  }
  return fenshotModulePromise;
}

function getLocalRecognizer(): Promise<Recognizer> {
  if (!recognizerPromise) {
    recognizerPromise = loadFenshotModule().then(({ createRecognizer }) =>
      createRecognizer({
        modelUrl: '/models/chess-tiles-v2.onnx',
        wasmPaths: {
          mjs: ortWasmMjsUrl,
          wasm: ortWasmUrl,
        },
      })
    );
  }
  return recognizerPromise;
}

export function warmUpLocalRecognizer() {
  if (warmUpStarted) return;
  warmUpStarted = true;
  getLocalRecognizer()
    .then((recognizer) => recognizer.warmUp())
    .catch(() => {
      warmUpStarted = false;
    });
}

export function validateChessPosition(fen: string): { valid: boolean; error: string | null } {
  try {
    const placement = fen.split(' ')[0];
    const ranks = placement.split('/');
    if (ranks.length !== 8) {
      return { valid: false, error: 'Invalid FEN: must have exactly 8 ranks.' };
    }

    let whiteKings = 0;
    let blackKings = 0;
    for (let r = 0; r < 8; r++) {
      let files = 0;
      for (const ch of ranks[r]) {
        if (ch >= '1' && ch <= '8') {
          files += parseInt(ch, 10);
        } else if ('pnbrqkPNBRQK'.includes(ch)) {
          files++;
          if (ch === 'K') whiteKings++;
          if (ch === 'k') blackKings++;
          if ((r === 0 || r === 7) && (ch === 'P' || ch === 'p')) {
            return { valid: false, error: 'Invalid position: pawns cannot be on rank 1 or 8.' };
          }
        } else {
          return { valid: false, error: `Invalid piece character "${ch}" in FEN.` };
        }
      }
      if (files !== 8) {
        return { valid: false, error: `Rank ${8 - r} does not have 8 squares.` };
      }
    }

    if (whiteKings !== 1) {
      return { valid: false, error: `Expected 1 White King, found ${whiteKings}.` };
    }
    if (blackKings !== 1) {
      return { valid: false, error: `Expected 1 Black King, found ${blackKings}.` };
    }

    const chess = new Chess(fen);
    if (!chess.fen()) {
      return { valid: false, error: 'Could not construct legal board state.' };
    }
    return { valid: true, error: null };
  } catch (err) {
    return {
      valid: false,
      error: err instanceof Error ? err.message : 'Invalid chess position.',
    };
  }
}

function loadImageElement(dataUrl: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to decode uploaded image.'));
    img.src = dataUrl;
  });
}

function isAllowedApiEndpoint(endpoint: string): boolean {
  try {
    const parsed = new URL(endpoint);
    if (parsed.protocol === 'https:') return true;
    if (
      parsed.protocol === 'http:' &&
      (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
    ) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

/**
 * Reusable PositionRecognitionService.
 * Uses local 100% browser-side @scoriiu/fenshot (ONNX Runtime Web + chess-tiles-v2.onnx)
 * by default, with an optional external API override.
 */
export async function recogniseChessboardFromImage(
  imageDataUrl: string,
  onProgress: (p: RecognitionProgress) => void,
  options?: { apiEndpoint?: string }
): Promise<RecognitionResult> {
  const warnings: string[] = [];

  onProgress({ stage: 'detecting_board', label: 'Detecting chessboard region…', percent: 20 });

  // 1. Optional external recognition API override (https or localhost only)
  if (options?.apiEndpoint) {
    if (!isAllowedApiEndpoint(options.apiEndpoint)) {
      warnings.push('Ignored insecure custom API endpoint (must use https:// or localhost).');
    } else {
      try {
        onProgress({
          stage: 'recognising_pieces',
          label: 'Sending image to recognition API…',
          percent: 55,
        });
        const res = await fetch(options.apiEndpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ image: imageDataUrl }),
        });
        if (res.ok) {
          const data = (await res.json()) as {
            piece_placement?: string;
            orientation?: 'white' | 'black';
            confidence?: number;
            warnings?: string[];
          };
          if (data.piece_placement) {
            onProgress({ stage: 'validating_position', label: 'Validating position…', percent: 94 });
            const { inferCastling } = await loadFenshotModule();
            const castling = inferCastling(data.piece_placement);
            const fullFen = `${data.piece_placement} w ${castling} - 0 1`;
            const val = validateChessPosition(fullFen);
            onProgress({ stage: 'done', label: 'Complete', percent: 100 });
            return {
              piecePlacement: data.piece_placement,
              orientation: data.orientation || 'white',
              inferredCastling: castling,
              boardBounds: null,
              confidence: data.confidence ?? 0.9,
              minConfidence: data.confidence ?? 0.9,
              reliable: true,
              plausible: val.valid,
              warnings: data.warnings || [],
              usedExternalApi: true,
              usedLocalOnnx: false,
              isValidFen: val.valid,
              validationError: val.error,
            };
          }
        }
        warnings.push('Custom recognition API failed; using local browser ONNX model instead.');
      } catch {
        warnings.push('Could not reach custom API; using local browser ONNX model instead.');
      }
    }
  }

  // 2. Local browser-side ONNX neural recognition (@scoriiu/fenshot)
  try {
    onProgress({
      stage: 'recognising_pieces',
      label: 'Running local ONNX 64-square piece classifier…',
      percent: 52,
    });
    const img = await loadImageElement(imageDataUrl);
    const [{ inferCastling, resolveOrientation }, recognizer] = await Promise.all([
      loadFenshotModule(),
      getLocalRecognizer(),
    ]);
    const scan = await recognizer.recognize(img);

    if (!scan) {
      onProgress({ stage: 'done', label: 'No board detected', percent: 100 });
      return {
        piecePlacement: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR',
        orientation: 'white',
        inferredCastling: 'KQkq',
        boardBounds: null,
        confidence: 0,
        minConfidence: 0,
        reliable: false,
        plausible: false,
        warnings: [
          ...warnings,
          'Could not automatically detect a chessboard in this image. Try a clearer crop or set up the position using the editor below.',
        ],
        usedExternalApi: false,
        usedLocalOnnx: true,
        isValidFen: true,
        validationError: null,
      };
    }

    onProgress({
      stage: 'identifying_orientation',
      label: 'Determining board orientation…',
      percent: 76,
    });
    const resolved = resolveOrientation(scan.placement);

    onProgress({
      stage: 'reconstructing_position',
      label: 'Reconstructing FEN & inferring castling…',
      percent: 88,
    });
    const inferredCastling = inferCastling(resolved.placement);
    const fullFen = `${resolved.placement} w ${inferredCastling} - 0 1`;

    onProgress({ stage: 'validating_position', label: 'Validating position legality…', percent: 96 });
    const val = validateChessPosition(fullFen);

    if (!scan.reliable || !scan.plausible) {
      warnings.push(
        `Low recognition confidence on one or more squares (${Math.round(
          scan.minConfidence * 100
        )}% min). Please double-check the reconstructed board below before analysing.`
      );
    }

    if (!val.valid && val.error) {
      warnings.push(`Detected position needs correction: ${val.error}`);
    }

    onProgress({ stage: 'done', label: 'Recognition complete', percent: 100 });

    return {
      piecePlacement: resolved.placement,
      orientation: resolved.orientation,
      inferredCastling,
      boardBounds: null,
      confidence: scan.meanConfidence,
      minConfidence: scan.minConfidence,
      reliable: scan.reliable,
      plausible: scan.plausible,
      warnings,
      usedExternalApi: false,
      usedLocalOnnx: true,
      isValidFen: val.valid,
      validationError: val.error,
    };
  } catch (err) {
    console.error('Local Fenshot ONNX recognition failed:', err);
    onProgress({ stage: 'done', label: 'Fallback to editor', percent: 100 });
    return {
      piecePlacement: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR',
      orientation: 'white',
      inferredCastling: '-',
      boardBounds: null,
      confidence: 0,
      minConfidence: 0,
      reliable: false,
      plausible: false,
      warnings: [
        ...warnings,
        `Local ONNX model encountered an error (${
          err instanceof Error ? err.message : 'unknown error'
        }). You can still edit the position manually below.`,
      ],
      usedExternalApi: false,
      usedLocalOnnx: false,
      isValidFen: true,
      validationError: null,
    };
  }
}
