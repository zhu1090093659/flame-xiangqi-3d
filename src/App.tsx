import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BattleHud } from './components/BattleHud';
import { CommunityModal, type CommunityTab } from './components/CommunityModal';
import { GameModals, type MatchSummary } from './components/GameModals';
import { HeroRosterModal } from './components/HeroRosterModal';
import { PKCutIn } from './components/PKCutIn';
import { SettingsModal } from './components/SettingsModal';
import { TitleScreen } from './components/TitleScreen';
import { generateBattleCallout } from './game/battleLines';
import { APP_VERSION, hasUnreadChangelog, markChangelogSeen } from './game/changelog';
import {
  initGuestSession,
  reportMatchFinish,
  sendSessionHeartbeat,
} from './game/communityApi';
import type { PlayerProfile } from './game/communityTypes';
import { getPieceChar } from './game/pieceArt';
import { computeMatchFinishBonus, computeStepScore } from './game/scoreRules';
import { type AudioSettings, soundEngine } from './game/soundEngine';
import type {
  BattleLogEntry,
  BoardGrid,
  BoardPos,
  CameraPreset,
  Difficulty,
  GameOutcome,
  GamePhase,
  Move,
  PieceType,
  Side,
} from './game/types';
import { aiClient } from './game/ai/client';
import { computePositionHash, type PositionHashEntry } from './game/xiangqiAI';
import {
  applyMove,
  cloneBoard,
  createInitialBoard,
  evaluateArmyForce,
  formatXiangqiNotation,
  getGameOutcome,
  getLegalMovesForSquare,
  isInCheck,
  oppositeSide,
} from './game/xiangqiRules';
import {
  clampMonsterOpacity,
  cycleMonsterOpacity,
  DEFAULT_MONSTER_OPACITY,
  loadSavedMonsterOpacity,
  saveMonsterOpacity,
} from './scene/boardInteraction';
import { XiangqiSceneController } from './scene/xiangqiScene';

interface HistorySnapshot {
  board: BoardGrid;
  turn: Side;
  turnCount: number;
  lastMove: { from: BoardPos; to: BoardPos } | null;
  redCaptured: string[];
  blackCaptured: string[];
  latestBattle: BattleLogEntry | null;
  positionHistory: PositionHashEntry[];
}

const INITIAL_OUTCOME: GameOutcome = { winner: null, reason: null };

function createMatchId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `m_${Date.now()}_${Math.random().toString(16).slice(2, 10)}`;
}

export default function App() {
  const autostart = useMemo(() => {
    if (typeof window === 'undefined') return false;
    return new URLSearchParams(window.location.search).get('autostart') === '1';
  }, []);

  const [phase, setPhase] = useState<GamePhase>(autostart ? 'playing' : 'title');
  const [playerSide, setPlayerSide] = useState<Side>('red');
  const [difficulty, setDifficulty] = useState<Difficulty>('normal');
  const [board, setBoard] = useState<BoardGrid>(() => createInitialBoard());
  const [positionHistory, setPositionHistory] = useState<PositionHashEntry[]>(() => [
    computePositionHash(board, 'red'),
  ]);
  const [turn, setTurn] = useState<Side>('red');
  const [turnCount, setTurnCount] = useState(1);
  const [selected, setSelected] = useState<BoardPos | null>(null);
  const [legalMoves, setLegalMoves] = useState<Move[]>([]);
  const [lastMove, setLastMove] = useState<{ from: BoardPos; to: BoardPos } | null>(null);
  const [redCaptured, setRedCaptured] = useState<string[]>([]);
  const [blackCaptured, setBlackCaptured] = useState<string[]>([]);
  const [latestBattle, setLatestBattle] = useState<BattleLogEntry | null>(null);
  const [cutInEvent, setCutInEvent] = useState<BattleLogEntry | null>(null);
  const [outcome, setOutcome] = useState<GameOutcome>(INITIAL_OUTCOME);
  const [history, setHistory] = useState<HistorySnapshot[]>([]);

  const [isAiThinking, setIsAiThinking] = useState(false);
  const [isAnimating, setIsAnimating] = useState(false);
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>('player');
  const [uiCollapsed, setUiCollapsed] = useState(false);
  const [rosterOpen, setRosterOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [communityOpen, setCommunityOpen] = useState(false);
  const [communityTab, setCommunityTab] = useState<CommunityTab>('leaderboard');
  const [communityRefreshNonce, setCommunityRefreshNonce] = useState(0);
  const [player, setPlayer] = useState<PlayerProfile | null>(null);
  const [myRank, setMyRank] = useState<number | null>(null);
  const [lastMatchSummary, setLastMatchSummary] = useState<MatchSummary | null>(null);
  const [audioSettings, setAudioSettings] = useState<AudioSettings>(() =>
    soundEngine.getSettings(),
  );
  const [monsterOpacity, setMonsterOpacity] = useState<number>(() => loadSavedMonsterOpacity());
  const [unreadChangelog, setUnreadChangelog] = useState<boolean>(() => hasUnreadChangelog());

  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<XiangqiSceneController | null>(null);
  const battleSeqRef = useRef(1);
  const cutInTimerRef = useRef<number | null>(null);
  const aiTimerRef = useRef<number | null>(null);
  const aiRequestSeqRef = useRef(0);
  const gameOverTimerRef = useRef<number | null>(null);
  const moveFlushTimerRef = useRef<number | null>(null);

  // Guest activity & match telemetry accumulators
  const pendingSecondsRef = useRef(0);
  const pendingMovesRef = useRef(0);
  const pendingChecksRef = useRef(0);
  const pendingCapturedTypesRef = useRef<PieceType[]>([]);
  const lastActivityAtRef = useRef(Date.now());
  const matchIdRef = useRef(createMatchId());
  const matchSecondsRef = useRef(0);
  const matchPlayerMovesRef = useRef(0);
  const matchPlayerCapturesRef = useRef(0);
  const matchStepScoreRef = useRef(0);
  const matchFinishedReportedRef = useRef(false);

  const stateRef = useRef({
    phase,
    board,
    positionHistory,
    turn,
    playerSide,
    difficulty,
    selected,
    legalMoves,
    isAiThinking,
    isAnimating,
    turnCount,
    redCaptured,
    blackCaptured,
    lastMove,
    latestBattle,
  });
  stateRef.current = {
    phase,
    board,
    positionHistory,
    turn,
    playerSide,
    difficulty,
    selected,
    legalMoves,
    isAiThinking,
    isAnimating,
    turnCount,
    redCaptured,
    blackCaptured,
    lastMove,
    latestBattle,
  };

  const armyForce = useMemo(() => evaluateArmyForce(board), [board]);
  const inCheckSide = useMemo<Side | null>(() => {
    if (phase !== 'playing') return null;
    if (isInCheck(board, 'red')) return 'red';
    if (isInCheck(board, 'black')) return 'black';
    return null;
  }, [board, phase]);

  // Sync document.body.dataset.state for accessibility & automated inspection
  useEffect(() => {
    document.body.dataset.state = phase;
  }, [phase]);

  // Dynamically shift BGM intensity: Title -> Battle -> Climax (Check or low-LP endgame!)
  useEffect(() => {
    if (phase === 'title') {
      soundEngine.setBgmMood('title');
      return;
    }
    if (phase === 'playing') {
      const isEndgame = Math.min(armyForce.redPercent, armyForce.blackPercent) <= 58;
      soundEngine.setBgmMood(inCheckSide || isEndgame ? 'climax' : 'battle');
    }
  }, [phase, inCheckSide, armyForce.redPercent, armyForce.blackPercent]);

  const flushHeartbeat = useCallback(async (useBeacon = false): Promise<boolean> => {
    const deltaSeconds = pendingSecondsRef.current;
    const deltaMoves = pendingMovesRef.current;
    const deltaChecks = pendingChecksRef.current;
    const capturedTypes = pendingCapturedTypesRef.current;

    if (deltaSeconds <= 0 && deltaMoves <= 0) {
      return false;
    }

    pendingSecondsRef.current = 0;
    pendingMovesRef.current = 0;
    pendingChecksRef.current = 0;
    pendingCapturedTypesRef.current = [];

    try {
      const res = await sendSessionHeartbeat(
        {
          deltaSeconds,
          deltaMoves,
          deltaChecks,
          capturedTypes,
          side: stateRef.current.playerSide,
          difficulty: stateRef.current.difficulty,
        },
        useBeacon,
      );
      if (res) {
        setPlayer(res.player);
        setMyRank(res.myRank);
      }
      return true;
    } catch {
      if (!useBeacon) {
        pendingSecondsRef.current += deltaSeconds;
        pendingMovesRef.current += deltaMoves;
        pendingChecksRef.current += deltaChecks;
        pendingCapturedTypesRef.current = [...capturedTypes, ...pendingCapturedTypesRef.current];
      }
      return false;
    }
  }, []);

  // Auto-provision guest identity on initial entry
  useEffect(() => {
    let active = true;
    void initGuestSession(stateRef.current.playerSide, stateRef.current.difficulty)
      .then((res) => {
        if (!active) return;
        setPlayer(res.player);
        setMyRank(res.myRank);
      })
      .catch(() => {
        // Degrade silently when backend is unreachable
      });
    return () => {
      active = false;
    };
  }, []);

  // Active play-time ticker + periodic heartbeat + pagehide beacon flush
  useEffect(() => {
    const markActivity = () => {
      lastActivityAtRef.current = Date.now();
    };

    window.addEventListener('pointerdown', markActivity, { passive: true });
    window.addEventListener('keydown', markActivity, { passive: true });
    window.addEventListener('wheel', markActivity, { passive: true });

    const secondTimer = window.setInterval(() => {
      if (document.visibilityState !== 'visible') return;
      const now = Date.now();
      const isPlaying = stateRef.current.phase === 'playing';
      const recentlyActive = now - lastActivityAtRef.current <= 90_000;
      if (isPlaying || recentlyActive) {
        pendingSecondsRef.current += 1;
        if (isPlaying) {
          matchSecondsRef.current += 1;
        }
      }
    }, 1000);

    const heartbeatTimer = window.setInterval(() => {
      void flushHeartbeat(false);
    }, 25_000);

    const onVisibilityChange = () => {
      if (document.visibilityState === 'hidden') {
        void flushHeartbeat(true);
      } else {
        lastActivityAtRef.current = Date.now();
      }
    };

    const onPageHide = () => {
      void flushHeartbeat(true);
    };

    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('pagehide', onPageHide);

    return () => {
      window.clearInterval(secondTimer);
      window.clearInterval(heartbeatTimer);
      window.removeEventListener('pointerdown', markActivity);
      window.removeEventListener('keydown', markActivity);
      window.removeEventListener('wheel', markActivity);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pagehide', onPageHide);
      if (moveFlushTimerRef.current !== null) {
        window.clearTimeout(moveFlushTimerRef.current);
        moveFlushTimerRef.current = null;
      }
    };
  }, [flushHeartbeat]);

  const handlePlayerUpdated = useCallback((nextPlayer: PlayerProfile, nextRank: number | null) => {
    setPlayer(nextPlayer);
    setMyRank(nextRank);
  }, []);

  const handleChangelogSeen = useCallback(() => {
    markChangelogSeen();
    setUnreadChangelog(false);
  }, []);

  const handleOpenSettings = useCallback(() => {
    setRosterOpen(false);
    setCommunityOpen(false);
    setSettingsOpen(true);
    sceneRef.current?.cancelDrag(false);
  }, []);

  const handleOpenCommunity = useCallback(
    (tab: CommunityTab = 'leaderboard') => {
      setRosterOpen(false);
      setSettingsOpen(false);
      setCommunityTab(tab);
      setCommunityOpen(true);
      if (tab === 'changelog') {
        handleChangelogSeen();
      }
      void flushHeartbeat(false).then((flushed) => {
        if (flushed) {
          setCommunityRefreshNonce((prev) => prev + 1);
        }
      });
    },
    [flushHeartbeat, handleChangelogSeen],
  );

  // Unlock Web Audio + start BGM smoothly on first user interaction anywhere
  useEffect(() => {
    const unlock = () => {
      soundEngine.unlockAndStartBgm(stateRef.current.phase === 'title' ? 'title' : 'battle');
    };
    window.addEventListener('pointerdown', unlock, { once: true });
    window.addEventListener('keydown', unlock, { once: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, []);

  const clearPendingTimers = useCallback(() => {
    aiRequestSeqRef.current++;
    aiClient.cancel();
    if (aiTimerRef.current !== null) {
      window.clearTimeout(aiTimerRef.current);
      aiTimerRef.current = null;
    }
    if (cutInTimerRef.current !== null) {
      window.clearTimeout(cutInTimerRef.current);
      cutInTimerRef.current = null;
    }
    if (gameOverTimerRef.current !== null) {
      window.clearTimeout(gameOverTimerRef.current);
      gameOverTimerRef.current = null;
    }
  }, []);

  const executeMove = useCallback(
    (move: Move, options?: { fromWorldPos?: { x: number; y: number; z: number } }) => {
      const s = stateRef.current;
      if (s.isAnimating || s.phase !== 'playing') return;

    const snapshot: HistorySnapshot = {
      board: cloneBoard(s.board),
      turn: s.turn,
      turnCount: s.turnCount,
      lastMove: s.lastMove,
      redCaptured: [...s.redCaptured],
      blackCaptured: [...s.blackCaptured],
      latestBattle: s.latestBattle,
      positionHistory: [...s.positionHistory],
    };

    const nextBoard = applyMove(s.board, move);
    const nextTurn = oppositeSide(s.turn);
    const nextOutcome = getGameOutcome(nextBoard, nextTurn);
    const causesCheck = isInCheck(nextBoard, nextTurn);
    const isCheckmate = nextOutcome.winner !== null;
    const nextPosHash = computePositionHash(nextBoard, nextTurn);

    // Track player step score & telemetry for leaderboard
    if (move.piece.side === s.playerSide) {
      const capturedTypes = move.captured ? [move.captured.type] : [];
      const moveScore = computeStepScore({
        moves: 1,
        capturedTypes,
        checks: causesCheck ? 1 : 0,
      });

      pendingMovesRef.current += 1;
      matchPlayerMovesRef.current += 1;
      matchStepScoreRef.current += moveScore;
      if (move.captured) {
        pendingCapturedTypesRef.current.push(move.captured.type);
        matchPlayerCapturesRef.current += 1;
      }
      if (causesCheck) {
        pendingChecksRef.current += 1;
      }

      setPlayer((prev) =>
        prev
          ? {
              ...prev,
              totalScore: prev.totalScore + moveScore,
              movesMade: prev.movesMade + 1,
              capturesMade: prev.capturesMade + capturedTypes.length,
            }
          : prev,
      );

      if (!isCheckmate) {
        if (moveFlushTimerRef.current !== null) {
          window.clearTimeout(moveFlushTimerRef.current);
        }
        moveFlushTimerRef.current = window.setTimeout(() => {
          moveFlushTimerRef.current = null;
          void flushHeartbeat(false);
        }, 4000);
      }
    }

    const notation = formatXiangqiNotation(move);
    const callout = generateBattleCallout(move, {
      isCheck: causesCheck,
      isCheckmate,
      turnNumber: s.turnCount,
    });

    const entry: BattleLogEntry = {
      id: battleSeqRef.current++,
      turnNumber: s.turnCount,
      side: move.piece.side,
      pieceType: move.piece.type,
      pieceChar: callout.pieceChar,
      heroTitle: callout.heroTitle,
      notation,
      skillName: callout.skillName,
      dialogue: callout.dialogue,
      intensity: callout.intensity,
      capturedChar: callout.capturedChar,
      capturedTitle: callout.capturedTitle,
      damageNumber: callout.damageNumber,
      isCheck: causesCheck,
      isCheckmate,
    };

    setHistory((prev) => [...prev.slice(-24), snapshot]);
    setSelected(null);
    setLegalMoves([]);
    setIsAnimating(true);
    setLatestBattle(entry);
    sceneRef.current?.setSelection(null, []);

    // High-impact PK Cut-In + synchronized anime slash swoosh!
    if (
      callout.intensity === 'capture' ||
      callout.intensity === 'cannonBlast' ||
      callout.intensity === 'check' ||
      callout.intensity === 'checkmate'
    ) {
      soundEngine.playCutIn(callout.intensity);
      setCutInEvent(entry);
      if (cutInTimerRef.current !== null) window.clearTimeout(cutInTimerRef.current);
      cutInTimerRef.current = window.setTimeout(() => {
        setCutInEvent(null);
        cutInTimerRef.current = null;
      }, 1500);
    }

    // Fire plasma cannon charge & muzzle launch sound right when cannon fires!
    if (callout.intensity === 'cannonBlast' && move.captured) {
      soundEngine.playCannonLaunch();
    }

    const finishMove = () => {
      setBoard(nextBoard);
      setPositionHistory((prev) => [...prev.slice(-199), nextPosHash]);
      setTurn(nextTurn);
      setTurnCount((prev) => prev + 1);
      setLastMove({ from: move.from, to: move.to });
      if (move.captured) {
        const capChar = getPieceChar(move.captured.type, move.captured.side);
        if (move.captured.side === 'red') {
          setRedCaptured((prev) => [...prev, capChar]);
        } else {
          setBlackCaptured((prev) => [...prev, capChar]);
        }
      }
      sceneRef.current?.syncBoard(nextBoard);
      sceneRef.current?.setLastMove(move.from, move.to);
      setIsAnimating(false);

      if (nextOutcome.winner) {
        setOutcome(nextOutcome);
        const didPlayerWin = nextOutcome.winner === stateRef.current.playerSide;

        if (!matchFinishedReportedRef.current) {
          matchFinishedReportedRef.current = true;
          if (moveFlushTimerRef.current !== null) {
            window.clearTimeout(moveFlushTimerRef.current);
            moveFlushTimerRef.current = null;
          }

          const finalForce = evaluateArmyForce(nextBoard);
          const remainingLp =
            stateRef.current.playerSide === 'red' ? finalForce.red : finalForce.black;
          const durationSeconds = Math.max(1, matchSecondsRef.current);
          const turnsFinished = s.turnCount + 1;
          const result: 'win' | 'loss' = didPlayerWin ? 'win' : 'loss';
          const reason = nextOutcome.reason ?? 'checkmate';

          const pendingSeconds = pendingSecondsRef.current;
          const pendingMoves = pendingMovesRef.current;
          const pendingChecks = pendingChecksRef.current;
          const pendingCapturedTypes = pendingCapturedTypesRef.current;
          pendingSecondsRef.current = 0;
          pendingMovesRef.current = 0;
          pendingChecksRef.current = 0;
          pendingCapturedTypesRef.current = [];

          const estimatedBonus = computeMatchFinishBonus({
            result,
            difficulty: stateRef.current.difficulty,
            turns: turnsFinished,
            playerMoves: matchPlayerMovesRef.current,
            remainingLp,
          });
          setLastMatchSummary({
            score: matchStepScoreRef.current + estimatedBonus,
            bonus: estimatedBonus,
            durationSeconds,
          });

          void reportMatchFinish({
            matchId: matchIdRef.current,
            side: stateRef.current.playerSide,
            difficulty: stateRef.current.difficulty,
            result,
            reason,
            turns: turnsFinished,
            playerMoves: matchPlayerMovesRef.current,
            captures: matchPlayerCapturesRef.current,
            remainingLp,
            durationSeconds,
            inMatchStepScore: matchStepScoreRef.current,
            pendingSeconds,
            pendingMoves,
            pendingChecks,
            pendingCapturedTypes,
          })
            .then((res) => {
              if (!res) return;
              setPlayer(res.player);
              setMyRank(res.myRank);
              setLastMatchSummary({
                score: res.matchTotalScore,
                bonus: res.bonusAwarded,
                durationSeconds,
              });
            })
            .catch(() => {
              // Keep optimistic summary on network failure
            });
        }

        gameOverTimerRef.current = window.setTimeout(() => {
          soundEngine.playGameOver(didPlayerWin);
          setPhase('gameover');
          gameOverTimerRef.current = null;
        }, 620);
      }
    };

    const onImpact = () => {
      soundEngine.playMove(callout.intensity, move.piece.type, move.captured?.type ?? null);
      soundEngine.speakBattleLine(callout.dialogue, move.piece.side);
    };

    if (sceneRef.current) {
      sceneRef.current.playMoveAnimation(
        move,
        callout.intensity,
        onImpact,
        finishMove,
        options?.fromWorldPos,
      );
    } else {
      onImpact();
      finishMove();
    }
  }, [flushHeartbeat]);

  const handleSquareClick = useCallback(
    (pos: BoardPos) => {
      const s = stateRef.current;
      if (s.phase !== 'playing' || s.isAnimating || s.isAiThinking) return;
      if (s.turn !== s.playerSide) return;

      if (s.selected) {
        const chosen = s.legalMoves.find((m) => m.to.row === pos.row && m.to.col === pos.col);
        if (chosen) {
          executeMove(chosen);
          return;
        }
      }

      const clickedPiece = s.board[pos.row]?.[pos.col];
      if (clickedPiece && clickedPiece.side === s.turn) {
        const moves = getLegalMovesForSquare(s.board, pos.row, pos.col);
        setSelected(pos);
        setLegalMoves(moves);
        sceneRef.current?.setSelection(pos, moves);
        soundEngine.playSelect();
      } else {
        setSelected(null);
        setLegalMoves([]);
        sceneRef.current?.setSelection(null, []);
      }
    },
    [executeMove],
  );

  const handlePieceDragQuery = useCallback((pos: BoardPos): Move[] | null => {
    const s = stateRef.current;
    if (s.phase !== 'playing' || s.isAnimating || s.isAiThinking) return null;
    if (s.turn !== s.playerSide) return null;
    const piece = s.board[pos.row]?.[pos.col];
    if (!piece || piece.side !== s.turn) return null;
    return getLegalMovesForSquare(s.board, pos.row, pos.col);
  }, []);

  const handlePieceDragStart = useCallback((pos: BoardPos, moves: Move[]) => {
    const s = stateRef.current;
    if (s.phase !== 'playing' || s.isAnimating || s.isAiThinking) return;
    if (s.turn !== s.playerSide) return;
    const alreadySelected =
      s.selected !== null && s.selected.row === pos.row && s.selected.col === pos.col;
    setSelected(pos);
    setLegalMoves(moves);
    sceneRef.current?.setSelection(pos, moves);
    if (!alreadySelected) {
      soundEngine.playSelect();
    }
  }, []);

  const handlePieceDragMove = useCallback(
    (move: Move, dropWorldPos: { x: number; y: number; z: number }) => {
      const s = stateRef.current;
      if (s.phase !== 'playing' || s.isAnimating || s.isAiThinking) return;
      if (s.turn !== s.playerSide) return;
      const piece = s.board[move.from.row]?.[move.from.col];
      if (!piece || piece.side !== s.turn) return;
      const legal = getLegalMovesForSquare(s.board, move.from.row, move.from.col);
      const verified = legal.find(
        (m) => m.to.row === move.to.row && m.to.col === move.to.col,
      );
      if (verified) {
        executeMove(verified, { fromWorldPos: dropWorldPos });
      }
    },
    [executeMove],
  );

  const handleSquareClickRef = useRef(handleSquareClick);
  handleSquareClickRef.current = handleSquareClick;
  const handlePieceDragQueryRef = useRef(handlePieceDragQuery);
  handlePieceDragQueryRef.current = handlePieceDragQuery;
  const handlePieceDragStartRef = useRef(handlePieceDragStart);
  handlePieceDragStartRef.current = handlePieceDragStart;
  const handlePieceDragMoveRef = useRef(handlePieceDragMove);
  handlePieceDragMoveRef.current = handlePieceDragMove;
  const monsterOpacityRef = useRef(monsterOpacity);
  monsterOpacityRef.current = monsterOpacity;

  // Mount Three.js WebGL scene ONCE outside HUD reconciliation
  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;
    const ctrl = new XiangqiSceneController(mount, {
      onSquareClick: (pos) => handleSquareClickRef.current(pos),
      onPieceDragQuery: (pos) => handlePieceDragQueryRef.current(pos),
      onPieceDragStart: (pos, moves) => handlePieceDragStartRef.current(pos, moves),
      onPieceDragMove: (move, dropWorldPos) =>
        handlePieceDragMoveRef.current(move, dropWorldPos),
    });
    sceneRef.current = ctrl;
    ctrl.setMonsterOpacity(monsterOpacityRef.current);
    ctrl.syncBoard(stateRef.current.board);
    ctrl.setTitleMode(stateRef.current.phase === 'title');
    ctrl.setPlayerSide(stateRef.current.playerSide);
    if (stateRef.current.phase !== 'title') {
      ctrl.applyCameraPreset('player', false);
    }

    return () => {
      clearPendingTimers();
      ctrl.dispose();
      sceneRef.current = null;
    };
  }, [clearPendingTimers]);

  // Sync monster translucency to 3D scene and persist user preference
  useEffect(() => {
    sceneRef.current?.setMonsterOpacity(monsterOpacity);
    saveMonsterOpacity(monsterOpacity);
  }, [monsterOpacity]);

  // Cancel any in-flight AI search or active drag if we leave playing phase (pause, title, gameover)
  useEffect(() => {
    if (phase !== 'playing') {
      sceneRef.current?.cancelDrag(false);
      aiRequestSeqRef.current++;
      aiClient.cancel();
      if (aiTimerRef.current !== null) {
        window.clearTimeout(aiTimerRef.current);
        aiTimerRef.current = null;
      }
      setIsAiThinking(false);
    }
  }, [phase]);

  // Trigger AI move automatically in Web Worker when it's AI's turn in 'playing'
  useEffect(() => {
    if (phase !== 'playing' || isAnimating || outcome.winner) return;
    if (turn === playerSide) return;

    let cancelled = false;
    const reqSeq = ++aiRequestSeqRef.current;
    const startedAt = performance.now();
    const current = stateRef.current;

    setIsAiThinking(true);

    void aiClient
      .search({
        board: current.board,
        side: current.turn,
        difficulty: current.difficulty,
        historyHashes: current.positionHistory,
        plyCount: Math.max(0, current.turnCount - 1),
      })
      .then((res) => {
        if (cancelled || reqSeq !== aiRequestSeqRef.current) return;
        const elapsed = performance.now() - startedAt;
        const remaining = Math.max(0, 300 - elapsed);

        const commit = () => {
          if (cancelled || reqSeq !== aiRequestSeqRef.current) return;
          aiTimerRef.current = null;
          setIsAiThinking(false);
          const latest = stateRef.current;
          if (latest.phase !== 'playing' || latest.isAnimating) return;
          if (res?.move) {
            executeMove(res.move);
          }
        };

        if (remaining > 16) {
          aiTimerRef.current = window.setTimeout(commit, remaining);
        } else {
          commit();
        }
      });

    return () => {
      cancelled = true;
      aiRequestSeqRef.current++;
      aiClient.cancel();
      if (aiTimerRef.current !== null) {
        window.clearTimeout(aiTimerRef.current);
        aiTimerRef.current = null;
      }
      setIsAiThinking(false);
    };
  }, [phase, turn, playerSide, difficulty, isAnimating, outcome.winner, executeMove]);

  const startFreshGame = useCallback(
    (sideOverride?: Side) => {
      clearPendingTimers();
      aiClient.reset();
      void flushHeartbeat(false);
      matchIdRef.current = createMatchId();
      matchSecondsRef.current = 0;
      matchPlayerMovesRef.current = 0;
      matchPlayerCapturesRef.current = 0;
      matchStepScoreRef.current = 0;
      matchFinishedReportedRef.current = false;
      setLastMatchSummary(null);
      const targetSide = sideOverride ?? playerSide;
      const freshBoard = createInitialBoard();

      setBoard(freshBoard);
      setPositionHistory([computePositionHash(freshBoard, 'red')]);
      setTurn('red');
      setTurnCount(1);
      setSelected(null);
      setLegalMoves([]);
      setLastMove(null);
      setRedCaptured([]);
      setBlackCaptured([]);
      setLatestBattle(null);
      setCutInEvent(null);
      setOutcome(INITIAL_OUTCOME);
      setHistory([]);
      setIsAiThinking(false);
      setIsAnimating(false);
      setRosterOpen(false);
      setSettingsOpen(false);
      setCommunityOpen(false);
      setPhase('playing');

      soundEngine.unlockAndStartBgm('battle');
      soundEngine.playDuelStart();

      if (document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      }

      if (sceneRef.current) {
        sceneRef.current.syncBoard(freshBoard);
        sceneRef.current.setSelection(null, []);
        sceneRef.current.setLastMove(null, null);
        sceneRef.current.setPlayerSide(targetSide);
        sceneRef.current.setTitleMode(false);
        sceneRef.current.applyCameraPreset('player', true);
      }
      setCameraPreset('player');
    },
    [clearPendingTimers, flushHeartbeat, playerSide],
  );

  const handleAiMoveNow = useCallback(() => {
    const s = stateRef.current;
    if (s.phase !== 'playing' || s.isAnimating || s.isAiThinking) return;
    const reqSeq = ++aiRequestSeqRef.current;
    setIsAiThinking(true);

    void aiClient
      .search({
        board: s.board,
        side: s.turn,
        difficulty: s.difficulty,
        historyHashes: s.positionHistory,
        plyCount: Math.max(0, s.turnCount - 1),
      })
      .then((res) => {
        if (reqSeq !== aiRequestSeqRef.current) return;
        setIsAiThinking(false);
        const latest = stateRef.current;
        if (latest.phase !== 'playing' || latest.isAnimating) return;
        if (res?.move) {
          executeMove(res.move);
        }
      });
  }, [executeMove]);

  const handleUndo = useCallback(() => {
    if (isAnimating || isAiThinking || history.length === 0) return;
    clearPendingTimers();
    let targetIndex = history.length - 1;
    if (history.length >= 2 && history[targetIndex].turn !== playerSide) {
      targetIndex = history.length - 2;
    }
    const snap = history[targetIndex];
    setHistory((prev) => prev.slice(0, targetIndex));
    setBoard(snap.board);
    setPositionHistory(snap.positionHistory);
    setTurn(snap.turn);
    setTurnCount(snap.turnCount);
    setLastMove(snap.lastMove);
    setRedCaptured(snap.redCaptured);
    setBlackCaptured(snap.blackCaptured);
    setLatestBattle(snap.latestBattle);
    setCutInEvent(null);
    setSelected(null);
    setLegalMoves([]);
    setOutcome(INITIAL_OUTCOME);

    sceneRef.current?.syncBoard(snap.board);
    sceneRef.current?.setSelection(null, []);
    sceneRef.current?.setLastMove(snap.lastMove?.from ?? null, snap.lastMove?.to ?? null);
  }, [clearPendingTimers, history, isAiThinking, isAnimating, playerSide]);

  const handleCameraPreset = useCallback((preset: CameraPreset) => {
    setCameraPreset(preset);
    sceneRef.current?.applyCameraPreset(preset, true);
  }, []);

  const handleReturnTitle = useCallback(() => {
    clearPendingTimers();
    setRosterOpen(false);
    setCutInEvent(null);
    setPhase('title');
    soundEngine.setBgmMood('title');
    sceneRef.current?.setTitleMode(true);
  }, [clearPendingTimers]);

  const handleToggleMute = useCallback(() => {
    setAudioSettings((prev) => {
      const nextMuted = !prev.muted;
      soundEngine.setMuted(nextMuted);
      return soundEngine.getSettings();
    });
  }, []);

  const handleToggleBgm = useCallback(() => {
    setAudioSettings((prev) => {
      const nextBgm = !prev.bgmEnabled;
      soundEngine.setBgmEnabled(nextBgm);
      if (nextBgm && !soundEngine.isMuted()) {
        soundEngine.unlockAndStartBgm(stateRef.current.phase === 'title' ? 'title' : 'battle');
      }
      return soundEngine.getSettings();
    });
  }, []);

  const handleToggleVoice = useCallback(() => {
    setAudioSettings((prev) => {
      soundEngine.setVoiceEnabled(!prev.voiceEnabled);
      return soundEngine.getSettings();
    });
  }, []);

  const handleMasterVolumeChange = useCallback((value: number) => {
    soundEngine.setMasterVolume(value);
    if (value > 0 && soundEngine.isMuted()) {
      soundEngine.setMuted(false);
    }
    setAudioSettings(soundEngine.getSettings());
  }, []);

  const handleBgmVolumeChange = useCallback((value: number) => {
    soundEngine.setBgmVolume(value);
    if (value > 0 && !soundEngine.isBgmEnabled()) {
      soundEngine.setBgmEnabled(true);
    }
    if (value > 0 && !soundEngine.isMuted()) {
      soundEngine.unlockAndStartBgm(stateRef.current.phase === 'title' ? 'title' : 'battle');
    }
    setAudioSettings(soundEngine.getSettings());
  }, []);

  const handleSfxVolumeChange = useCallback((value: number) => {
    soundEngine.setSfxVolume(value);
    setAudioSettings(soundEngine.getSettings());
  }, []);

  const handleMonsterOpacityChange = useCallback((next: number) => {
    setMonsterOpacity(clampMonsterOpacity(next));
  }, []);

  const handleCycleMonsterOpacity = useCallback(() => {
    setMonsterOpacity((prev) => cycleMonsterOpacity(prev));
  }, []);

  const handleResetSettings = useCallback(() => {
    const nextAudio = soundEngine.resetSettings();
    setAudioSettings(nextAudio);
    setMonsterOpacity(DEFAULT_MONSTER_OPACITY);
  }, []);

  // Global keyboard shortcuts (Title Enter/Space, Pause Esc/P, Hide HUD H, Opacity T, Mute M, BGM B, Camera 1-4)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;

      const target = e.target as HTMLElement | null;
      if (
        communityOpen ||
        settingsOpen ||
        (target &&
          (target.tagName === 'INPUT' ||
            target.tagName === 'TEXTAREA' ||
            target.tagName === 'SELECT' ||
            target.isContentEditable))
      ) {
        return;
      }

      if (phase === 'title' && !rosterOpen) {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          startFreshGame();
        }
        return;
      }

      if (e.key === 'Escape') {
        if (rosterOpen) {
          setRosterOpen(false);
          return;
        }
        if (phase === 'playing') {
          setPhase('paused');
        } else if (phase === 'paused') {
          setPhase('playing');
        }
        return;
      }

      if (rosterOpen) return;

      if (phase === 'playing' || phase === 'paused') {
        const lower = e.key.toLowerCase();
        if (lower === 'p') {
          setPhase((prev) => (prev === 'playing' ? 'paused' : 'playing'));
        } else if (lower === 'h' && phase === 'playing') {
          setUiCollapsed((prev) => !prev);
        } else if (lower === 'm') {
          handleToggleMute();
        } else if (lower === 'b') {
          handleToggleBgm();
        } else if (lower === 't') {
          handleCycleMonsterOpacity();
        } else if (phase === 'playing') {
          if (e.key === '1') handleCameraPreset('player');
          else if (e.key === '2') handleCameraPreset('top');
          else if (e.key === '3') handleCameraPreset('side');
          else if (e.key === '4') handleCameraPreset('arena');
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    phase,
    rosterOpen,
    settingsOpen,
    communityOpen,
    startFreshGame,
    handleToggleMute,
    handleToggleBgm,
    handleCycleMonsterOpacity,
    handleCameraPreset,
  ]);

  return (
    <main className="app-shell">
      <div
        ref={canvasMountRef}
        className="canvas-mount"
        data-testid="xiangqi-canvas"
      />

      {phase === 'title' && (
        <TitleScreen
          playerSide={playerSide}
          difficulty={difficulty}
          player={player}
          myRank={myRank}
          hasUnreadChangelog={unreadChangelog}
          onSelectSide={(s) => {
            setPlayerSide(s);
            sceneRef.current?.setPlayerSide(s);
          }}
          onSelectDifficulty={setDifficulty}
          onStart={() => startFreshGame()}
          onOpenRoster={() => setRosterOpen(true)}
          onOpenCommunity={() => handleOpenCommunity('leaderboard')}
          onOpenChangelog={() => handleOpenCommunity('changelog')}
          onOpenSettings={handleOpenSettings}
        />
      )}

      {(phase === 'playing' || phase === 'paused') && (
        <BattleHud
          turn={turn}
          playerSide={playerSide}
          turnCount={turnCount}
          isAiThinking={isAiThinking}
          isAnimating={isAnimating}
          inCheckSide={inCheckSide}
          armyForce={armyForce}
          latestBattle={latestBattle}
          cameraPreset={cameraPreset}
          monsterOpacity={monsterOpacity}
          uiCollapsed={uiCollapsed}
          muted={audioSettings.muted}
          bgmEnabled={audioSettings.bgmEnabled}
          voiceEnabled={audioSettings.voiceEnabled}
          canUndo={history.length > 0}
          redCapturedChars={redCaptured}
          blackCapturedChars={blackCaptured}
          onCameraPreset={handleCameraPreset}
          onCycleMonsterOpacity={handleCycleMonsterOpacity}
          onAiMoveNow={handleAiMoveNow}
          onUndo={handleUndo}
          onNewGame={() => startFreshGame()}
          onOpenRoster={() => setRosterOpen(true)}
          onOpenCommunity={() => handleOpenCommunity('leaderboard')}
          onOpenSettings={handleOpenSettings}
          onToggleCollapse={() => setUiCollapsed((prev) => !prev)}
          onToggleMute={handleToggleMute}
          onToggleBgm={handleToggleBgm}
          onToggleVoice={handleToggleVoice}
          onOpenPause={() => setPhase('paused')}
        />
      )}

      {phase === 'playing' && <PKCutIn event={cutInEvent} />}

      <GameModals
        phase={phase}
        outcome={outcome}
        playerSide={playerSide}
        turnCount={turnCount}
        capturedTotal={redCaptured.length + blackCaptured.length}
        armyForce={armyForce}
        monsterOpacity={monsterOpacity}
        matchSummary={lastMatchSummary}
        myRank={myRank}
        onMonsterOpacityChange={handleMonsterOpacityChange}
        onResume={() => setPhase('playing')}
        onRestart={() => startFreshGame()}
        onReturnTitle={handleReturnTitle}
        onOpenCommunity={handleOpenCommunity}
      />

      <HeroRosterModal open={rosterOpen} onClose={() => setRosterOpen(false)} />

      <SettingsModal
        open={settingsOpen}
        player={player}
        myRank={myRank}
        audioSettings={audioSettings}
        monsterOpacity={monsterOpacity}
        onPlayerUpdated={handlePlayerUpdated}
        onToggleMute={handleToggleMute}
        onToggleBgm={handleToggleBgm}
        onToggleVoice={handleToggleVoice}
        onMasterVolumeChange={handleMasterVolumeChange}
        onBgmVolumeChange={handleBgmVolumeChange}
        onSfxVolumeChange={handleSfxVolumeChange}
        onMonsterOpacityChange={handleMonsterOpacityChange}
        onResetDefaults={handleResetSettings}
        onOpenCommunity={handleOpenCommunity}
        onClose={() => setSettingsOpen(false)}
      />

      <CommunityModal
        open={communityOpen}
        initialTab={communityTab}
        refreshNonce={communityRefreshNonce}
        player={player}
        myRank={myRank}
        gameContext={{
          difficulty,
          side: playerSide,
          turnCount: phase === 'title' ? 0 : turnCount,
          phase,
          appVersion: APP_VERSION,
        }}
        onPlayerUpdated={handlePlayerUpdated}
        onChangelogSeen={handleChangelogSeen}
        onClose={() => setCommunityOpen(false)}
      />
    </main>
  );
}
