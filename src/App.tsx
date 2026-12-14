import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BattleHud } from './components/BattleHud';
import { GameModals } from './components/GameModals';
import { HeroRosterModal } from './components/HeroRosterModal';
import { PKCutIn } from './components/PKCutIn';
import { TitleScreen } from './components/TitleScreen';
import { generateBattleCallout } from './game/battleLines';
import { getPieceChar } from './game/pieceArt';
import { soundEngine } from './game/soundEngine';
import type {
  BattleLogEntry,
  BoardGrid,
  BoardPos,
  CameraPreset,
  Difficulty,
  GameOutcome,
  GamePhase,
  Move,
  Side,
} from './game/types';
import { chooseBestMove } from './game/xiangqiAI';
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
import { XiangqiSceneController } from './scene/xiangqiScene';

interface HistorySnapshot {
  board: BoardGrid;
  turn: Side;
  turnCount: number;
  lastMove: { from: BoardPos; to: BoardPos } | null;
  redCaptured: string[];
  blackCaptured: string[];
  latestBattle: BattleLogEntry | null;
}

const INITIAL_OUTCOME: GameOutcome = { winner: null, reason: null };

export default function App() {
  const autostart = useMemo(() => {
    if (typeof window === 'undefined') return false;
    return new URLSearchParams(window.location.search).get('autostart') === '1';
  }, []);

  const [phase, setPhase] = useState<GamePhase>(autostart ? 'playing' : 'title');
  const [playerSide, setPlayerSide] = useState<Side>('red');
  const [difficulty, setDifficulty] = useState<Difficulty>('normal');
  const [board, setBoard] = useState<BoardGrid>(() => createInitialBoard());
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
  const [muted, setMuted] = useState(false);
  const [bgmEnabled, setBgmEnabled] = useState(true);
  const [voiceEnabled, setVoiceEnabled] = useState(false);

  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<XiangqiSceneController | null>(null);
  const battleSeqRef = useRef(1);
  const cutInTimerRef = useRef<number | null>(null);
  const aiTimerRef = useRef<number | null>(null);
  const gameOverTimerRef = useRef<number | null>(null);

  const stateRef = useRef({
    phase,
    board,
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

  const executeMove = useCallback((move: Move) => {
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
    };

    const nextBoard = applyMove(s.board, move);
    const nextTurn = oppositeSide(s.turn);
    const nextOutcome = getGameOutcome(nextBoard, nextTurn);
    const causesCheck = isInCheck(nextBoard, nextTurn);
    const isCheckmate = nextOutcome.winner !== null;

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
      sceneRef.current.playMoveAnimation(move, callout.intensity, onImpact, finishMove);
    } else {
      onImpact();
      finishMove();
    }
  }, []);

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

  const handleSquareClickRef = useRef(handleSquareClick);
  handleSquareClickRef.current = handleSquareClick;

  // Mount Three.js WebGL scene ONCE outside HUD reconciliation
  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;
    const ctrl = new XiangqiSceneController(mount, {
      onSquareClick: (pos) => handleSquareClickRef.current(pos),
    });
    sceneRef.current = ctrl;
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

  // Trigger AI move automatically when it's AI's turn in 'playing'
  useEffect(() => {
    if (phase !== 'playing' || isAnimating || outcome.winner) return;
    if (turn === playerSide) return;

    setIsAiThinking(true);
    aiTimerRef.current = window.setTimeout(() => {
      const current = stateRef.current;
      if (current.phase !== 'playing' || current.isAnimating) {
        setIsAiThinking(false);
        return;
      }
      const best = chooseBestMove(current.board, current.turn, current.difficulty);
      setIsAiThinking(false);
      aiTimerRef.current = null;
      if (best) {
        executeMove(best);
      }
    }, 460);

    return () => {
      if (aiTimerRef.current !== null) {
        window.clearTimeout(aiTimerRef.current);
        aiTimerRef.current = null;
      }
    };
  }, [phase, turn, playerSide, isAnimating, outcome.winner, executeMove]);

  const startFreshGame = useCallback(
    (sideOverride?: Side) => {
      clearPendingTimers();
      const targetSide = sideOverride ?? playerSide;
      const freshBoard = createInitialBoard();

      setBoard(freshBoard);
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
    [clearPendingTimers, playerSide],
  );

  const handleAiMoveNow = useCallback(() => {
    const s = stateRef.current;
    if (s.phase !== 'playing' || s.isAnimating || s.isAiThinking) return;
    const best = chooseBestMove(s.board, s.turn, s.difficulty);
    if (best) {
      executeMove(best);
    }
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
    setMuted((prev) => {
      const next = !prev;
      soundEngine.setMuted(next);
      return next;
    });
  }, []);

  const handleToggleBgm = useCallback(() => {
    setBgmEnabled((prev) => {
      const next = !prev;
      soundEngine.setBgmEnabled(next);
      if (next && !soundEngine.isMuted()) {
        soundEngine.unlockAndStartBgm(stateRef.current.phase === 'title' ? 'title' : 'battle');
      }
      return next;
    });
  }, []);

  const handleToggleVoice = useCallback(() => {
    setVoiceEnabled((prev) => {
      const next = !prev;
      soundEngine.setVoiceEnabled(next);
      return next;
    });
  }, []);

  // Global keyboard shortcuts (Title Enter/Space, Pause Esc/P, Hide HUD H, Mute M, BGM B, Camera 1-4)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;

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
  }, [phase, rosterOpen, startFreshGame, handleToggleMute, handleToggleBgm, handleCameraPreset]);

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
          onSelectSide={(s) => {
            setPlayerSide(s);
            sceneRef.current?.setPlayerSide(s);
          }}
          onSelectDifficulty={setDifficulty}
          onStart={() => startFreshGame()}
          onOpenRoster={() => setRosterOpen(true)}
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
          uiCollapsed={uiCollapsed}
          muted={muted}
          bgmEnabled={bgmEnabled}
          voiceEnabled={voiceEnabled}
          canUndo={history.length > 0}
          redCapturedChars={redCaptured}
          blackCapturedChars={blackCaptured}
          onCameraPreset={handleCameraPreset}
          onAiMoveNow={handleAiMoveNow}
          onUndo={handleUndo}
          onNewGame={() => startFreshGame()}
          onOpenRoster={() => setRosterOpen(true)}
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
        onResume={() => setPhase('playing')}
        onRestart={() => startFreshGame()}
        onReturnTitle={handleReturnTitle}
      />

      <HeroRosterModal open={rosterOpen} onClose={() => setRosterOpen(false)} />
    </main>
  );
}
