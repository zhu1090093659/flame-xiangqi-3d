import type { BoardGrid, Difficulty, Move, Side } from '../types';
import {
  chooseBestMoveDetailed,
  evaluatePlayerMoveQuality,
  resetSharedAiEngine,
  type MoveQualityResult,
  type PositionHashEntry,
  type SearchResult,
} from '../xiangqiAI';
import {
  difficultyToSkillLevel,
  getSkillLevelProfile,
  skillLevelToDifficulty,
} from './skillLevels';
import { isWasmEngineSupported, wasmAiEngine, type WasmEngineStatus } from './wasmEngine';
import type { AiWorkerRequest, AiWorkerResponse } from './worker';

interface PendingSearch {
  requestId: number;
  resolve: (result: SearchResult | null) => void;
}

interface PendingEval {
  requestId: number;
  resolve: (result: MoveQualityResult | null) => void;
}

class AiWorkerClient {
  private worker: Worker | null = null;
  private evalWorker: Worker | null = null;
  private nextRequestId = 1;
  private pending: PendingSearch | null = null;
  private pendingEval: PendingEval | null = null;
  private searchGeneration = 0;

  private ensureWorker(): Worker | null {
    if (typeof Worker === 'undefined') return null;
    if (this.worker) return this.worker;

    try {
      const w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
      w.onmessage = (event: MessageEvent<AiWorkerResponse>) => {
        const msg = event.data;
        if (msg.type !== 'result') return;
        if (this.pending && this.pending.requestId === msg.requestId) {
          const current = this.pending;
          this.pending = null;
          current.resolve(msg.result);
        }
      };
      w.onerror = () => {
        this.terminateWorker();
      };
      this.worker = w;
      return w;
    } catch {
      return null;
    }
  }

  private ensureEvalWorker(): Worker | null {
    if (typeof Worker === 'undefined') return null;
    if (this.evalWorker) return this.evalWorker;

    try {
      const w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
      w.onmessage = (event: MessageEvent<AiWorkerResponse>) => {
        const msg = event.data;
        if (msg.type !== 'eval_result') return;
        if (this.pendingEval && this.pendingEval.requestId === msg.requestId) {
          const current = this.pendingEval;
          this.pendingEval = null;
          current.resolve(msg.result);
        }
      };
      w.onerror = () => {
        if (this.pendingEval) {
          const p = this.pendingEval;
          this.pendingEval = null;
          p.resolve(null);
        }
        this.evalWorker?.terminate();
        this.evalWorker = null;
      };
      this.evalWorker = w;
      return w;
    } catch {
      return null;
    }
  }

  private terminateWorker(): void {
    if (this.pending) {
      const p = this.pending;
      this.pending = null;
      p.resolve(null);
    }
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
  }

  private searchViaTsWorker(params: {
    board: BoardGrid;
    side: Side;
    difficulty: Difficulty;
    skillLevel: number;
    historyHashes?: readonly PositionHashEntry[];
    plyCount?: number;
  }): Promise<SearchResult | null> {
    if (this.pending) {
      this.terminateWorker();
    }

    const worker = this.ensureWorker();
    if (!worker) {
      const result = chooseBestMoveDetailed(params.board, params.side, params.difficulty, {
        skillLevel: params.skillLevel,
        historyHashes: params.historyHashes,
        plyCount: params.plyCount,
      });
      return Promise.resolve(result);
    }

    const requestId = this.nextRequestId++;
    return new Promise<SearchResult | null>((resolve) => {
      this.pending = { requestId, resolve };
      const req: AiWorkerRequest = {
        type: 'search',
        requestId,
        board: params.board,
        side: params.side,
        difficulty: params.difficulty,
        skillLevel: params.skillLevel,
        historyHashes: params.historyHashes,
        plyCount: params.plyCount,
      };
      worker.postMessage(req);
    });
  }

  getWasmStatus(): WasmEngineStatus {
    return wasmAiEngine.getStatus();
  }

  subscribeWasmStatus(listener: (status: WasmEngineStatus) => void): () => void {
    return wasmAiEngine.subscribe(listener);
  }

  preloadHighTierEngine(skillLevel: number): void {
    const profile = getSkillLevelProfile(skillLevel);
    if (profile.preferredBackend === 'wasm' && isWasmEngineSupported()) {
      wasmAiEngine.preload();
    }
  }

  async search(params: {
    board: BoardGrid;
    side: Side;
    difficulty: Difficulty;
    skillLevel?: number;
    uciMoves?: readonly string[];
    historyHashes?: readonly PositionHashEntry[];
    plyCount?: number;
  }): Promise<SearchResult | null> {
    const generation = ++this.searchGeneration;
    const resolvedLevel =
      typeof params.skillLevel === 'number'
        ? getSkillLevelProfile(params.skillLevel).level
        : difficultyToSkillLevel(params.difficulty);
    const profile = getSkillLevelProfile(resolvedLevel);
    const effectiveDifficulty = skillLevelToDifficulty(resolvedLevel);

    // Route Lv 13-20 to lazy-loaded Fairy-Stockfish WASM when supported, falling back to TS seamlessly
    if (profile.preferredBackend === 'wasm' && isWasmEngineSupported()) {
      if (this.pending) {
        this.terminateWorker();
      }
      const wasmRes = await wasmAiEngine.search({
        board: params.board,
        side: params.side,
        profile,
        uciMoves: params.uciMoves,
        plyCount: params.plyCount,
      });
      if (generation !== this.searchGeneration) {
        return null;
      }
      if (wasmRes?.move) {
        return wasmRes;
      }
    }

    if (generation !== this.searchGeneration) {
      return null;
    }

    return this.searchViaTsWorker({
      board: params.board,
      side: params.side,
      difficulty: effectiveDifficulty,
      skillLevel: resolvedLevel,
      historyHashes: params.historyHashes,
      plyCount: params.plyCount,
    });
  }

  evaluatePlayerMove(
    boardBefore: BoardGrid,
    side: Side,
    playedMove: Move,
  ): Promise<MoveQualityResult | null> {
    const worker = this.ensureEvalWorker();
    if (!worker) {
      return Promise.resolve(evaluatePlayerMoveQuality(boardBefore, side, playedMove));
    }

    if (this.pendingEval) {
      const prev = this.pendingEval;
      this.pendingEval = null;
      prev.resolve(null);
    }

    const requestId = this.nextRequestId++;
    return new Promise<MoveQualityResult | null>((resolve) => {
      this.pendingEval = { requestId, resolve };
      const req: AiWorkerRequest = {
        type: 'eval_move',
        requestId,
        boardBefore,
        side,
        playedMove,
      };
      worker.postMessage(req);
    });
  }

  cancel(): void {
    this.searchGeneration++;
    wasmAiEngine.cancel();
    if (this.pending) {
      this.terminateWorker();
    }
  }

  reset(): void {
    this.cancel();
    wasmAiEngine.reset();
    resetSharedAiEngine();
    if (this.worker) {
      const req: AiWorkerRequest = { type: 'reset' };
      this.worker.postMessage(req);
    }
    if (this.evalWorker) {
      const req: AiWorkerRequest = { type: 'reset' };
      this.evalWorker.postMessage(req);
    }
  }
}

export const aiClient = new AiWorkerClient();
