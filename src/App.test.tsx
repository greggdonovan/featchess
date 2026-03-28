import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { App } from "./App";
import {
  applyMove,
  createEmptyGame,
  listLegalMoves,
  placePiece
} from "./engine";
import type { GameState, MoveCandidate, Piece, PieceKind, Side, Square } from "./engine";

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

describe("Featchess SPA", () => {
  it("takes back a move and restores the prior board state", async () => {
    const user = userEvent.setup();
    render(<App />);

    const takeBack = screen.getByRole("button", { name: "Take Back" });
    expect(takeBack).toBeDisabled();

    await user.click(screen.getByRole("button", { name: /^e2 White pawn$/i }));
    await user.click(screen.getByRole("button", { name: /^e4$/i }));

    expect(await screen.findByText("Black to move.")).toBeInTheDocument();
    expect(takeBack).toBeEnabled();

    await user.click(takeBack);

    expect(await screen.findByText("White to move.")).toBeInTheDocument();
    expect(screen.getByText("No engagements recorded yet.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^e2 White pawn$/i })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^e4 White pawn$/i })).not.toBeInTheDocument();
    expect(takeBack).toBeDisabled();
  });

  it("replies automatically in engine mode", async () => {
    const user = userEvent.setup();
    render(
      <App
        initialGameMode="engine"
        initialEngineSide="black"
        engineMoveDelayMs={0}
      />
    );

    expect(screen.getByText("Engine mode. You command White.")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /^e2 White pawn$/i }));
    await user.click(screen.getByRole("button", { name: /^e4$/i }));

    expect(
      await screen.findByText(/^Black (pawn|knight|bishop|rook|queen|king)/i)
    ).toBeInTheDocument();
    expect(screen.getByText("White to move.")).toBeInTheDocument();
  });

  it("renders the board and plays an opening move through the UI", async () => {
    const user = userEvent.setup();
    render(<App />);

    const board = screen.getByRole("grid", { name: /featchess board/i });
    expect(within(board).getAllByRole("button")).toHaveLength(64);

    const e2 = screen.getByRole("button", { name: /^e2 White pawn$/i });
    await user.click(e2);
    expect(e2).toHaveClass("selected");

    const e4 = screen.getByRole("button", { name: /^e4$/i });
    expect(e4).toHaveClass("targeted");
    await user.click(e4);

    expect(await screen.findByText("Black to move.")).toBeInTheDocument();
    expect(screen.getByText("White pawn e2 -> e4")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^e4 White pawn$/i })).toBeInTheDocument();
  });

  it("resolves a succession choice through the modal", async () => {
    const user = userEvent.setup();
    render(<App initialGame={createPendingSuccessionGame()} />);

    expect(screen.getByText("Black must appoint a Feat King")).toBeInTheDocument();
    await user.click(
      screen.getByRole("button", { name: /appoint rook at h8 as feat king/i })
    );

    expect(await screen.findByText("Black to move.")).toBeInTheDocument();
    expect(screen.queryByText("Black must appoint a Feat King")).not.toBeInTheDocument();
    expect(screen.getAllByText(/Feat rook at h8/i).length).toBeGreaterThan(0);

    await user.click(screen.getByRole("button", { name: "Take Back" }));
    expect(await screen.findByText("Black must appoint a Feat King")).toBeInTheDocument();
    expect(screen.queryByText(/Feat rook at h8/i)).not.toBeInTheDocument();
  });

  it("resolves a promotion choice through the modal", async () => {
    const user = userEvent.setup();
    render(<App initialGame={createPendingPromotionGame()} />);

    expect(screen.getByText("Choose the new noble")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /promote to rook/i }));

    expect(await screen.findByText("Black to move.")).toBeInTheDocument();
    expect(screen.queryByText("Choose the new noble")).not.toBeInTheDocument();
    expect(screen.getByText("White pawn promotes to rook.")).toBeInTheDocument();
  });

  it("supports reset and surrender controls", async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByRole("button", { name: /^e2 White pawn$/i }));
    await user.click(screen.getByRole("button", { name: /^e4$/i }));
    expect(await screen.findByText("Black to move.")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Reset Campaign" }));
    expect(await screen.findByText("White to move.")).toBeInTheDocument();
    expect(screen.getByText("No engagements recorded yet.")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Surrender" }));
    expect(await screen.findByText("Black wins by surrender.")).toBeInTheDocument();
    expect(screen.getByText("White surrenders.")).toBeInTheDocument();
  });
});
