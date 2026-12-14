import type { BoardGrid, Difficulty, Side } from '../types';
import {
  chooseBestMoveDetailed,
  resetSharedAiEngine,
  type PositionHashEntry,
  type SearchResult,
} from '../xiangqiAI';
import type { AiWorkerRequest, AiWorkerSearchResponse } from './worker';

interface PendingSearch {
  requestId: number;
  resolve: (result: SearchResult | null) => void;
}

class AiWorkerClient {
  private worker: Worker | null = null;
  private nextRequestId = 1;
  private pending: PendingSearch | null = null;

  private ensureWorker(): Worker | null {
    if (typeof Worker === 'undefined') return null;
    if (this.worker) return this.worker;

    try {
      const w = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
      w.onmessage = (event: MessageEvent<AiWorkerSearchResponse>) => {
        const msg = event.data;
        if (msg.type !== 'result') return;
        if (this.pending && this.pending.requestId === msg.requestId) {
          const current = this.pending;
          this.pending = null;
          current.resolve(msg.result);
        }
      };
      w.onerror = () => {
        // Recover cleanly on unexpected worker failure
        this.terminateWorker();
      };
      this.worker = w;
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

  search(params: {
    board: BoardGrid;
    side: Side;
    difficulty: Difficulty;
    historyHashes?: readonly PositionHashEntry[];
    plyCount?: number;
  }): Promise<SearchResult | null> {
    // Cancel any previous superseded search immediately
    if (this.pending) {
      this.terminateWorker();
    }

    const worker = this.ensureWorker();
    if (!worker) {
      // Graceful fallback when running outside browser Worker environment
      const result = chooseBestMoveDetailed(params.board, params.side, params.difficulty, {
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
        historyHashes: params.historyHashes,
        plyCount: params.plyCount,
      };
      worker.postMessage(req);
    });
  }

  cancel(): void {
    if (this.pending) {
      // Terminate in-flight worker computation immediately so next search starts with zero queue delay
      this.terminateWorker();
    }
  }

  reset(): void {
    this.cancel();
    resetSharedAiEngine();
    if (this.worker) {
      const req: AiWorkerRequest = { type: 'reset' };
      this.worker.postMessage(req);
    }
  }
}

export const aiClient = new AiWorkerClient();
