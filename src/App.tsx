import {
  startTransition,
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent
} from "react";
import {
  activeMonarch,
  algebraic,
  applyMove,
  chooseEngineAction,
  choosePromotion,
  chooseSuccession,
  createInitialGame,
  getPieceAt,
  listLegalMoves,
  listPromotionChoices,
  listSuccessionOptions,
  sideLabel,
  squareClassParity,
  surrender
} from "./engine";
import type { GameState, MoveCandidate, Piece, PieceKind, Side, Square } from "./engine";
import { PieceGlyph } from "./ui/PieceGlyph";

const LIMIT_OPTIONS = [0, 1, 2, 3, 4];
const MODE_OPTIONS = [
  { value: "hotseat", label: "Two-player" },
  { value: "engine", label: "Vs engine" }
] as const;
const SIDE_OPTIONS = [
  { value: "white", label: "White" },
  { value: "black", label: "Black" }
] as const;
const ENGINE_MOVE_DELAY_MS = 220;

const RULE_NOTES = [
  "Check does not exist. Kings and Feat Kings may move into danger.",
  "Confinement matters: succession fires only when the attacked monarch has no legal response that breaks the attack.",
  "Any live queen, rook, bishop, knight, or promoted noble can inherit the mantle.",
  "Castling, promotion, and en passant still exist, with attack-based castling restrictions removed."
];

function square(file: number, rank: number): Square {
  return { file, rank };
}

function boardRanks(flip: boolean): number[] {
  return flip ? [0, 1, 2, 3, 4, 5, 6, 7] : [7, 6, 5, 4, 3, 2, 1, 0];
}

function boardFiles(flip: boolean): number[] {
  return flip ? [7, 6, 5, 4, 3, 2, 1, 0] : [0, 1, 2, 3, 4, 5, 6, 7];
}

function fileLabel(file: number): string {
  return String.fromCharCode("a".charCodeAt(0) + file);
}

function otherSide(side: Side): Side {
  return side === "white" ? "black" : "white";
}

function boardFlippedForHuman(side: Side): boolean {
  return side === "black";
}

function crownLabel(piece: Piece | null, side: "white" | "black"): string {
  if (!piece) {
    return `${sideLabel(side)} has no reigning monarch`;
  }
  if (piece.crown === "feat") {
    return `Feat ${piece.originalKind} at ${piece.position ? algebraic(piece.position) : "captured"}`;
  }
  return `King at ${piece.position ? algebraic(piece.position) : "captured"}`;
}

function resultLabel(game: GameState): string {
  if (!game.winner) {
    return "";
  }
  if (game.resultReason === "surrender") {
    return `${sideLabel(game.winner)} wins by surrender.`;
  }
  if (game.resultReason === "feat-limit") {
    return `${sideLabel(game.winner)} wins when the opposing succession limit breaks.`;
  }
  return `${sideLabel(game.winner)} wins when no further nobility can inherit the crown.`;
}

function statusText(game: GameState): string {
  if (game.winner) {
    return resultLabel(game);
  }
  if (game.pendingPromotion) {
    return `${sideLabel(game.pendingPromotion.side)} must choose a promotion.`;
  }
  if (game.pendingSuccession) {
    return `${sideLabel(game.pendingSuccession.side)} must crown a Feat King or surrender.`;
  }
  return `${sideLabel(game.turn)} to move.`;
}

function selectedMoveForSquare(moves: MoveCandidate[], target: Square): MoveCandidate | null {
  return (
    moves.find(
      (move) => move.to.file === target.file && move.to.rank === target.rank
    ) ?? null
  );
}

function pieceTitle(piece: Piece, isTrappedPrimaryKing: boolean): string {
  if (piece.crown === "feat") {
    return `${sideLabel(piece.side)} Feat King (${piece.originalKind})`;
  }
  if (isTrappedPrimaryKing) {
    return `${sideLabel(piece.side)} trapped king`;
  }
  return `${sideLabel(piece.side)} ${piece.kind}`;
}

type DragState = {
  pieceId: string;
  pointerId: number;
  origin: Square;
  startClientX: number;
  startClientY: number;
  clientX: number;
  clientY: number;
  boardX: number;
  boardY: number;
  active: boolean;
  hoverSquare: Square | null;
};

type DragRuntimeState = DragState & {
  cleanup: () => void;
};

const DRAG_ACTIVATION_DISTANCE = 6;

export type AppProps = {
  initialGame?: GameState;
  initialFeatKingLimit?: number;
  initialGameMode?: GameMode;
  initialEngineSide?: Side;
  engineMoveDelayMs?: number;
};

export type GameMode = "hotseat" | "engine";

export function App({
  initialGame,
  initialFeatKingLimit = 1,
  initialGameMode = "hotseat",
  initialEngineSide = "black",
  engineMoveDelayMs = ENGINE_MOVE_DELAY_MS
}: AppProps) {
  const startingLimit = initialGame?.featKingLimit ?? initialFeatKingLimit;
  const [featKingLimit, setFeatKingLimit] = useState(startingLimit);
  const [gameMode, setGameMode] = useState<GameMode>(initialGameMode);
  const [engineSide, setEngineSide] = useState<Side>(initialEngineSide);
  const [game, setGame] = useState(() => initialGame ?? createInitialGame(startingLimit));
  const [undoStack, setUndoStack] = useState<GameState[]>([]);
  const [selectedPieceId, setSelectedPieceId] = useState<string | null>(null);
  const [dragState, setDragState] = useState<DragState | null>(null);
  const [flipBoard, setFlipBoard] = useState(
    initialGameMode === "engine" ? boardFlippedForHuman(otherSide(initialEngineSide)) : false
  );
  const boardRef = useRef<HTMLDivElement | null>(null);
  const dragPointerTargetRef = useRef<HTMLButtonElement | null>(null);
  const dragRuntimeRef = useRef<DragRuntimeState | null>(null);
  const suppressClickRef = useRef(false);
  const humanSide = otherSide(engineSide);
  const engineOwnsTurn = gameMode === "engine" && !game.winner && game.turn === engineSide;
  const canHumanSurrender =
    !game.winner && (gameMode === "hotseat" || game.turn === humanSide);
  const displayedRanks = boardRanks(flipBoard);
  const displayedFiles = boardFiles(flipBoard);

  const selectedMoves = selectedPieceId ? listLegalMoves(game, selectedPieceId) : [];
  const successionOptions = game.pendingSuccession
    ? listSuccessionOptions(game, game.pendingSuccession.side)
    : [];
  const promotionOptions = game.pendingPromotion ? listPromotionChoices(game) : [];

  useEffect(() => {
    if (game.pendingPromotion || game.pendingSuccession || game.winner) {
      setSelectedPieceId(null);
      dragRuntimeRef.current?.cleanup();
      dragRuntimeRef.current = null;
      setDragState(null);
      return;
    }
    if (selectedPieceId && listLegalMoves(game, selectedPieceId).length === 0) {
      setSelectedPieceId(null);
    }
  }, [
    game,
    game.pendingPromotion,
    game.pendingSuccession,
    game.turn,
    game.winner,
    selectedPieceId
  ]);

  useEffect(() => {
    if (!engineOwnsTurn) {
      return;
    }

    const action = chooseEngineAction(game, engineSide);
    if (!action) {
      return;
    }

    const timer = window.setTimeout(() => {
      switch (action.type) {
        case "move":
          commitGame(applyMove(game, action.move));
          break;
        case "promotion":
          commitGame(choosePromotion(game, action.kind));
          break;
        case "succession":
          commitGame(chooseSuccession(game, action.pieceId));
          break;
      }
    }, engineMoveDelayMs);

    return () => window.clearTimeout(timer);
  }, [engineMoveDelayMs, engineOwnsTurn, engineSide, game]);

  useEffect(() => {
    return () => {
      dragRuntimeRef.current?.cleanup();
      dragRuntimeRef.current = null;
    };
  }, []);

  function resetGame(
    nextLimit = featKingLimit,
    nextMode = gameMode,
    nextEngineSide = engineSide,
    nextFlipBoard = flipBoard
  ) {
    startTransition(() => {
      setGameMode(nextMode);
      setEngineSide(nextEngineSide);
      setFlipBoard(nextFlipBoard);
      setGame(createInitialGame(nextLimit));
      setUndoStack([]);
      setSelectedPieceId(null);
    });
  }

  function commitGame(nextGame: GameState) {
    startTransition(() => {
      setUndoStack((current) => [...current, game]);
      setGame(nextGame);
      setSelectedPieceId(null);
    });
  }

  function onLimitChange(value: number) {
    setFeatKingLimit(value);
    resetGame(value);
  }

  function onModeChange(nextMode: GameMode) {
    resetGame(
      featKingLimit,
      nextMode,
      engineSide,
      nextMode === "engine" ? boardFlippedForHuman(humanSide) : false
    );
  }

  function onHumanSideChange(nextHumanSide: Side) {
    resetGame(
      featKingLimit,
      gameMode,
      otherSide(nextHumanSide),
      boardFlippedForHuman(nextHumanSide)
    );
  }

  function onSquareClick(target: Square) {
    if (suppressClickRef.current) {
      suppressClickRef.current = false;
      return;
    }
    if (game.winner || game.pendingPromotion || game.pendingSuccession || engineOwnsTurn) {
      return;
    }

    const move = selectedMoveForSquare(selectedMoves, target);
    if (move) {
      commitGame(applyMove(game, move));
      return;
    }

    const occupant = getPieceAt(game, target);
    if (!occupant || occupant.side !== game.turn) {
      setSelectedPieceId(null);
      return;
    }

    const moves = listLegalMoves(game, occupant.id);
    setSelectedPieceId(moves.length > 0 ? occupant.id : null);
  }

  function releaseCapturedPointer(pointerId: number) {
    const element = dragPointerTargetRef.current;
    if (
      element &&
      typeof element.hasPointerCapture === "function" &&
      typeof element.releasePointerCapture === "function" &&
      element.hasPointerCapture(pointerId)
    ) {
      element.releasePointerCapture(pointerId);
    }
    dragPointerTargetRef.current = null;
  }

  function squareFromClientPoint(clientX: number, clientY: number): Square | null {
    const board = boardRef.current;
    if (!board) {
      return null;
    }

    const rect = board.getBoundingClientRect();
    if (
      clientX < rect.left ||
      clientX > rect.right ||
      clientY < rect.top ||
      clientY > rect.bottom
    ) {
      return null;
    }

    const fileIndex = Math.min(
      7,
      Math.max(0, Math.floor(((clientX - rect.left) / rect.width) * 8))
    );
    const rankIndex = Math.min(
      7,
      Math.max(0, Math.floor(((clientY - rect.top) / rect.height) * 8))
    );

    return square(displayedFiles[fileIndex], displayedRanks[rankIndex]);
  }

  function boardPoint(clientX: number, clientY: number) {
    const board = boardRef.current;
    if (!board) {
      return { boardX: 0, boardY: 0 };
    }
    const rect = board.getBoundingClientRect();
    return {
      boardX: clientX - rect.left,
      boardY: clientY - rect.top
    };
  }

  function onSquarePointerDown(
    event: ReactPointerEvent<HTMLButtonElement>,
    currentSquare: Square,
    occupant: Piece | null
  ) {
    if (event.pointerType === "mouse" && event.button !== 0) {
      return;
    }
    if (game.winner || game.pendingPromotion || game.pendingSuccession || engineOwnsTurn) {
      return;
    }
    if (!occupant || occupant.side !== game.turn) {
      return;
    }

    const moves = listLegalMoves(game, occupant.id);
    if (moves.length === 0) {
      return;
    }

    const { boardX, boardY } = boardPoint(event.clientX, event.clientY);
    dragPointerTargetRef.current = event.currentTarget;
    if (typeof event.currentTarget.setPointerCapture === "function") {
      try {
        event.currentTarget.setPointerCapture(event.pointerId);
      } catch {
        // Synthetic test events do not always register active browser pointers.
      }
    }
    dragRuntimeRef.current?.cleanup();

    const handlePointerMove = (pointerEvent: PointerEvent) => {
      updateDraggedPointer(pointerEvent.pointerId, pointerEvent.clientX, pointerEvent.clientY);
    };
    const handlePointerUp = (pointerEvent: PointerEvent) => {
      endPointerDrag(pointerEvent.pointerId, false, pointerEvent.clientX, pointerEvent.clientY);
    };
    const handlePointerCancel = (pointerEvent: PointerEvent) => {
      endPointerDrag(pointerEvent.pointerId, true, pointerEvent.clientX, pointerEvent.clientY);
    };

    window.addEventListener("pointermove", handlePointerMove);
    window.addEventListener("pointerup", handlePointerUp);
    window.addEventListener("pointercancel", handlePointerCancel);

    const nextDragState: DragState = {
      pieceId: occupant.id,
      pointerId: event.pointerId,
      origin: currentSquare,
      startClientX: event.clientX,
      startClientY: event.clientY,
      clientX: event.clientX,
      clientY: event.clientY,
      boardX,
      boardY,
      active: false,
      hoverSquare: null
    };
    dragRuntimeRef.current = {
      ...nextDragState,
      cleanup: () => {
        window.removeEventListener("pointermove", handlePointerMove);
        window.removeEventListener("pointerup", handlePointerUp);
        window.removeEventListener("pointercancel", handlePointerCancel);
      }
    };
    setSelectedPieceId(occupant.id);
    setDragState(nextDragState);
  }

  function updateDraggedPointer(pointerId: number, clientX: number, clientY: number) {
    const current = dragRuntimeRef.current;
    if (!current || current.pointerId !== pointerId) {
      return;
    }

    const distance = Math.hypot(
      clientX - current.startClientX,
      clientY - current.startClientY
    );
    const active = current.active || distance >= DRAG_ACTIVATION_DISTANCE;
    const { boardX, boardY } = boardPoint(clientX, clientY);
    const nextState: DragState = {
      pieceId: current.pieceId,
      pointerId: current.pointerId,
      origin: current.origin,
      startClientX: current.startClientX,
      startClientY: current.startClientY,
      clientX,
      clientY,
      boardX,
      boardY,
      active,
      hoverSquare: active ? squareFromClientPoint(clientX, clientY) : null
    };

    dragRuntimeRef.current = {
      ...nextState,
      cleanup: current.cleanup
    };
    setDragState(nextState);
  }

  function onSquarePointerMove(event: ReactPointerEvent<HTMLButtonElement>) {
    updateDraggedPointer(event.pointerId, event.clientX, event.clientY);
  }

  function endPointerDrag(
    pointerId: number,
    cancelled = false,
    clientX?: number,
    clientY?: number
  ) {
    let nextMove: MoveCandidate | null = null;
    let draggedPieceId: string | null = null;
    let shouldSuppressClick = false;

    const current = dragRuntimeRef.current;
    if (!current || current.pointerId !== pointerId) {
      return;
    }

    dragRuntimeRef.current = null;
    current.cleanup();
    draggedPieceId = current.pieceId;
    const finalClientX = clientX ?? current.clientX;
    const finalClientY = clientY ?? current.clientY;
    const distance = Math.hypot(
      finalClientX - current.startClientX,
      finalClientY - current.startClientY
    );
    const active = current.active || distance >= DRAG_ACTIVATION_DISTANCE;
    const hoverSquare =
      cancelled || !active
        ? null
        : squareFromClientPoint(finalClientX, finalClientY) ?? current.hoverSquare;

    shouldSuppressClick = active;
    if (hoverSquare) {
      nextMove = selectedMoveForSquare(listLegalMoves(game, current.pieceId), hoverSquare);
    }

    setDragState(null);

    releaseCapturedPointer(pointerId);

    if (shouldSuppressClick) {
      suppressClickRef.current = true;
    }

    if (nextMove) {
      commitGame(applyMove(game, nextMove));
      return;
    }

    if (draggedPieceId && shouldSuppressClick) {
      setSelectedPieceId(draggedPieceId);
    }
  }

  function onSquarePointerUp(event: ReactPointerEvent<HTMLButtonElement>) {
    endPointerDrag(event.pointerId, false, event.clientX, event.clientY);
  }

  function onSquarePointerCancel(event: ReactPointerEvent<HTMLButtonElement>) {
    endPointerDrag(event.pointerId, true, event.clientX, event.clientY);
  }

  function onPromotionChoice(kind: PieceKind) {
    if (engineOwnsTurn) {
      return;
    }
    commitGame(choosePromotion(game, kind));
  }

  function onSuccessionChoice(pieceId: string) {
    if (engineOwnsTurn) {
      return;
    }
    commitGame(chooseSuccession(game, pieceId));
  }

  function onTakeBack() {
    if (undoStack.length === 0) {
      return;
    }

    const nextStack = [...undoStack];
    let previousGame: GameState | null = nextStack.pop() ?? null;
    if (!previousGame) {
      return;
    }

    while (
      gameMode === "engine" &&
      !previousGame.winner &&
      previousGame.turn === engineSide &&
      nextStack.length > 0
    ) {
      previousGame = nextStack.pop() ?? null;
      if (!previousGame) {
        return;
      }
    }

    startTransition(() => {
      setGame(previousGame);
      setUndoStack(nextStack);
      setSelectedPieceId(null);
    });
  }

  function onSurrender() {
    if (!canHumanSurrender) {
      return;
    }
    commitGame(surrender(game, game.turn));
  }

  const draggedPiece = dragState ? game.pieces[dragState.pieceId] ?? null : null;

  return (
    <main className="app-shell">
      <div className="ambient-grid" aria-hidden="true" />
      <section className="hero-panel">
        <div className="hero-copy">
          <p className="eyebrow">Feat Chess</p>
          <h1>Field brief</h1>
          <p className="hero-manifesto">When the crown falls, the war does not.</p>
          <p className="hero-text">
            Hotseat Feat Chess with no check, no warning, and no automatic peace
            after the monarch is struck down.
          </p>
          <div className="hero-brief" aria-label="Variant briefing">
            <span className="brief-chip">No check</span>
            <span className="brief-chip">Immediate succession</span>
            <span className="brief-chip">Hotseat command</span>
          </div>
        </div>
        <div className="hero-controls">
          <label className="limit-control">
            <span>Game mode</span>
            <select
              value={gameMode}
              onChange={(event) => onModeChange(event.target.value as GameMode)}
            >
              {MODE_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
          {gameMode === "engine" ? (
            <label className="limit-control">
              <span>You command</span>
              <select
                value={humanSide}
                onChange={(event) => onHumanSideChange(event.target.value as Side)}
              >
                {SIDE_OPTIONS.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
              <span className="control-note">
                Engine commands {sideLabel(engineSide)}.
              </span>
            </label>
          ) : null}
          <label className="limit-control">
            <span>Feat King limit</span>
            <select
              value={featKingLimit}
              onChange={(event) => onLimitChange(Number(event.target.value))}
            >
              {LIMIT_OPTIONS.map((option) => (
                <option key={option} value={option}>
                  {option}
                  {option === 1 ? " (recommended)" : ""}
                </option>
              ))}
            </select>
          </label>
          <div className="control-row">
            <button className="secondary-button" onClick={() => setFlipBoard((value) => !value)}>
              {flipBoard ? "Standard View" : "Flip Board"}
            </button>
            <button
              className="secondary-button"
              onClick={onTakeBack}
              disabled={undoStack.length === 0}
            >
              Take Back
            </button>
            <button className="secondary-button" onClick={() => resetGame()}>
              Reset Campaign
            </button>
            <button
              className="danger-button"
              onClick={onSurrender}
              disabled={!canHumanSurrender}
            >
              Surrender
            </button>
          </div>
        </div>
        <div className="status-banner">
          <span className="status-kicker">
            {game.pendingSuccession
              ? "Succession Crisis"
              : game.pendingPromotion
                ? "Promotion"
                : game.winner
                  ? "Game Over"
                  : "Field Report"}
          </span>
          <strong>{statusText(game)}</strong>
          <span className="control-note">
            {gameMode === "engine"
              ? `Engine mode. You command ${sideLabel(humanSide)}.`
              : "Two-player hotseat mode."}
          </span>
        </div>
      </section>

      <section className="board-panel">
        <div className="board-frame">
          <div className="board-header">
            <div>
              <p className="panel-eyebrow">Front</p>
              <h2>Operational Board</h2>
            </div>
            <p className="board-note">
              Active crown: {crownLabel(activeMonarch(game, "white"), "white")} /
              {" "}
              {crownLabel(activeMonarch(game, "black"), "black")}
            </p>
          </div>

          <div
            ref={boardRef}
            className="board-grid"
            role="grid"
            aria-label="Featchess board"
          >
            {displayedRanks.map((rank, displayedRankIndex) =>
              displayedFiles.map((file, displayedFileIndex) => {
                const currentSquare = square(file, rank);
                const occupant = getPieceAt(game, currentSquare);
                const move = selectedMoveForSquare(selectedMoves, currentSquare);
                const isSelected = occupant?.id === selectedPieceId;
                const isDraggedPiece =
                  dragState?.active && occupant?.id === dragState.pieceId;
                const isActiveMonarch =
                  occupant != null &&
                  game.sides[occupant.side].activeMonarchId === occupant.id;
                const isTrappedPrimaryKing =
                  occupant != null &&
                  game.sides[occupant.side].primaryKingId === occupant.id &&
                  game.sides[occupant.side].primaryKingStatus === "trapped" &&
                  game.sides[occupant.side].activeMonarchId !== occupant.id;
                const classes = [
                  "board-square",
                  squareClassParity(currentSquare),
                  isSelected ? "selected" : "",
                  move ? "targeted" : "",
                  isActiveMonarch ? "monarch-square" : "",
                  isTrappedPrimaryKing ? "trapped-square" : ""
                ]
                  .filter(Boolean)
                  .join(" ");

                const bottomEdge =
                  displayedRankIndex === displayedRanks.length - 1;
                const leftEdge = displayedFileIndex === 0;

                return (
                  <button
                    key={`${file}-${rank}`}
                    className={classes}
                    onClick={() => onSquareClick(currentSquare)}
                    onPointerDown={(event) =>
                      onSquarePointerDown(event, currentSquare, occupant)
                    }
                    onPointerMove={onSquarePointerMove}
                    onPointerUp={onSquarePointerUp}
                    onPointerCancel={onSquarePointerCancel}
                    aria-label={`${fileLabel(file)}${rank + 1}${occupant ? ` ${pieceTitle(occupant, isTrappedPrimaryKing)}` : ""}`}
                  >
                    {leftEdge ? <span className="rank-label">{rank + 1}</span> : null}
                    {bottomEdge ? (
                      <span className="file-label">{fileLabel(file)}</span>
                    ) : null}
                    {move ? (
                      <span
                        className={
                          move.kind === "capture" || move.kind === "en-passant"
                            ? "move-ring"
                            : "move-dot"
                        }
                      />
                    ) : null}
                    {occupant ? (
                      <PieceGlyph
                        piece={occupant}
                        activeMonarch={isActiveMonarch}
                        primaryTrapped={isTrappedPrimaryKing}
                        dragging={Boolean(isDraggedPiece)}
                      />
                    ) : null}
                  </button>
                );
              })
            )}
            {dragState?.active && draggedPiece?.position ? (
              <div
                className="drag-preview"
                style={{
                  left: `${dragState.boardX}px`,
                  top: `${dragState.boardY}px`
                }}
              >
                <PieceGlyph
                  piece={draggedPiece}
                  activeMonarch={
                    game.sides[draggedPiece.side].activeMonarchId === draggedPiece.id
                  }
                  primaryTrapped={
                    game.sides[draggedPiece.side].primaryKingId === draggedPiece.id &&
                    game.sides[draggedPiece.side].primaryKingStatus === "trapped" &&
                    game.sides[draggedPiece.side].activeMonarchId !== draggedPiece.id
                  }
                />
              </div>
            ) : null}
          </div>
        </div>
      </section>

      <aside className="info-panel">
        <section className="panel-card status-card">
          <div className="side-status">
            {(["white", "black"] as const).map((side) => {
              const monarch = activeMonarch(game, side);
              return (
                <article key={side} className={`command-card ${side}`}>
                  <p className="panel-eyebrow">{sideLabel(side)}</p>
                  <h3>{crownLabel(monarch, side)}</h3>
                  <p>
                    Primary king: {game.sides[side].primaryKingStatus}
                    <br />
                    Feat Kings used: {game.sides[side].featKingsUsed}/{game.featKingLimit}
                  </p>
                </article>
              );
            })}
          </div>
        </section>

        <section className="panel-card">
          <p className="panel-eyebrow">Rules</p>
          <h3>Variant essentials</h3>
          <ul className="rule-list">
            {RULE_NOTES.map((note) => (
              <li key={note}>{note}</li>
            ))}
          </ul>
        </section>

        <section className="panel-card history-card">
          <p className="panel-eyebrow">Log</p>
          <h3>Campaign record</h3>
          <div className="history-list">
            {game.history.length === 0 ? (
              <p className="history-empty">No engagements recorded yet.</p>
            ) : (
              [...game.history].reverse().map((entry, index) => (
                <div key={`${entry.text}-${index}`} className={`history-entry ${entry.type}`}>
                  <span>{entry.text}</span>
                </div>
              ))
            )}
          </div>
        </section>
      </aside>

      {game.pendingPromotion ? (
        <div className="modal-scrim">
          <section className="decision-modal">
            <p className="panel-eyebrow">Promotion</p>
            <h3>Choose the new noble</h3>
            <p>
              The current Feat King forbids replication of its original office.
            </p>
            <div className="decision-grid">
              {promotionOptions.map((kind) => (
                <button
                  key={kind}
                  className="decision-card"
                  aria-label={`Promote to ${kind}`}
                  onClick={() => onPromotionChoice(kind)}
                >
                  <span className="decision-title">{kind}</span>
                </button>
              ))}
            </div>
          </section>
        </div>
      ) : null}

      {game.pendingSuccession ? (
        <div className="modal-scrim">
          <section className="decision-modal">
            <p className="panel-eyebrow">Succession</p>
            <h3>{sideLabel(game.pendingSuccession.side)} must appoint a Feat King</h3>
            <p>
              Choose any surviving noble. If the choice is already confined, the
              succession crisis continues immediately.
            </p>
            <div className="decision-grid">
              {successionOptions.map((piece) => (
                <button
                  key={piece.id}
                  className="decision-card piece-choice"
                  aria-label={`Appoint ${piece.originalKind} at ${piece.position ? algebraic(piece.position) : "captured"} as Feat King`}
                  onClick={() => onSuccessionChoice(piece.id)}
                >
                  <PieceGlyph
                    piece={piece}
                    activeMonarch={false}
                    primaryTrapped={false}
                  />
                  <span className="decision-title">{piece.originalKind}</span>
                  <span className="decision-subtitle">
                    {piece.position ? algebraic(piece.position) : "captured"}
                  </span>
                </button>
              ))}
            </div>
          </section>
        </div>
      ) : null}
    </main>
  );
}
