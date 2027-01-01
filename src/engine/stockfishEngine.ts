import { Chess } from 'chess.js';
import type { EngineConfig, EngineLine } from '../types/chess';

type MessageHandler = (line: string) => void;

export interface PositionEvalResult {
  scoreCp: number;
  scoreMate: number | null;
  bestMoveUci: string;
  secondScoreCp: number | null;
  principalVariation: string[];
  depth: number;
  timeMs: number;
  source?: 'cloud' | 'device';
  nodes?: number;
}

const MAX_CACHE_ENTRIES = 400;
const INIT_TIMEOUT_MS = 15000;
const DRAIN_TIMEOUT_MS = 2000;
const CLOUD_EVAL_TIMEOUT_MS = 900;
const SEARCH_TIMEOUT_MS = 30000;
const EVAL_ONCE_TIMEOUT_MS = 7500;
const UCI_ELO_MIN = 1320;
const UCI_ELO_MAX = 3190;
const FULL_STRENGTH_MIN_ELO = 3000;
const ADVANCED_MIN_ELO = 1900;

export class StockfishEngine {
  private worker: Worker | null = null;
  private ready = false;
  private initPromise: Promise<void> | null = null;
  private listeners: Set<MessageHandler> = new Set();
  private isBusy = false;
  private requestSeq = 0;
  private drainPromise: Promise<void> | null = null;
  private finishDrain: (() => void) | null = null;
  private drainTimer: ReturnType<typeof setTimeout> | null = null;
  private cloudAbortController: AbortController | null = null;
  private lastError: string | null = null;
  private evalCache = new Map<string, PositionEvalResult>();
  public activeVariant: 'full' | 'lite' = 'full';

  getLastError(): string | null {
    return this.lastError;
  }

  private resolveDrain() {
    if (this.drainTimer) {
      clearTimeout(this.drainTimer);
      this.drainTimer = null;
    }
    if (this.finishDrain) {
      const done = this.finishDrain;
      this.finishDrain = null;
      this.drainPromise = null;
      done();
    } else {
      this.drainPromise = null;
    }
  }

  private async fetchCloudEvalWithAbort(
    fen: string,
    timeoutMs: number
  ): Promise<{
    depth: number;
    pvs: Array<{ moves: string; cp?: number; mate?: number }>;
  } | null> {
    if (this.cloudAbortController) {
      this.cloudAbortController.abort();
      this.cloudAbortController = null;
    }
    const controller = new AbortController();
    this.cloudAbortController = controller;
    const timer = setTimeout(() => {
      controller.abort();
    }, timeoutMs);

    try {
      const url = `https://lichess.org/api/cloud-eval?fen=${encodeURIComponent(fen)}&multiPv=3`;
      const res = await fetch(url, {
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      });
      if (!res.ok) return null;
      return (await res.json()) as {
        depth: number;
        pvs: Array<{ moves: string; cp?: number; mate?: number }>;
      };
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
      if (this.cloudAbortController === controller) {
        this.cloudAbortController = null;
      }
    }
  }

  private loadWorker(scriptUrl: string, timeoutMs: number): Promise<Worker> {
    return new Promise<Worker>((resolve, reject) => {
      let settled = false;
      const worker = new Worker(scriptUrl);

      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          worker.terminate();
          reject(new Error(`Timed out loading ${scriptUrl}`));
        }
      }, timeoutMs);

      worker.onmessage = (e: MessageEvent) => {
        const text = typeof e.data === 'string' ? e.data : String(e.data);
        if (text === 'uciok') {
          worker.postMessage('isready');
        } else if (text === 'readyok' && !settled) {
          settled = true;
          clearTimeout(timer);
          resolve(worker);
        }
      };

      worker.onerror = (err) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          worker.terminate();
          reject(err);
        }
      };

      worker.postMessage('uci');
    });
  }

  async init(): Promise<void> {
    if (this.ready && this.worker) return;
    if (this.initPromise) return this.initPromise;

    this.lastError = null;
    this.initPromise = (async () => {
      let worker: Worker;
      try {
        worker = await this.loadWorker('/stockfish/stockfish-19-lite-single.js', INIT_TIMEOUT_MS);
        this.activeVariant = 'lite';
      } catch (err) {
        this.lastError = err instanceof Error ? err.message : 'Failed to initialize Stockfish worker.';
        this.initPromise = null;
        throw err;
      }

      this.worker = worker;
      this.ready = true;
      worker.onmessage = (e: MessageEvent) => {
        const text = typeof e.data === 'string' ? e.data : String(e.data);
        if (text.startsWith('bestmove ')) {
          this.resolveDrain();
        }
        // Snapshot listeners to avoid mutation issues during dispatch
        Array.from(this.listeners).forEach((fn) => fn(text));
      };
      worker.onerror = (err) => {
        const message = err?.message || 'Stockfish worker error';
        this.lastError = message;
        console.error('Stockfish worker error:', err);
        this.isBusy = false;
        this.resolveDrain();
        Array.from(this.listeners).forEach((fn) => fn('__error__'));
      };
    })();

    return this.initPromise;
  }

  private send(cmd: string) {
    this.worker?.postMessage(cmd);
  }

  private requestWorkerStop() {
    if (this.worker && this.isBusy) {
      this.resolveDrain();
      this.drainPromise = new Promise<void>((resolve) => {
        this.finishDrain = resolve;
      });
      this.drainTimer = setTimeout(() => {
        this.resolveDrain();
      }, DRAIN_TIMEOUT_MS);
      this.send('stop');
      this.isBusy = false;
    }
  }

  stop() {
    this.requestSeq++;
    if (this.cloudAbortController) {
      this.cloudAbortController.abort();
      this.cloudAbortController = null;
    }
    // Settle cancelled callers immediately, including when the worker emits no more info.
    Array.from(this.listeners).forEach((fn) => fn('__cancel__'));
    this.requestWorkerStop();
  }

  private async beginSearch(): Promise<number | null> {
    this.stop();
    const seq = ++this.requestSeq;
    // UCI bestmove belongs to the previous search until it has been received (bounded by DRAIN_TIMEOUT_MS).
    if (this.drainPromise) await this.drainPromise;
    return seq === this.requestSeq && this.worker ? seq : null;
  }

  destroy() {
    this.stop();
    this.worker?.terminate();
    this.resolveDrain();
    this.worker = null;
    this.ready = false;
    this.initPromise = null;
    this.listeners.clear();
  }

  clearCache() {
    this.evalCache.clear();
  }

  async getBestMove(fen: string, targetElo: number): Promise<string> {
    const startSeq = this.requestSeq;
    await this.init();
    if (startSeq !== this.requestSeq || !this.worker) return '';
    const mySeq = await this.beginSearch();
    if (mySeq === null) return '';

    return new Promise<string>((resolve) => {
      // Beginner / sub-1150 Elo uses MultiPV 3 for a light controlled inaccuracy mix.
      // Intermediate (1500), Master (2300), and Stockfish MAX (3500+) always use MultiPV 1 with zero random moves.
      const useMultiPv = targetElo < 1150;
      const candidates: string[] = [];
      let settled = false;

      const finish = (move: string) => {
        if (settled) return;
        settled = true;
        clearTimeout(timeoutId);
        this.listeners.delete(handler);
        resolve(move);
      };

      const timeoutId = setTimeout(() => {
        if (mySeq === this.requestSeq) {
          this.lastError = 'Timed out waiting for Stockfish bestmove.';
          this.requestWorkerStop();
        }
        finish(candidates[0] || '');
      }, SEARCH_TIMEOUT_MS);

      const handler: MessageHandler = (line) => {
        if (mySeq !== this.requestSeq || line === '__cancel__' || line === '__error__') {
          finish('');
          return;
        }
        if (useMultiPv && line.startsWith('info ') && line.includes(' pv ')) {
          const pvMatch = line.match(/\bpv\s+([a-h][1-8][a-h][1-8][qrbn]?)/);
          const mpvMatch = line.match(/\bmultipv\s+(\d+)/);
          if (pvMatch && mpvMatch) {
            candidates[parseInt(mpvMatch[1], 10) - 1] = pvMatch[1];
          }
        }
        if (line.startsWith('bestmove ')) {
          this.isBusy = false;
          const rawBest = line.split(/\s+/)[1];
          const best = rawBest && rawBest !== '(none)' ? rawBest : candidates[0] || '';

          if (useMultiPv && candidates.length > 1) {
            const roll = Math.random();
            if (targetElo < 650) {
              if (roll < 0.45 && candidates[2]) {
                finish(candidates[2]);
                return;
              }
              if (roll < 0.75 && candidates[1]) {
                finish(candidates[1]);
                return;
              }
            } else {
              // Genuine ~1000 casual play: mostly best/2nd-best with light inaccuracies.
              if (roll < 0.06 && candidates[2]) {
                finish(candidates[2]);
                return;
              }
              if (roll < 0.28 && candidates[1]) {
                finish(candidates[1]);
                return;
              }
            }
          }
          finish(best);
        }
      };

      this.listeners.add(handler);
      this.isBusy = true;

      if (targetElo >= FULL_STRENGTH_MIN_ELO) {
        this.send('setoption name UCI_LimitStrength value false');
        this.send('setoption name Skill Level value 20');
        this.send('setoption name MultiPV value 1');
        this.send(`position fen ${fen}`);
        this.send('go depth 18 movetime 1800');
      } else if (targetElo >= ADVANCED_MIN_ELO) {
        const clampedElo = Math.max(UCI_ELO_MIN, Math.min(UCI_ELO_MAX, Math.round(targetElo)));
        this.send('setoption name UCI_LimitStrength value true');
        this.send(`setoption name UCI_Elo value ${clampedElo}`);
        this.send('setoption name MultiPV value 1');
        this.send(`position fen ${fen}`);
        this.send('go depth 15 movetime 1200');
      } else if (targetElo >= UCI_ELO_MIN) {
        const clampedElo = Math.max(UCI_ELO_MIN, Math.min(UCI_ELO_MAX, Math.round(targetElo)));
        this.send('setoption name UCI_LimitStrength value true');
        this.send(`setoption name UCI_Elo value ${clampedElo}`);
        this.send('setoption name MultiPV value 1');
        this.send(`position fen ${fen}`);
        this.send('go depth 11 movetime 650');
      } else {
        // Stockfish 19's UCI_Elo floor is 1320; combine it with shallow depth and
        // light controlled MultiPV mixing to approximate genuine ~1000 strength.
        const depth = targetElo < 700 ? 2 : targetElo < 900 ? 3 : 5;
        this.send('setoption name UCI_LimitStrength value true');
        this.send(`setoption name UCI_Elo value ${UCI_ELO_MIN}`);
        this.send(`setoption name MultiPV value ${useMultiPv ? 3 : 1}`);
        this.send(`position fen ${fen}`);
        this.send(`go depth ${depth}`);
      }
    });
  }

  async analyzePosition(
    fen: string,
    config: Partial<EngineConfig>,
    onUpdate: (lines: EngineLine[]) => void
  ): Promise<void> {
    const startSeq = this.requestSeq;
    await this.init();
    if (startSeq !== this.requestSeq || !this.worker) return;
    const mySeq = await this.beginSearch();
    if (mySeq === null) return;

    const depth = config.depth ?? 16;
    const movetimeMs = config.movetimeMs ?? 0;
    const multipv = config.multiPv ?? 3;
    const hashMb = config.hashMb ?? 16;
    const turn = fen.split(' ')[1] === 'b' ? 'b' : 'w';
    const lineMap = new Map<number, EngineLine>();

    return new Promise<void>((resolve) => {
      let settled = false;

      const finish = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timeoutId);
        this.listeners.delete(handler);
        resolve();
      };

      const timeoutId = setTimeout(() => {
        if (mySeq === this.requestSeq) {
          this.lastError = 'Timed out analyzing position.';
          this.isBusy = false;
          this.requestWorkerStop();
        }
        finish();
      }, Math.max(SEARCH_TIMEOUT_MS, movetimeMs > 0 ? movetimeMs + 10000 : 60000));

      const handler: MessageHandler = (line) => {
        if (mySeq !== this.requestSeq || line === '__cancel__' || line === '__error__') {
          finish();
          return;
        }
        if (line.startsWith('info ') && line.includes(' score ') && line.includes(' pv ')) {
          const depthMatch = line.match(/\bdepth\s+(\d+)/);
          const mpvMatch = line.match(/\bmultipv\s+(\d+)/);
          const cpMatch = line.match(/\bscore cp\s+(-?\d+)/);
          const mateMatch = line.match(/\bscore mate\s+(-?\d+)/);
          const nodesMatch = line.match(/\bnodes\s+(\d+)/);
          const npsMatch = line.match(/\bnps\s+(\d+)/);
          const pvMatch = line.match(/\bpv\s+(.+)$/);

          if (!depthMatch || !pvMatch) return;
          const d = parseInt(depthMatch[1], 10);
          const mpv = mpvMatch ? parseInt(mpvMatch[1], 10) : 1;
          const rawCp = cpMatch ? parseInt(cpMatch[1], 10) : null;
          const rawMate = mateMatch ? parseInt(mateMatch[1], 10) : null;
          const nodes = nodesMatch ? parseInt(nodesMatch[1], 10) : 0;
          const nps = npsMatch ? parseInt(npsMatch[1], 10) : 0;

          const sign = turn === 'w' ? 1 : -1;
          const scoreCp = rawCp !== null ? rawCp * sign : null;
          const scoreMate = rawMate !== null ? rawMate * sign : null;
          const pv = pvMatch[1].trim().split(/\s+/).slice(0, 8);
          const sanPv = uciLineToSan(fen, pv);

          lineMap.set(mpv, {
            multipv: mpv,
            depth: d,
            nodes,
            nps,
            scoreCp,
            scoreMate,
            pv,
            sanPv,
          });

          const sorted = Array.from(lineMap.values()).sort((a, b) => a.multipv - b.multipv);
          if (mySeq === this.requestSeq) {
            onUpdate(sorted);
          }
        } else if (line.startsWith('bestmove ')) {
          this.isBusy = false;
          finish();
        }
      };

      this.listeners.add(handler);
      this.isBusy = true;

      this.send(`setoption name Hash value ${hashMb}`);
      this.send('setoption name UCI_LimitStrength value false');
      this.send('setoption name Skill Level value 20');
      this.send(`setoption name MultiPV value ${multipv}`);
      this.send(`position fen ${fen}`);
      if (movetimeMs > 0) {
        this.send(`go movetime ${movetimeMs}`);
      } else {
        this.send(`go depth ${depth}`);
      }
    });
  }

  async evaluateOnce(
    fen: string,
    config: Partial<EngineConfig> = {}
  ): Promise<PositionEvalResult> {
    const startSeq = this.requestSeq;
    const depth = config.depth ?? 12;
    const movetimeMs = config.movetimeMs ?? 0;
    const nodes = config.nodes && config.nodes > 0 ? Math.round(config.nodes) : 0;
    const hashMb = Math.max(16, Math.min(256, Math.round(config.hashMb ?? 32)));
    const useCloudEval = config.useCloudEval !== false;
    const version = config.engineVersion ?? 'Stockfish 19 NNUE Lite WASM';
    const cacheKey = `${fen}|${version}|${depth}|${movetimeMs}|${nodes}|${useCloudEval ? 'c' : 'l'}`;

    const cached = this.evalCache.get(cacheKey);
    if (cached) return cached;

    // Handle terminal positions immediately without network or worker overhead.
    const chess = new Chess(fen);
    if (chess.isCheckmate()) {
      const loser = chess.turn();
      const mateScore = loser === 'w' ? -10000 : 10000;
      return {
        scoreCp: mateScore,
        scoreMate: 0,
        bestMoveUci: '',
        secondScoreCp: null,
        principalVariation: [],
        depth: 0,
        timeMs: 0,
        source: 'device',
      };
    }
    if (chess.isDraw()) {
      return {
        scoreCp: 0,
        scoreMate: null,
        bestMoveUci: '',
        secondScoreCp: null,
        principalVariation: [],
        depth: 0,
        timeMs: 0,
        source: 'device',
      };
    }

    // Try free Lichess Cloud Eval (depth 40-75 NNUE) when Cloud Assist is enabled
    const cloud = useCloudEval
      ? await this.fetchCloudEvalWithAbort(fen, CLOUD_EVAL_TIMEOUT_MS)
      : null;
    if (startSeq !== this.requestSeq) {
      throw new Error('Engine search cancelled.');
    }
    if (cloud && cloud.pvs?.length > 0 && (nodes > 0 || cloud.depth >= depth)) {
      const pv0 = cloud.pvs[0];
      const pv1 = cloud.pvs[1];
      const pvMoves0 = pv0.moves ? pv0.moves.trim().split(/\s+/) : [];
      const scoreMate = typeof pv0.mate === 'number' ? pv0.mate : null;
      const scoreCp =
        scoreMate !== null
          ? scoreMate > 0
            ? 10000 - Math.abs(scoreMate) * 10
            : -10000 + Math.abs(scoreMate) * 10
          : pv0.cp ?? 0;
      const secondScoreCp =
        pv1 && typeof pv1.cp === 'number'
          ? pv1.cp
          : pv1 && typeof pv1.mate === 'number'
            ? pv1.mate > 0
              ? 10000 - Math.abs(pv1.mate) * 10
              : -10000 + Math.abs(pv1.mate) * 10
            : null;
      const cloudResult: PositionEvalResult = {
        scoreCp,
        scoreMate,
        bestMoveUci: pvMoves0[0] || '',
        secondScoreCp,
        principalVariation: pvMoves0.slice(0, 6),
        depth: cloud.depth,
        timeMs: 0,
        source: 'cloud',
      };
      if (this.evalCache.size >= MAX_CACHE_ENTRIES) {
        const oldestKey = this.evalCache.keys().next().value;
        if (oldestKey !== undefined) this.evalCache.delete(oldestKey);
      }
      this.evalCache.set(cacheKey, cloudResult);
      return cloudResult;
    }

    await this.init();
    if (startSeq !== this.requestSeq || !this.worker) {
      throw new Error('Engine search cancelled.');
    }
    const mySeq = await this.beginSearch();
    if (mySeq === null) throw new Error('Engine search cancelled.');

    const startedAt = performance.now();
    const turn = chess.turn();
    let lastCp = 0;
    let lastMate: number | null = null;
    let bestPvMove = '';
    let bestPvLine: string[] = [];
    let secondCp: number | null = null;
    let reachedDepth = depth;

    return new Promise((resolve) => {
      let settled = false;

      const finish = (result: PositionEvalResult) => {
        if (settled) return;
        settled = true;
        clearTimeout(timeoutId);
        this.listeners.delete(handler);
        resolve(result);
      };

      const effectiveTimeoutMs =
        nodes > 0
          ? Math.max(EVAL_ONCE_TIMEOUT_MS, Math.min(35000, Math.round(nodes / 25)))
          : movetimeMs > 0
            ? Math.min(EVAL_ONCE_TIMEOUT_MS, movetimeMs + 3000)
            : EVAL_ONCE_TIMEOUT_MS;

      const timeoutId = setTimeout(() => {
        if (mySeq === this.requestSeq) {
          this.lastError = 'Timed out evaluating position.';
          this.requestWorkerStop();
        }
        finish({
          scoreCp: lastCp,
          scoreMate: lastMate,
          bestMoveUci: bestPvMove,
          secondScoreCp: secondCp,
          principalVariation: bestPvLine,
          depth: reachedDepth,
          timeMs: Math.round(performance.now() - startedAt),
          source: 'device',
          nodes: nodes > 0 ? nodes : undefined,
        });
      }, effectiveTimeoutMs);

      const handler: MessageHandler = (line) => {
        if (mySeq !== this.requestSeq || line === '__cancel__' || line === '__error__') {
          finish({
            scoreCp: lastCp,
            scoreMate: lastMate,
            bestMoveUci: bestPvMove,
            secondScoreCp: secondCp,
            principalVariation: bestPvLine,
            depth: reachedDepth,
            timeMs: Math.round(performance.now() - startedAt),
            source: 'device',
            nodes: nodes > 0 ? nodes : undefined,
          });
          return;
        }
        if (line.startsWith('info ') && line.includes(' score ')) {
          const depthMatch = line.match(/\bdepth\s+(\d+)/);
          const mpvMatch = line.match(/\bmultipv\s+(\d+)/);
          const mpv = mpvMatch ? parseInt(mpvMatch[1], 10) : 1;
          const cpMatch = line.match(/\bscore cp\s+(-?\d+)/);
          const mateMatch = line.match(/\bscore mate\s+(-?\d+)/);
          const pvMatch = line.match(/\bpv\s+(.+)$/);

          const sign = turn === 'w' ? 1 : -1;
          let cpVal = 0;
          let mateVal: number | null = null;

          if (cpMatch) {
            cpVal = parseInt(cpMatch[1], 10) * sign;
          } else if (mateMatch) {
            const m = parseInt(mateMatch[1], 10) * sign;
            mateVal = m;
            cpVal = m > 0 ? 10000 - Math.abs(m) * 10 : -10000 + Math.abs(m) * 10;
          }

          if (mpv === 1) {
            if (depthMatch) reachedDepth = parseInt(depthMatch[1], 10);
            lastCp = cpVal;
            lastMate = mateVal;
            if (pvMatch) {
              bestPvLine = pvMatch[1].trim().split(/\s+/).slice(0, 6);
              bestPvMove = bestPvLine[0] || '';
            }
          } else if (mpv === 2) {
            secondCp = cpVal;
          }
        } else if (line.startsWith('bestmove ')) {
          this.isBusy = false;
          const parts = line.split(/\s+/);
          const best = parts[1] && parts[1] !== '(none)' ? parts[1] : bestPvMove;
          const result: PositionEvalResult = {
            scoreCp: lastCp,
            scoreMate: lastMate,
            bestMoveUci: best,
            secondScoreCp: secondCp,
            principalVariation: bestPvLine,
            depth: reachedDepth,
            timeMs: Math.round(performance.now() - startedAt),
            source: 'device',
            nodes: nodes > 0 ? nodes : undefined,
          };
          if (this.evalCache.size >= MAX_CACHE_ENTRIES) {
            const oldestKey = this.evalCache.keys().next().value;
            if (oldestKey !== undefined) this.evalCache.delete(oldestKey);
          }
          this.evalCache.set(cacheKey, result);
          finish(result);
        }
      };

      this.listeners.add(handler);
      this.isBusy = true;

      this.send(`setoption name Hash value ${hashMb}`);
      this.send('setoption name UCI_LimitStrength value false');
      this.send('setoption name Skill Level value 20');
      this.send('setoption name MultiPV value 2');
      this.send(`position fen ${fen}`);
      if (nodes > 0) {
        this.send(`go nodes ${nodes}`);
      } else if (movetimeMs > 0) {
        this.send(`go movetime ${movetimeMs}`);
      } else {
        this.send(`go depth ${depth}`);
      }
    });
  }
}

export function uciLineToSan(fen: string, uciMoves: string[]): string[] {
  const chess = new Chess(fen);
  const result: string[] = [];
  for (const uci of uciMoves) {
    if (uci.length < 4) break;
    try {
      const move = chess.move({
        from: uci.slice(0, 2),
        to: uci.slice(2, 4),
        promotion: uci.length > 4 ? (uci[4] as 'q' | 'r' | 'b' | 'n') : undefined,
      });
      if (!move) break;
      result.push(move.san);
    } catch {
      break;
    }
  }
  return result;
}
