import { describe, expect, it } from "vitest";
import {
  applyMove,
  chooseEngineAction,
  createEmptyGame,
  createInitialGame,
  listLegalMoves,
  placePiece
} from "./index";
import type { GameState, MoveCandidate, Piece, PieceKind, Side, Square } from "./index";

function sq(file: number, rank: number): Square {
  return { file, rank };
}

function addPiece(
  state: GameState,
  options: {
    id: string;
    side: Side;
    kind: PieceKind;
    square: Square;
    originalKind?: PieceKind;
    hasMoved?: boolean;
    crown?: Piece["crown"];
    promotedFromPawn?: boolean;
  }
): GameState {
  return placePiece(state, {
    id: options.id,
    side: options.side,
    kind: options.kind,
    originalKind: options.originalKind ?? options.kind,
    position: options.square,
    hasMoved: options.hasMoved ?? false,
    promotedFromPawn: options.promotedFromPawn ?? false,
    crown: options.crown ?? "none"
  });
}

function setTurn(state: GameState, side: Side): GameState {
  return {
    ...state,
    turn: side
  };
}

function moveTo(moves: MoveCandidate[], square: Square, kind?: MoveCandidate["kind"]) {
  return moves.find(
    (move) =>
      move.to.file === square.file &&
      move.to.rank === square.rank &&
      (kind ? move.kind === kind : true)
  );
}

function createPendingPromotionGame(): GameState {
  let state = createEmptyGame(2);
  state = addPiece(state, {
    id: "white-king",
    side: "white",
    kind: "king",
    square: sq(7, 0)
  });
  state = addPiece(state, {
    id: "white-pawn",
    side: "white",
    kind: "pawn",
    square: sq(0, 6)
  });
  state = addPiece(state, {
    id: "black-king",
    side: "black",
    kind: "king",
    square: sq(7, 7)
  });
  state = setTurn(state, "white");
  state.sides.white.activeMonarchId = "white-king";
  state.sides.white.primaryKingStatus = "active";
  state.sides.black.activeMonarchId = "black-king";
  state.sides.black.primaryKingStatus = "active";

  return applyMove(
    state,
    moveTo(listLegalMoves(state, "white-pawn"), sq(0, 7), "move")!
  );
}

function createPendingSuccessionGame(): GameState {
  let state = createEmptyGame(2);
  state = addPiece(state, {
    id: "white-king",
    side: "white",
    kind: "king",
    square: sq(7, 0)
  });
  state = addPiece(state, {
    id: "white-rook-b1",
    side: "white",
    kind: "rook",
    square: sq(1, 0)
  });
  state = addPiece(state, {
    id: "white-bishop-c6",
    side: "white",
    kind: "bishop",
    square: sq(2, 5)
  });
  state = addPiece(state, {
    id: "white-queen-b6",
    side: "white",
    kind: "queen",
    square: sq(1, 5)
  });
  state = addPiece(state, {
    id: "black-king",
    side: "black",
    kind: "king",
    square: sq(0, 7),
    hasMoved: true
  });
  state = addPiece(state, {
    id: "black-rook-h8",
    side: "black",
    kind: "rook",
    square: sq(7, 7),
    hasMoved: true
  });
  state = setTurn(state, "white");
  state.sides.white.activeMonarchId = "white-king";
  state.sides.black.activeMonarchId = "black-king";
  state.sides.white.primaryKingStatus = "active";
  state.sides.black.primaryKingStatus = "active";

  return applyMove(
    state,
    moveTo(listLegalMoves(state, "white-queen-b6"), sq(1, 6), "move")!
  );
}

describe("Feat Chess bot", () => {
  it("chooses a legal opening move from the initial position", () => {
    const state = createInitialGame();
    const action = chooseEngineAction(state, "white");

    expect(action).not.toBeNull();
    expect(action?.type).toBe("move");
    if (!action || action.type !== "move") {
      return;
    }
    expect(() => applyMove(state, action.move)).not.toThrow();
  });

  it("chooses an immediate winning king capture when available", () => {
    let state = createEmptyGame(0);
    state = addPiece(state, {
      id: "white-king",
      side: "white",
      kind: "king",
      square: sq(0, 0)
    });
    state = addPiece(state, {
      id: "white-queen",
      side: "white",
      kind: "queen",
      square: sq(3, 4)
    });
    state = addPiece(state, {
      id: "black-king",
      side: "black",
      kind: "king",
      square: sq(4, 4)
    });
    state = setTurn(state, "white");
    state.sides.white.activeMonarchId = "white-king";
    state.sides.white.primaryKingStatus = "active";
    state.sides.black.activeMonarchId = "black-king";
    state.sides.black.primaryKingStatus = "active";

    const action = chooseEngineAction(state, "white");

    expect(action).toEqual({
      type: "move",
      move: expect.objectContaining({
        pieceId: "white-queen",
        kind: "capture",
        to: sq(4, 4)
      })
    });
  });

  it("chooses the strongest available promotion", () => {
    const action = chooseEngineAction(createPendingPromotionGame(), "white");

    expect(action).toEqual({
      type: "promotion",
      kind: "queen"
    });
  });

  it("chooses from the available succession options", () => {
    const action = chooseEngineAction(createPendingSuccessionGame(), "black");

    expect(action).toEqual({
      type: "succession",
      pieceId: "black-rook-h8"
    });
  });
});
