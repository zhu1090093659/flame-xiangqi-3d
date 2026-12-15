import type { BoardGrid, Difficulty, Move, Side } from '../types';
import {
  XiangqiEngine,
  type MoveQualityResult,
  type PositionHashEntry,
  type SearchResult,
} from './engine';
import { lookupOpeningMove } from './openingBook';

export interface AiWorkerSearchRequest {
  type: 'search';
  requestId: number;
  board: BoardGrid;
  side: Side;
  difficulty: Difficulty;
  skillLevel?: number;
  historyHashes?: readonly PositionHashEntry[];
  plyCount?: number;
}

export interface AiWorkerEvalMoveRequest {
  type: 'eval_move';
  requestId: number;
  boardBefore: BoardGrid;
  side: Side;
  playedMove: Move;
}

export interface AiWorkerResetRequest {
  type: 'reset';
}

export type AiWorkerRequest =
  | AiWorkerSearchRequest
  | AiWorkerEvalMoveRequest
  | AiWorkerResetRequest;

export interface AiWorkerSearchResponse {
  type: 'result';
  requestId: number;
  result: SearchResult;
}

export interface AiWorkerEvalMoveResponse {
  type: 'eval_result';
  requestId: number;
  result: MoveQualityResult;
}

export type AiWorkerResponse = AiWorkerSearchResponse | AiWorkerEvalMoveResponse;

const engine = new XiangqiEngine();
const evalEngine = new XiangqiEngine();

self.onmessage = (event: MessageEvent<AiWorkerRequest>) => {
  const msg = event.data;
  if (msg.type === 'reset') {
    engine.reset();
    evalEngine.reset();
    return;
  }

  if (msg.type === 'search') {
    const result = engine.search(msg.board, msg.side, msg.difficulty, {
      skillLevel: msg.skillLevel,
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
    return;
  }

  if (msg.type === 'eval_move') {
    const result = evalEngine.evaluateMoveQuality(msg.boardBefore, msg.side, msg.playedMove);
    const response: AiWorkerEvalMoveResponse = {
      type: 'eval_result',
      requestId: msg.requestId,
      result,
    };
    self.postMessage(response);
  }
};
