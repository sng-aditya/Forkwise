import { Chess } from 'chess.js';
import type { EngineConfig, EngineLine } from '../types/chess';
import { fetchLichessCloudEval } from '../services/lichessApi';

type MessageHandler = (line: string) => void;

export interface PositionEvalResult {
  scoreCp: number;
  scoreMate: number | null;
  bestMoveUci: string;
  secondScoreCp: number | null;
  principalVariation: string[];
  depth: number;
  timeMs: number;
}

const MAX_CACHE_ENTRIES = 400;

export class StockfishEngine {
  private worker: Worker | null = null;
  private ready = false;
  private initPromise: Promise<void> | null = null;
  private listeners: Set<MessageHandler> = new Set();
  private isBusy = false;
  private requestSeq = 0;
  private evalCache = new Map<string, PositionEvalResult>();
  public activeVariant: 'full' | 'lite' = 'full';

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

    this.initPromise = (async () => {
      let worker: Worker;
      try {
        worker = await this.loadWorker('/stockfish/stockfish-19-lite-single.js', 15000);
        this.activeVariant = 'lite';
      } catch (err) {
        this.initPromise = null;
        throw err;
      }

      this.worker = worker;
      this.ready = true;
      worker.onmessage = (e: MessageEvent) => {
        const text = typeof e.data === 'string' ? e.data : String(e.data);
        this.listeners.forEach((fn) => fn(text));
      };
      worker.onerror = (err) => {
        console.error('Stockfish worker error:', err);
      };
    })();

    return this.initPromise;
  }

  private send(cmd: string) {
    this.worker?.postMessage(cmd);
  }

  stop() {
    this.requestSeq++;
    if (this.worker && this.isBusy) {
      this.send('stop');
      this.isBusy = false;
    }
  }

  destroy() {
    this.stop();
    this.worker?.terminate();
    this.worker = null;
    this.ready = false;
    this.initPromise = null;
    this.listeners.clear();
  }

  clearCache() {
    this.evalCache.clear();
  }

  async getBestMove(fen: string, targetElo: number): Promise<string> {
    await this.init();
    this.stop();
    const mySeq = ++this.requestSeq;

    return new Promise<string>((resolve) => {
      const useMultiPv = targetElo < 950;
      const candidates: string[] = [];

      const handler: MessageHandler = (line) => {
        if (mySeq !== this.requestSeq) {
          this.listeners.delete(handler);
          resolve('');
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
          this.listeners.delete(handler);
          this.isBusy = false;
          const best = line.split(/\s+/)[1];

          if (useMultiPv && candidates.length > 1) {
            const roll = Math.random();
            if (targetElo < 650 && roll < 0.45 && candidates[2]) {
              resolve(candidates[2]);
              return;
            }
            if (roll < 0.3 && candidates[1]) {
              resolve(candidates[1]);
              return;
            }
          }
          resolve(best);
        }
      };

      this.listeners.add(handler);
      this.isBusy = true;

      if (targetElo >= 2800) {
        this.send('setoption name UCI_LimitStrength value false');
        this.send('setoption name Skill Level value 20');
        this.send('setoption name MultiPV value 1');
        this.send(`position fen ${fen}`);
        this.send('go movetime 850');
      } else if (targetElo >= 1320) {
        this.send('setoption name UCI_LimitStrength value true');
        this.send(`setoption name UCI_Elo value ${Math.round(targetElo)}`);
        this.send('setoption name MultiPV value 1');
        this.send(`position fen ${fen}`);
        this.send(`go movetime ${targetElo < 1700 ? 400 : 650}`);
      } else {
        const skill = Math.max(0, Math.min(6, Math.round(((targetElo - 400) / 920) * 6)));
        const depth = targetElo < 700 ? 2 : targetElo < 1050 ? 3 : 5;
        this.send('setoption name UCI_LimitStrength value false');
        this.send(`setoption name Skill Level value ${skill}`);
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
    await this.init();
    this.stop();
    const mySeq = ++this.requestSeq;

    const depth = config.depth ?? 16;
    const movetimeMs = config.movetimeMs ?? 0;
    const multipv = config.multiPv ?? 3;
    const hashMb = config.hashMb ?? 16;
    const turn = fen.split(' ')[1] === 'b' ? 'b' : 'w';
    const lineMap = new Map<number, EngineLine>();

    return new Promise<void>((resolve) => {
      const handler: MessageHandler = (line) => {
        if (mySeq !== this.requestSeq) {
          this.listeners.delete(handler);
          resolve();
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
          onUpdate(sorted);
        } else if (line.startsWith('bestmove ')) {
          this.listeners.delete(handler);
          this.isBusy = false;
          resolve();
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
    const depth = config.depth ?? 12;
    const movetimeMs = config.movetimeMs ?? 0;
    const version = config.engineVersion ?? 'Stockfish 19 NNUE Lite WASM';
    const cacheKey = `${fen}|${version}|${depth}|${movetimeMs}`;

    const cached = this.evalCache.get(cacheKey);
    if (cached) return cached;

    // Try free Lichess Cloud Eval (depth 40-75 NNUE) first for instant, Lichess-identical accuracy
    try {
      const cloud = await Promise.race([
        fetchLichessCloudEval(fen),
        new Promise<null>((res) => setTimeout(() => res(null), 900)),
      ]);
      if (cloud && cloud.pvs?.length > 0 && cloud.depth >= depth) {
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
        };
        if (this.evalCache.size >= MAX_CACHE_ENTRIES) {
          const oldestKey = this.evalCache.keys().next().value;
          if (oldestKey !== undefined) this.evalCache.delete(oldestKey);
        }
        this.evalCache.set(cacheKey, cloudResult);
        return cloudResult;
      }
    } catch {
      // Fall back cleanly to local Stockfish WASM
    }

    const chess = new Chess(fen);
    if (chess.isCheckmate()) {
      const loser = chess.turn();
      const mateScore = loser === 'w' ? -10000 : 10000;
      return {
        scoreCp: mateScore,
        scoreMate: loser === 'w' ? -1 : 1,
        bestMoveUci: '',
        secondScoreCp: null,
        principalVariation: [],
        depth: 0,
        timeMs: 0,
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
      };
    }

    await this.init();
    this.stop();
    const mySeq = ++this.requestSeq;

    const startedAt = performance.now();
    const turn = chess.turn();
    let lastCp = 0;
    let lastMate: number | null = null;
    let bestPvMove = '';
    let bestPvLine: string[] = [];
    let secondCp: number | null = null;
    let reachedDepth = depth;

    return new Promise((resolve) => {
      const handler: MessageHandler = (line) => {
        if (mySeq !== this.requestSeq) {
          this.listeners.delete(handler);
          resolve({
            scoreCp: lastCp,
            scoreMate: lastMate,
            bestMoveUci: bestPvMove,
            secondScoreCp: secondCp,
            principalVariation: bestPvLine,
            depth: reachedDepth,
            timeMs: Math.round(performance.now() - startedAt),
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
          this.listeners.delete(handler);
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
          };
          if (this.evalCache.size >= MAX_CACHE_ENTRIES) {
            const oldestKey = this.evalCache.keys().next().value;
            if (oldestKey !== undefined) this.evalCache.delete(oldestKey);
          }
          this.evalCache.set(cacheKey, result);
          resolve(result);
        }
      };

      this.listeners.add(handler);
      this.isBusy = true;

      this.send('setoption name UCI_LimitStrength value false');
      this.send('setoption name Skill Level value 20');
      this.send('setoption name MultiPV value 2');
      this.send(`position fen ${fen}`);
      if (movetimeMs > 0) {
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
