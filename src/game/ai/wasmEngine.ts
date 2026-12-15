import type { BoardGrid, Side } from '../types';
import { MATE_SCORE } from './constants';
import type { SearchResult } from './engine';
import { XiangqiPosition, decodeMove } from './engine';
import { lookupOpeningMove } from './openingBook';
import type { SkillLevelProfile } from './skillLevels';
import { boardToXiangqiFen, parseUciInfoLine, uciToMove } from './xiangqiUci';

export type WasmEngineStatus = 'idle' | 'loading' | 'ready' | 'unavailable';

interface FairyStockfishInstance {
  postMessage: (cmd: string) => void;
  addMessageListener: (cb: (line: string) => void) => void;
  removeMessageListener: (cb: (line: string) => void) => void;
  terminate: () => void;
}

type StockfishFactory = (options?: {
  locateFile?: (file: string, prefix?: string) => string;
  mainScriptUrlOrBlob?: string;
}) => Promise<FairyStockfishInstance>;

declare global {
  interface Window {
    Stockfish?: StockfishFactory;
  }
}

const WASM_BASE_PATH = '/engine/fairy-stockfish/';
const WASM_SCRIPT_URL = `${WASM_BASE_PATH}stockfish.js`;
const INIT_TIMEOUT_MS = 15_000;

export function isWasmEngineSupported(): boolean {
  if (typeof window === 'undefined' || typeof document === 'undefined') return false;
  if (typeof WebAssembly === 'undefined') return false;
  if (typeof SharedArrayBuffer === 'undefined') return false;
  return window.crossOriginIsolated === true;
}

function loadStockfishScript(): Promise<StockfishFactory> {
  if (typeof window === 'undefined') {
    return Promise.reject(new Error('No browser window'));
  }
  if (typeof window.Stockfish === 'function') {
    return Promise.resolve(window.Stockfish);
  }

  return new Promise<StockfishFactory>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      `script[data-fairy-stockfish="1"]`,
    );
    if (existing) {
      const checkReady = () => {
        if (typeof window.Stockfish === 'function') {
          resolve(window.Stockfish);
        } else {
          reject(new Error('Stockfish script loaded without global factory'));
        }
      };
      existing.addEventListener('load', checkReady, { once: true });
      existing.addEventListener('error', () => reject(new Error('Failed to load Stockfish script')), {
        once: true,
      });
      return;
    }

    const script = document.createElement('script');
    script.src = WASM_SCRIPT_URL;
    script.async = true;
    script.dataset.fairyStockfish = '1';
    script.onload = () => {
      if (typeof window.Stockfish === 'function') {
        resolve(window.Stockfish);
      } else {
        reject(new Error('Stockfish global missing after script load'));
      }
    };
    script.onerror = () => reject(new Error('Failed to fetch Fairy-Stockfish script'));
    document.head.appendChild(script);
  });
}

interface ActiveWasmSearch {
  resolve: (result: SearchResult | null) => void;
  board: BoardGrid;
  side: Side;
  level: number;
  startedAt: number;
  depth: number;
  nodes: number;
  score: number;
  timerId: number;
  cancelled: boolean;
}

class FairyStockfishWasmClient {
  private instance: FairyStockfishInstance | null = null;
  private initPromise: Promise<FairyStockfishInstance | null> | null = null;
  private status: WasmEngineStatus = 'idle';
  private listeners = new Set<(status: WasmEngineStatus) => void>();
  private activeSearch: ActiveWasmSearch | null = null;
  private lastSkillLevel: number | null = null;
  private lastThreads: number | null = null;
  private readyWaiters: Array<() => void> = [];
  private uciWaiters: Array<() => void> = [];
  private bookPos = new XiangqiPosition();

  getStatus(): WasmEngineStatus {
    return this.status;
  }

  subscribe(listener: (status: WasmEngineStatus) => void): () => void {
    this.listeners.add(listener);
    listener(this.status);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private setStatus(next: WasmEngineStatus): void {
    if (this.status === next) return;
    this.status = next;
    for (const listener of this.listeners) {
      listener(next);
    }
  }

  private handleLine = (rawLine: string): void => {
    const line = String(rawLine ?? '').trim();
    if (!line) return;

    if (line === 'uciok') {
      const waiters = this.uciWaiters.splice(0);
      for (const fn of waiters) fn();
      return;
    }

    if (line === 'readyok') {
      const waiters = this.readyWaiters.splice(0);
      for (const fn of waiters) fn();
      return;
    }

    const active = this.activeSearch;
    if (!active) return;

    if (line.startsWith('info ')) {
      const info = parseUciInfoLine(line);
      if (info) {
        if (typeof info.depth === 'number') active.depth = info.depth;
        if (typeof info.nodes === 'number') active.nodes = info.nodes;
        if (typeof info.scoreMate === 'number') {
          active.score = info.scoreMate > 0 ? MATE_SCORE - info.scoreMate : -MATE_SCORE - info.scoreMate;
        } else if (typeof info.scoreCp === 'number') {
          active.score = info.scoreCp;
        }
      }
      return;
    }

    if (line.startsWith('bestmove ')) {
      window.clearTimeout(active.timerId);
      this.activeSearch = null;
      if (active.cancelled) {
        active.resolve(null);
        return;
      }
      const token = line.split(/\s+/)[1] ?? '';
      if (!token || token === '(none)' || token === 'none') {
        active.resolve(null);
        return;
      }
      const move = uciToMove(active.board, active.side, token);
      if (!move) {
        active.resolve(null);
        return;
      }
      active.resolve({
        move,
        encodedMove: 0,
        score: active.score,
        depth: active.depth,
        nodes: active.nodes,
        elapsedMs: performance.now() - active.startedAt,
        source: 'search',
        backend: 'wasm',
        skillLevel: active.level,
      });
    }
  };

  private waitForUciOk(timeoutMs = 6000): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      const timer = window.setTimeout(() => {
        reject(new Error('WASM UCI handshake timed out'));
      }, timeoutMs);
      this.uciWaiters.push(() => {
        window.clearTimeout(timer);
        resolve();
      });
    });
  }

  private waitForReadyOk(timeoutMs = 6000): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      const timer = window.setTimeout(() => {
        reject(new Error('WASM readyok timed out'));
      }, timeoutMs);
      this.readyWaiters.push(() => {
        window.clearTimeout(timer);
        resolve();
      });
    });
  }

  async ensureReady(): Promise<FairyStockfishInstance | null> {
    if (this.instance) return this.instance;
    if (this.status === 'unavailable') return null;
    if (!isWasmEngineSupported()) {
      this.setStatus('unavailable');
      return null;
    }
    if (this.initPromise) return this.initPromise;

    this.setStatus('loading');
    this.initPromise = (async () => {
      try {
        const factory = await Promise.race([
          loadStockfishScript(),
          new Promise<never>((_, reject) =>
            window.setTimeout(() => reject(new Error('Script load timeout')), INIT_TIMEOUT_MS),
          ),
        ]);

        const sf = await Promise.race([
          factory({
            locateFile: (file: string) => `${WASM_BASE_PATH}${file}`,
            mainScriptUrlOrBlob: WASM_SCRIPT_URL,
          }),
          new Promise<never>((_, reject) =>
            window.setTimeout(() => reject(new Error('WASM init timeout')), INIT_TIMEOUT_MS),
          ),
        ]);

        sf.addMessageListener(this.handleLine);
        const uciDone = this.waitForUciOk();
        sf.postMessage('uci');
        await uciDone;

        sf.postMessage('setoption name UCI_Variant value xiangqi');
        sf.postMessage('setoption name Use NNUE value false');
        sf.postMessage('setoption name Hash value 32');
        sf.postMessage('setoption name Threads value 1');
        this.lastThreads = 1;
        this.lastSkillLevel = 20;

        const readyDone = this.waitForReadyOk();
        sf.postMessage('isready');
        await readyDone;

        this.instance = sf;
        this.setStatus('ready');
        return sf;
      } catch {
        this.setStatus('unavailable');
        return null;
      } finally {
        this.initPromise = null;
      }
    })();

    return this.initPromise;
  }

  preload(): void {
    if (this.status === 'idle' && isWasmEngineSupported()) {
      void this.ensureReady();
    }
  }

  cancel(): void {
    if (this.activeSearch) {
      const current = this.activeSearch;
      current.cancelled = true;
      window.clearTimeout(current.timerId);
      this.activeSearch = null;
      try {
        this.instance?.postMessage('stop');
      } catch {
        // Ignore stop errors
      }
      current.resolve(null);
    }
  }

  reset(): void {
    this.cancel();
    if (this.instance) {
      try {
        this.instance.postMessage('ucinewgame');
        this.instance.postMessage('isready');
      } catch {
        // Ignore reset errors
      }
    }
  }

  async search(params: {
    board: BoardGrid;
    side: Side;
    profile: SkillLevelProfile;
    uciMoves?: readonly string[];
    plyCount?: number;
  }): Promise<SearchResult | null> {
    const wasmCfg = params.profile.wasmConfig;
    if (!wasmCfg) return null;

    // Opening book check first for natural, authentic Xiangqi openings
    const ply = params.plyCount ?? params.uciMoves?.length ?? 0;
    if (wasmCfg.maxBookPly > 0 && ply < wasmCfg.maxBookPly) {
      this.bookPos.loadFromGrid(params.board, params.side);
      const bookEnc = lookupOpeningMove(this.bookPos, wasmCfg.maxBookPly, wasmCfg.bookRandomness);
      if (bookEnc !== 0 && this.bookPos.isLegalMove(bookEnc)) {
        const move = decodeMove(params.board, bookEnc);
        if (move) {
          return {
            move,
            encodedMove: bookEnc,
            score: 0,
            depth: 0,
            nodes: 0,
            elapsedMs: 1,
            source: 'book',
            backend: 'wasm',
            skillLevel: params.profile.level,
          };
        }
      }
    }

    const sf = await this.ensureReady();
    if (!sf) return null;

    this.cancel();

    const maxHwThreads =
      typeof navigator !== 'undefined' && typeof navigator.hardwareConcurrency === 'number'
        ? Math.max(1, Math.min(2, Math.floor(navigator.hardwareConcurrency / 2)))
        : 1;
    const targetThreads = Math.min(wasmCfg.threads, maxHwThreads);

    if (this.lastThreads !== targetThreads) {
      sf.postMessage(`setoption name Threads value ${targetThreads}`);
      this.lastThreads = targetThreads;
    }

    if (this.lastSkillLevel !== wasmCfg.skillLevel) {
      sf.postMessage(`setoption name Skill Level value ${wasmCfg.skillLevel}`);
      this.lastSkillLevel = wasmCfg.skillLevel;
    }

    try {
      const readyPromise = this.waitForReadyOk(3000);
      sf.postMessage('isready');
      await readyPromise;
    } catch {
      return null;
    }

    const startedAt = performance.now();
    const fullmove = Math.floor(ply / 2) + 1;

    if (params.uciMoves && params.uciMoves.length > 0 && params.uciMoves.length === ply) {
      sf.postMessage(`position startpos moves ${params.uciMoves.join(' ')}`);
    } else {
      const fen = boardToXiangqiFen(params.board, params.side, fullmove);
      sf.postMessage(`position fen ${fen}`);
    }

    const goCmd =
      wasmCfg.nodes && wasmCfg.nodes > 0
        ? `go nodes ${wasmCfg.nodes} movetime ${wasmCfg.movetimeMs}`
        : `go movetime ${wasmCfg.movetimeMs}`;

    return new Promise<SearchResult | null>((resolve) => {
      const timerId = window.setTimeout(() => {
        if (this.activeSearch?.timerId === timerId) {
          this.cancel();
        }
      }, wasmCfg.movetimeMs + 3500);

      this.activeSearch = {
        resolve,
        board: params.board,
        side: params.side,
        level: params.profile.level,
        startedAt,
        depth: 0,
        nodes: 0,
        score: 0,
        timerId,
        cancelled: false,
      };

      sf.postMessage(goCmd);
    });
  }
}

export const wasmAiEngine = new FairyStockfishWasmClient();
