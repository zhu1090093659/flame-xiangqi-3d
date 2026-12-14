import type { BoardGrid, Difficulty, Side } from '../types';
import { XiangqiEngine, type PositionHashEntry, type SearchResult } from './engine';
import { lookupOpeningMove } from './openingBook';

export interface AiWorkerSearchRequest {
  type: 'search';
  requestId: number;
  board: BoardGrid;
  side: Side;
  difficulty: Difficulty;
  historyHashes?: readonly PositionHashEntry[];
  plyCount?: number;
}

export interface AiWorkerResetRequest {
  type: 'reset';
}

export type AiWorkerRequest = AiWorkerSearchRequest | AiWorkerResetRequest;

export interface AiWorkerSearchResponse {
  type: 'result';
  requestId: number;
  result: SearchResult;
}

const engine = new XiangqiEngine();

self.onmessage = (event: MessageEvent<AiWorkerRequest>) => {
  const msg = event.data;
  if (msg.type === 'reset') {
    engine.reset();
    return;
  }

  if (msg.type === 'search') {
    const result = engine.search(msg.board, msg.side, msg.difficulty, {
      historyHashes: msg.historyHashes,
      plyCount: msg.plyCount,
      bookLookup: lookupOpeningMove,
    });
    const response: AiWorkerSearchResponse = {
      type: 'result',
      requestId: msg.requestId,
      result,
    };
    self.postMessage(response);
  }
};
