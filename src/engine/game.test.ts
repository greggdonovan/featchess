import { describe, expect, it } from "vitest";
import {
  activeMonarch,
  applyMove,
  choosePromotion,
  chooseSuccession,
  createEmptyGame,
  createInitialGame,
  isMonarchTrapped,
  isSquareEqual,
  listLegalMoves,
  listPromotionChoices,
  listSuccessionOptions,
  placePiece,
  squareClassParity,
  surrender
} from "./game";
import type { GameState, MoveCandidate, Piece, PieceKind, Side, Square } from "./types";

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

function baseTrapPosition(featKingLimit = 2): GameState {
  let state = createEmptyGame(featKingLimit);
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
  return state;
}

describe("Feat Chess engine", () => {
  it("starts with the standard opening setup", () => {
    const state = createInitialGame();

    expect(state.sides.white.activeMonarchId).toBe("white-king-4-0");
    expect(state.sides.black.activeMonarchId).toBe("black-king-4-7");
    expect(Object.values(state.pieces).filter((piece) => piece.position)).toHaveLength(32);
  });

  it("does not treat kings as trapped just because allied pieces surround them", () => {
    const state = createInitialGame();

    expect(isMonarchTrapped(state, "white")).toBe(false);
    expect(isMonarchTrapped(state, "black")).toBe(false);
  });

  it("allows moves that would be illegal under check", () => {
    let state = createEmptyGame();
    state = addPiece(state, {
      id: "white-king",
      side: "white",
      kind: "king",
      square: sq(4, 0)
    });
    state = addPiece(state, {
      id: "white-rook",
      side: "white",
      kind: "rook",
      square: sq(0, 0)
    });
    state = addPiece(state, {
      id: "black-king",
      side: "black",
      kind: "king",
      square: sq(7, 7)
    });
    state = addPiece(state, {
      id: "black-rook",
      side: "black",
      kind: "rook",
      square: sq(4, 7)
    });
    state = setTurn(state, "white");
    state.sides.white.activeMonarchId = "white-king";
    state.sides.black.activeMonarchId = "black-king";
    state.sides.white.primaryKingStatus = "active";
    state.sides.black.primaryKingStatus = "active";

    const rookMoves = listLegalMoves(state, "white-rook");
    expect(moveTo(rookMoves, sq(0, 1))).toBeDefined();
  });

  it("lets kings move into attacked squares", () => {
    let state = createEmptyGame();
    state = addPiece(state, {
      id: "white-king",
      side: "white",
      kind: "king",
      square: sq(4, 0)
    });
    state = addPiece(state, {
      id: "black-king",
      side: "black",
      kind: "king",
      square: sq(7, 7)
    });
    state = addPiece(state, {
      id: "black-rook",
      side: "black",
      kind: "rook",
      square: sq(4, 7)
    });
    state = setTurn(state, "white");
    state.sides.white.activeMonarchId = "white-king";
    state.sides.black.activeMonarchId = "black-king";
    state.sides.white.primaryKingStatus = "active";
    state.sides.black.primaryKingStatus = "active";

    const kingMoves = listLegalMoves(state, "white-king");
    expect(moveTo(kingMoves, sq(4, 1))).toBeDefined();
  });

  it("generates knight and bishop movement correctly", () => {
    let state = createEmptyGame();
    state = addPiece(state, {
      id: "white-king",
      side: "white",
      kind: "king",
      square: sq(7, 0)
    });
    state = addPiece(state, {
      id: "white-knight",
      side: "white",
      kind: "knight",
      square: sq(3, 3)
    });
    state = addPiece(state, {
      id: "white-bishop",
      side: "white",
      kind: "bishop",
      square: sq(2, 0)
    });
    state = addPiece(state, {
      id: "black-king",
      side: "black",
      kind: "king",
      square: sq(7, 7)
    });
    state = addPiece(state, {
      id: "black-pawn",
      side: "black",
      kind: "pawn",
      square: sq(4, 4)
    });
    state = setTurn(state, "white");
    state.sides.white.activeMonarchId = "white-king";
    state.sides.white.primaryKingStatus = "active";
    state.sides.black.activeMonarchId = "black-king";
    state.sides.black.primaryKingStatus = "active";

    expect(moveTo(listLegalMoves(state, "white-knight"), sq(5, 4))).toBeDefined();
    expect(moveTo(listLegalMoves(state, "white-bishop"), sq(4, 2))).toBeDefined();
    expect(moveTo(listLegalMoves(state, "white-bishop"), sq(4, 2), "move")).toBeDefined();
  });

  it("returns no legal moves for blocked, off-turn, or decision-locked pieces", () => {
    let state = createEmptyGame();
    state = addPiece(state, {
      id: "white-king",
      side: "white",
      kind: "king",
      square: sq(4, 0)
    });
    state = addPiece(state, {
      id: "white-pawn",
      side: "white",
      kind: "pawn",
      square: sq(4, 1)
    });
    state = addPiece(state, {
      id: "white-knight",
      side: "white",
      kind: "knight",
      square: sq(0, 0)
    });
    state = addPiece(state, {
      id: "black-king",
      side: "black",
      kind: "king",
      square: sq(7, 7)
    });
    state = setTurn(state, "black");
    state.sides.white.activeMonarchId = "white-king";
    state.sides.white.primaryKingStatus = "active";
    state.sides.black.activeMonarchId = "black-king";
    state.sides.black.primaryKingStatus = "active";

    expect(listLegalMoves(state, "white-king")).toEqual([]);

    state = setTurn(state, "white");
    expect(moveTo(listLegalMoves(state, "white-king"), sq(4, 1))).toBeUndefined();
    expect(moveTo(listLegalMoves(state, "white-knight"), sq(-1, 2))).toBeUndefined();

    state.pendingSuccession = {
      side: "white",
      cause: "trapped",
      afterResolveTurn: "white"
    };
    expect(listLegalMoves(state, "white-knight")).toEqual([]);
  });

  it("detects trap when no legal response breaks the attack", () => {
    let state = createEmptyGame();
    state = addPiece(state, {
      id: "white-king",
      side: "white",
      kind: "king",
      square: sq(4, 0)
    });
    state = addPiece(state, {
      id: "black-king",
      side: "black",
      kind: "king",
      square: sq(7, 7)
    });
    state = addPiece(state, {
      id: "black-rook-d8",
      side: "black",
      kind: "rook",
      square: sq(3, 7)
    });
    state = addPiece(state, {
      id: "black-rook-e8",
      side: "black",
      kind: "rook",
      square: sq(4, 7)
    });
    state = addPiece(state, {
      id: "black-rook-f8",
      side: "black",
      kind: "rook",
      square: sq(5, 7)
    });
    state = addPiece(state, {
      id: "black-queen-e3",
      side: "black",
      kind: "queen",
      square: sq(4, 2)
    });
    state = setTurn(state, "white");
    state.sides.white.activeMonarchId = "white-king";
    state.sides.black.activeMonarchId = "black-king";
    state.sides.white.primaryKingStatus = "active";
    state.sides.black.primaryKingStatus = "active";

    expect(isMonarchTrapped(state, "white")).toBe(true);
  });

  it("does not trap a king when another move can block the attack", () => {
    let state = createInitialGame();

    state = applyMove(
      state,
      moveTo(listLegalMoves(state, "white-pawn-4-1"), sq(4, 3), "move")!
    );
    state = applyMove(
      state,
      moveTo(listLegalMoves(state, "black-pawn-4-6"), sq(4, 4), "move")!
    );
    state = applyMove(
      state,
      moveTo(listLegalMoves(state, "white-knight-6-0"), sq(5, 2), "move")!
    );
    state = applyMove(
      state,
      moveTo(listLegalMoves(state, "black-queen-3-7"), sq(5, 5), "move")!
    );
    state = applyMove(
      state,
      moveTo(listLegalMoves(state, "white-knight-1-0"), sq(2, 2), "move")!
    );
    state = applyMove(
      state,
      moveTo(listLegalMoves(state, "black-pawn-3-6"), sq(3, 4), "move")!
    );
    state = applyMove(
      state,
      moveTo(listLegalMoves(state, "white-knight-1-0"), sq(3, 4), "capture")!
    );
    state = applyMove(
      state,
      moveTo(listLegalMoves(state, "black-queen-3-7"), sq(6, 5), "move")!
    );
    state = applyMove(
      state,
      moveTo(listLegalMoves(state, "white-knight-1-0"), sq(2, 6), "capture")!
    );
    state = applyMove(
      state,
      moveTo(listLegalMoves(state, "black-queen-3-7"), sq(4, 3), "capture")!
    );

    expect(isMonarchTrapped(state, "white")).toBe(false);
    expect(state.pendingSuccession).toBeNull();
  });

  it("treats fool's mate style confinement as an immediate succession trigger", () => {
    let state = createInitialGame();

    state = applyMove(
      state,
      moveTo(listLegalMoves(state, "white-pawn-5-1"), sq(5, 2), "move")!
    );
    state = applyMove(
      state,
      moveTo(listLegalMoves(state, "black-pawn-4-6"), sq(4, 5), "move")!
    );
    state = applyMove(
      state,
      moveTo(listLegalMoves(state, "white-pawn-6-1"), sq(6, 3), "move")!
    );
    state = applyMove(
      state,
      moveTo(listLegalMoves(state, "black-queen-3-7"), sq(7, 3), "move")!
    );

    expect(isMonarchTrapped(state, "white")).toBe(true);
    expect(state.pendingSuccession).toEqual({
      side: "white",
      cause: "trapped",
      afterResolveTurn: "white"
    });
    expect(state.turn).toBe("white");
  });

  it("creates a pending succession when the king is trapped", () => {
    const state = baseTrapPosition();
    const move = moveTo(listLegalMoves(state, "white-queen-b6"), sq(1, 6), "move");

    const next = applyMove(state, move!);

    expect(next.pendingSuccession).toEqual({
      side: "black",
      cause: "trapped",
      afterResolveTurn: "black"
    });
    expect(next.turn).toBe("black");
    expect(listSuccessionOptions(next, "black").map((piece) => piece.id)).toEqual([
      "black-rook-h8"
    ]);
  });

  it("transforms a successor into a Feat King with king movement", () => {
    const trapped = applyMove(
      baseTrapPosition(),
      moveTo(listLegalMoves(baseTrapPosition(), "white-queen-b6"), sq(1, 6), "move")!
    );

    const crowned = chooseSuccession(trapped, "black-rook-h8");
    const featKing = activeMonarch(crowned, "black");

    expect(featKing?.id).toBe("black-rook-h8");
    expect(featKing?.kind).toBe("king");
    expect(featKing?.originalKind).toBe("rook");
    expect(featKing?.crown).toBe("feat");
    expect(crowned.sides.black.featKingsUsed).toBe(1);
    expect(moveTo(listLegalMoves(crowned, "black-rook-h8"), sq(6, 6))).toBeDefined();
    expect(moveTo(listLegalMoves(crowned, "black-rook-h8"), sq(7, 5))).toBeUndefined();
  });

  it("chains succession when a chosen Feat King is also trapped", () => {
    let state = createEmptyGame(3);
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
      id: "white-rook-g1",
      side: "white",
      kind: "rook",
      square: sq(6, 0)
    });
    state = addPiece(state, {
      id: "white-bishop-c3",
      side: "white",
      kind: "bishop",
      square: sq(2, 2)
    });
    state = addPiece(state, {
      id: "white-queen-b7",
      side: "white",
      kind: "queen",
      square: sq(1, 6)
    });
    state = addPiece(state, {
      id: "black-king",
      side: "black",
      kind: "king",
      square: sq(0, 7)
    });
    state = addPiece(state, {
      id: "black-rook",
      side: "black",
      kind: "rook",
      square: sq(7, 7)
    });
    state = addPiece(state, {
      id: "black-bishop",
      side: "black",
      kind: "bishop",
      square: sq(4, 5)
    });
    state = setTurn(state, "black");
    state.sides.white.activeMonarchId = "white-king";
    state.sides.white.primaryKingStatus = "active";
    state.sides.black.activeMonarchId = "black-king";
    state.sides.black.primaryKingStatus = "active";
    state.pendingSuccession = {
      side: "black",
      cause: "trapped",
      afterResolveTurn: "black"
    };
    state.turn = "black";

    const chained = chooseSuccession(state, "black-rook");

    expect(chained.pendingSuccession?.side).toBe("black");
    expect(chained.sides.black.featKingsUsed).toBe(1);
    expect(chained.turn).toBe("black");
  });

  it("reverts the trapped Feat King to its original role when a new successor is chosen", () => {
    let state = createEmptyGame(3);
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
      id: "white-rook-g1",
      side: "white",
      kind: "rook",
      square: sq(6, 0)
    });
    state = addPiece(state, {
      id: "white-queen-b7",
      side: "white",
      kind: "queen",
      square: sq(1, 6)
    });
    state = addPiece(state, {
      id: "black-king",
      side: "black",
      kind: "king",
      square: sq(0, 7)
    });
    state = addPiece(state, {
      id: "black-rook",
      side: "black",
      kind: "king",
      originalKind: "rook",
      square: sq(7, 7),
      crown: "feat"
    });
    state = addPiece(state, {
      id: "black-bishop",
      side: "black",
      kind: "bishop",
      square: sq(4, 5)
    });
    state = setTurn(state, "black");
    state.sides.white.activeMonarchId = "white-king";
    state.sides.white.primaryKingStatus = "active";
    state.sides.black.primaryKingId = "black-king";
    state.sides.black.activeMonarchId = "black-rook";
    state.sides.black.primaryKingStatus = "trapped";
    state.sides.black.featKingsUsed = 1;
    state.pendingSuccession = {
      side: "black",
      cause: "trapped",
      afterResolveTurn: "black"
    };

    const next = chooseSuccession(state, "black-bishop");

    expect(next.pieces["black-rook"].kind).toBe("rook");
    expect(next.pieces["black-rook"].crown).toBe("none");
    expect(next.pieces["black-bishop"].kind).toBe("king");
    expect(next.pieces["black-bishop"].crown).toBe("feat");
  });

  it("returns the crown to the primary king when confinement breaks", () => {
    let state = createEmptyGame(3);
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
      id: "white-queen",
      side: "white",
      kind: "queen",
      square: sq(1, 6)
    });
    state = addPiece(state, {
      id: "black-king",
      side: "black",
      kind: "king",
      square: sq(0, 7)
    });
    state = addPiece(state, {
      id: "black-rook",
      side: "black",
      kind: "king",
      originalKind: "rook",
      square: sq(7, 7),
      crown: "feat"
    });
    state = setTurn(state, "white");
    state.sides.white.activeMonarchId = "white-king";
    state.sides.white.primaryKingStatus = "active";
    state.sides.black.primaryKingId = "black-king";
    state.sides.black.activeMonarchId = "black-rook";
    state.sides.black.primaryKingStatus = "trapped";
    state.sides.black.featKingsUsed = 1;

    const next = applyMove(
      state,
      moveTo(listLegalMoves(state, "white-queen"), sq(2, 6), "move")!
    );

    expect(next.sides.black.activeMonarchId).toBe("black-king");
    expect(next.sides.black.primaryKingStatus).toBe("active");
    expect(next.pieces["black-rook"].kind).toBe("rook");
    expect(next.pieces["black-rook"].crown).toBe("none");
    expect(next.pendingSuccession).toBeNull();
  });

  it("lets the war continue if a trapped primary king is later captured while a Feat King reigns", () => {
    let state = createEmptyGame(3);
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
      id: "white-queen",
      side: "white",
      kind: "queen",
      square: sq(1, 6)
    });
    state = addPiece(state, {
      id: "black-king",
      side: "black",
      kind: "king",
      square: sq(0, 7)
    });
    state = addPiece(state, {
      id: "black-rook",
      side: "black",
      kind: "king",
      originalKind: "rook",
      square: sq(7, 7),
      crown: "feat"
    });
    state = setTurn(state, "white");
    state.sides.white.activeMonarchId = "white-king";
    state.sides.white.primaryKingStatus = "active";
    state.sides.black.primaryKingId = "black-king";
    state.sides.black.activeMonarchId = "black-rook";
    state.sides.black.primaryKingStatus = "trapped";
    state.sides.black.featKingsUsed = 1;

    const next = applyMove(
      state,
      moveTo(listLegalMoves(state, "white-queen"), sq(0, 7), "capture")!
    );

    expect(next.sides.black.primaryKingStatus).toBe("captured");
    expect(next.sides.black.activeMonarchId).toBe("black-rook");
    expect(next.winner).toBeNull();
  });

  it("ends the game when the Feat King limit is exhausted", () => {
    const trapped = applyMove(
      baseTrapPosition(0),
      moveTo(listLegalMoves(baseTrapPosition(0), "white-queen-b6"), sq(1, 6), "move")!
    );

    expect(trapped.winner).toBe("white");
    expect(trapped.resultReason).toBe("feat-limit");
  });

  it("ends the game when no nobility remains for succession", () => {
    let state = createEmptyGame(3);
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
      id: "white-queen-c6",
      side: "white",
      kind: "queen",
      square: sq(2, 5)
    });
    state = addPiece(state, {
      id: "black-king",
      side: "black",
      kind: "king",
      square: sq(0, 7)
    });
    state = setTurn(state, "white");
    state.sides.white.activeMonarchId = "white-king";
    state.sides.white.primaryKingStatus = "active";
    state.sides.black.activeMonarchId = "black-king";
    state.sides.black.primaryKingStatus = "active";

    const next = applyMove(
      state,
      moveTo(listLegalMoves(state, "white-queen-c6"), sq(1, 6), "move")!
    );

    expect(next.winner).toBe("white");
    expect(next.resultReason).toBe("no-succession");
  });

  it("blocks promotion into the reigning Feat King's original type", () => {
    let state = createEmptyGame(3);
    state = addPiece(state, {
      id: "white-king",
      side: "white",
      kind: "king",
      square: sq(7, 0)
    });
    state = addPiece(state, {
      id: "white-feat-queen",
      side: "white",
      kind: "king",
      originalKind: "queen",
      square: sq(4, 3),
      crown: "feat"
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
    state.sides.white.primaryKingId = "white-king";
    state.sides.white.primaryKingStatus = "captured";
    state.sides.white.activeMonarchId = "white-feat-queen";
    state.sides.white.featKingsUsed = 1;
    state.sides.black.activeMonarchId = "black-king";
    state.sides.black.primaryKingStatus = "active";

    const promoted = applyMove(
      state,
      moveTo(listLegalMoves(state, "white-pawn"), sq(0, 7), "move")!
    );

    expect(listPromotionChoices(promoted)).toEqual(["rook", "bishop", "knight"]);
    expect(() => choosePromotion(promoted, "queen")).toThrow();
  });

  it("allows a promoted noble to become Feat King", () => {
    let state = createEmptyGame(3);
    state = addPiece(state, {
      id: "white-king",
      side: "white",
      kind: "king",
      square: sq(7, 0)
    });
    state = addPiece(state, {
      id: "black-king",
      side: "black",
      kind: "king",
      square: sq(0, 7)
    });
    state = addPiece(state, {
      id: "black-promoted-queen",
      side: "black",
      kind: "queen",
      originalKind: "queen",
      square: sq(6, 6),
      promotedFromPawn: true
    });
    state = setTurn(state, "black");
    state.sides.white.activeMonarchId = "white-king";
    state.sides.white.primaryKingStatus = "active";
    state.sides.black.primaryKingId = "black-king";
    state.sides.black.primaryKingStatus = "active";
    state.sides.black.activeMonarchId = "black-king";
    state.pendingSuccession = {
      side: "black",
      cause: "trapped",
      afterResolveTurn: "black"
    };

    const next = chooseSuccession(state, "black-promoted-queen");

    expect(next.sides.black.activeMonarchId).toBe("black-promoted-queen");
    expect(next.pieces["black-promoted-queen"].kind).toBe("king");
  });

  it("resolves a completed promotion and hands the turn across", () => {
    let state = createEmptyGame(3);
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

    const pending = applyMove(
      state,
      moveTo(listLegalMoves(state, "white-pawn"), sq(0, 7), "move")!
    );
    const promoted = choosePromotion(pending, "rook");

    expect(promoted.pendingPromotion).toBeNull();
    expect(promoted.pieces["white-pawn"].kind).toBe("rook");
    expect(promoted.pieces["white-pawn"].originalKind).toBe("rook");
    expect(promoted.turn).toBe("black");
  });

  it("supports en passant", () => {
    let state = createEmptyGame(3);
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
      square: sq(4, 4)
    });
    state = addPiece(state, {
      id: "black-king",
      side: "black",
      kind: "king",
      square: sq(7, 7)
    });
    state = addPiece(state, {
      id: "black-pawn",
      side: "black",
      kind: "pawn",
      square: sq(3, 6)
    });
    state = setTurn(state, "black");
    state.sides.white.activeMonarchId = "white-king";
    state.sides.white.primaryKingStatus = "active";
    state.sides.black.activeMonarchId = "black-king";
    state.sides.black.primaryKingStatus = "active";

    const afterBlack = applyMove(
      state,
      moveTo(listLegalMoves(state, "black-pawn"), sq(3, 4), "move")!
    );
    const enPassant = moveTo(listLegalMoves(afterBlack, "white-pawn"), sq(3, 5), "en-passant");
    const afterWhite = applyMove(afterBlack, enPassant!);

    expect(afterWhite.pieces["black-pawn"].position).toBeNull();
    expect(afterWhite.pieces["white-pawn"].position).toEqual(sq(3, 5));
  });

  it("allows castling through attacked squares", () => {
    let state = createEmptyGame(3);
    state = addPiece(state, {
      id: "white-king",
      side: "white",
      kind: "king",
      square: sq(4, 0)
    });
    state = addPiece(state, {
      id: "white-rook",
      side: "white",
      kind: "rook",
      square: sq(7, 0)
    });
    state = addPiece(state, {
      id: "black-king",
      side: "black",
      kind: "king",
      square: sq(7, 7)
    });
    state = addPiece(state, {
      id: "black-rook",
      side: "black",
      kind: "rook",
      square: sq(5, 7)
    });
    state = setTurn(state, "white");
    state.sides.white.activeMonarchId = "white-king";
    state.sides.white.primaryKingStatus = "active";
    state.sides.black.activeMonarchId = "black-king";
    state.sides.black.primaryKingStatus = "active";

    const castle = moveTo(
      listLegalMoves(state, "white-king"),
      sq(6, 0),
      "castle-kingside"
    );
    const next = applyMove(state, castle!);

    expect(castle).toBeDefined();
    expect(next.pieces["white-king"].position).toEqual(sq(6, 0));
    expect(next.pieces["white-rook"].position).toEqual(sq(5, 0));
  });

  it("supports queenside castling", () => {
    let state = createEmptyGame(3);
    state = addPiece(state, {
      id: "white-king",
      side: "white",
      kind: "king",
      square: sq(4, 0)
    });
    state = addPiece(state, {
      id: "white-rook",
      side: "white",
      kind: "rook",
      square: sq(0, 0)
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

    const castle = moveTo(
      listLegalMoves(state, "white-king"),
      sq(2, 0),
      "castle-queenside"
    );
    const next = applyMove(state, castle!);

    expect(next.pieces["white-king"].position).toEqual(sq(2, 0));
    expect(next.pieces["white-rook"].position).toEqual(sq(3, 0));
  });

  it("keeps a trapped inactive king immobile", () => {
    let state = createEmptyGame(3);
    state = addPiece(state, {
      id: "white-king",
      side: "white",
      kind: "king",
      square: sq(4, 0)
    });
    state = addPiece(state, {
      id: "white-rook",
      side: "white",
      kind: "king",
      originalKind: "rook",
      square: sq(7, 0),
      crown: "feat"
    });
    state = addPiece(state, {
      id: "black-king",
      side: "black",
      kind: "king",
      square: sq(7, 7)
    });
    state = setTurn(state, "white");
    state.sides.white.primaryKingId = "white-king";
    state.sides.white.primaryKingStatus = "trapped";
    state.sides.white.activeMonarchId = "white-rook";
    state.sides.black.activeMonarchId = "black-king";
    state.sides.black.primaryKingStatus = "active";

    expect(listLegalMoves(state, "white-king")).toEqual([]);
  });

  it("ends the game on surrender", () => {
    const state = surrender(createInitialGame(), "white");

    expect(state.winner).toBe("black");
    expect(state.resultReason).toBe("surrender");
  });

  it("guards illegal move application and reports no promotion choices when idle", () => {
    const state = createInitialGame();
    const illegalMove: MoveCandidate = {
      pieceId: "white-pawn-0-1",
      from: sq(0, 1),
      to: sq(0, 4),
      kind: "move"
    };

    expect(listPromotionChoices(state)).toEqual([]);
    expect(() => applyMove(state, illegalMove)).toThrow("Illegal move.");

    const waiting = applyMove(
      baseTrapPosition(),
      moveTo(listLegalMoves(baseTrapPosition(), "white-queen-b6"), sq(1, 6), "move")!
    );

    expect(() =>
      applyMove(waiting, {
        pieceId: "black-rook-h8",
        from: sq(7, 7),
        to: sq(7, 6),
        kind: "move"
      })
    ).toThrow("Cannot move while the game is waiting on another decision.");
  });

  it("guards invalid promotion and succession calls", () => {
    expect(() => choosePromotion(createInitialGame(), "queen")).toThrow(
      "No promotion is pending."
    );
    expect(() => chooseSuccession(createInitialGame(), "white-queen-3-0")).toThrow(
      "No succession is pending."
    );

    let state = baseTrapPosition();
    state = applyMove(
      state,
      moveTo(listLegalMoves(state, "white-queen-b6"), sq(1, 6), "move")!
    );

    expect(() => chooseSuccession(state, "black-king")).toThrow(
      "Invalid Feat King choice."
    );
  });

  it("returns the current state when surrender is called after the game has ended", () => {
    const finished = surrender(createInitialGame(), "white");

    expect(surrender(finished, "black")).toBe(finished);
  });

  it("exposes the board helper utilities used by the UI", () => {
    expect(isSquareEqual(sq(3, 4), sq(3, 4))).toBe(true);
    expect(isSquareEqual(sq(3, 4), sq(4, 4))).toBe(false);
    expect(squareClassParity(sq(0, 0))).toBe("dark");
    expect(squareClassParity(sq(1, 0))).toBe("light");
  });
});
