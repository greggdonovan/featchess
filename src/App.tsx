import { startTransition, useEffect, useState } from "react";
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
  const [flipBoard, setFlipBoard] = useState(
    initialGameMode === "engine" ? boardFlippedForHuman(otherSide(initialEngineSide)) : false
  );
  const humanSide = otherSide(engineSide);
  const engineOwnsTurn = gameMode === "engine" && !game.winner && game.turn === engineSide;
  const canHumanSurrender =
    !game.winner && (gameMode === "hotseat" || game.turn === humanSide);

  const selectedMoves = selectedPieceId ? listLegalMoves(game, selectedPieceId) : [];
  const successionOptions = game.pendingSuccession
    ? listSuccessionOptions(game, game.pendingSuccession.side)
    : [];
  const promotionOptions = game.pendingPromotion ? listPromotionChoices(game) : [];

  useEffect(() => {
    if (game.pendingPromotion || game.pendingSuccession || game.winner) {
      setSelectedPieceId(null);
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

          <div className="board-grid" role="grid" aria-label="Featchess board">
            {boardRanks(flipBoard).map((rank, displayedRankIndex) =>
              boardFiles(flipBoard).map((file, displayedFileIndex) => {
                const currentSquare = square(file, rank);
                const occupant = getPieceAt(game, currentSquare);
                const move = selectedMoveForSquare(selectedMoves, currentSquare);
                const isSelected = occupant?.id === selectedPieceId;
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
                  displayedRankIndex === boardRanks(flipBoard).length - 1;
                const leftEdge = displayedFileIndex === 0;

                return (
                  <button
                    key={`${file}-${rank}`}
                    className={classes}
                    onClick={() => onSquareClick(currentSquare)}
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
                      />
                    ) : null}
                  </button>
                );
              })
            )}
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
