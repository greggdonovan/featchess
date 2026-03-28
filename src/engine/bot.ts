import {
  activeMonarch,
  applyMove,
  choosePromotion,
  chooseSuccession,
  isMonarchTrapped,
  listLegalMoves,
  listPromotionChoices,
  listSuccessionOptions
} from "./game";
import type { GameState, MoveCandidate, Piece, PieceKind, Side } from "./types";

export type EngineAction =
  | {
      type: "move";
      move: MoveCandidate;
    }
  | {
      type: "promotion";
      kind: PieceKind;
    }
  | {
      type: "succession";
      pieceId: string;
    };

const CHECKMATE_SCORE = 1_000_000;
const MAX_SEARCH_DEPTH = 2;
const PIECE_VALUES: Record<PieceKind, number> = {
  pawn: 100,
  knight: 320,
  bishop: 330,
  rook: 500,
  queen: 900,
  king: 0
};

function otherSide(side: Side): Side {
  return side === "white" ? "black" : "white";
}

function listActions(state: GameState, side: Side): EngineAction[] {
  if (state.winner || state.turn !== side) {
    return [];
  }

  if (state.pendingPromotion) {
    return listPromotionChoices(state).map((kind) => ({
      type: "promotion",
      kind
    }));
  }

  if (state.pendingSuccession) {
    return listSuccessionOptions(state, side).map((piece) => ({
      type: "succession",
      pieceId: piece.id
    }));
  }

  return Object.values(state.pieces)
    .filter((piece) => piece.side === side && piece.position)
    .flatMap((piece) =>
      listLegalMoves(state, piece.id).map((move) => ({
        type: "move" as const,
        move
      }))
    );
}

function applyAction(state: GameState, action: EngineAction): GameState {
  switch (action.type) {
    case "move":
      return applyMove(state, action.move);
    case "promotion":
      return choosePromotion(state, action.kind);
    case "succession":
      return chooseSuccession(state, action.pieceId);
  }
}

function pieceValue(piece: Piece): number {
  if (piece.crown === "feat") {
    return 550 + Math.floor(PIECE_VALUES[piece.originalKind] * 0.2);
  }
  if (piece.originalKind === "king") {
    return piece.position ? 360 : 0;
  }
  return PIECE_VALUES[piece.kind];
}

function materialScore(state: GameState, side: Side): number {
  return Object.values(state.pieces).reduce((score, piece) => {
    if (!piece.position) {
      return score;
    }
    const value = pieceValue(piece);
    return piece.side === side ? score + value : score - value;
  }, 0);
}

function mobilityScore(state: GameState, side: Side): number {
  if (state.pendingPromotion || state.pendingSuccession || state.winner) {
    return 0;
  }

  const ownTurnState = state.turn === side ? state : { ...state, turn: side };
  const enemy = otherSide(side);
  const enemyTurnState = state.turn === enemy ? state : { ...state, turn: enemy };

  const ownMobility = Object.values(ownTurnState.pieces)
    .filter((piece) => piece.side === side && piece.position)
    .reduce((count, piece) => count + listLegalMoves(ownTurnState, piece.id).length, 0);
  const enemyMobility = Object.values(enemyTurnState.pieces)
    .filter((piece) => piece.side === enemy && piece.position)
    .reduce((count, piece) => count + listLegalMoves(enemyTurnState, piece.id).length, 0);

  return (ownMobility - enemyMobility) * 2;
}

function successionScore(state: GameState, side: Side): number {
  const enemy = otherSide(side);
  const ownEligible = listSuccessionOptions(
    {
      ...state,
      pendingSuccession: state.pendingSuccession?.side === side
        ? state.pendingSuccession
        : {
            side,
            cause: "captured",
            afterResolveTurn: side
          }
    },
    side
  ).length;
  const enemyEligible = listSuccessionOptions(
    {
      ...state,
      pendingSuccession: state.pendingSuccession?.side === enemy
        ? state.pendingSuccession
        : {
            side: enemy,
            cause: "captured",
            afterResolveTurn: enemy
          }
    },
    enemy
  ).length;

  const ownReserve = (state.featKingLimit - state.sides[side].featKingsUsed) * 45;
  const enemyReserve = (state.featKingLimit - state.sides[enemy].featKingsUsed) * 45;

  return ownEligible * 40 + ownReserve - enemyEligible * 40 - enemyReserve;
}

function crownScore(state: GameState, side: Side): number {
  const enemy = otherSide(side);
  const ownState = state.sides[side];
  const enemyState = state.sides[enemy];
  const ownMonarch = activeMonarch(state, side);
  const enemyMonarch = activeMonarch(state, enemy);

  let score = 0;

  if (ownMonarch?.crown === "feat") {
    score -= 70;
  }
  if (enemyMonarch?.crown === "feat") {
    score += 70;
  }

  if (ownState.primaryKingStatus === "trapped") {
    score -= 110;
  }
  if (enemyState.primaryKingStatus === "trapped") {
    score += 110;
  }
  if (ownState.primaryKingStatus === "captured") {
    score -= 170;
  }
  if (enemyState.primaryKingStatus === "captured") {
    score += 170;
  }

  if (ownMonarch && isMonarchTrapped(state, side)) {
    score -= 220;
  }
  if (enemyMonarch && isMonarchTrapped(state, enemy)) {
    score += 220;
  }

  if (state.pendingSuccession?.side === side) {
    score -= 180;
  }
  if (state.pendingSuccession?.side === enemy) {
    score += 180;
  }

  return score;
}

function evaluateState(state: GameState, side: Side): number {
  if (state.winner) {
    return state.winner === side ? CHECKMATE_SCORE : -CHECKMATE_SCORE;
  }

  return (
    materialScore(state, side) +
    mobilityScore(state, side) +
    successionScore(state, side) +
    crownScore(state, side)
  );
}

function actionPriority(action: EngineAction): number {
  switch (action.type) {
    case "promotion":
      return 10_000 + PIECE_VALUES[action.kind];
    case "succession":
      return 9_000;
    case "move":
      if (action.move.kind === "capture" || action.move.kind === "en-passant") {
        return 8_000;
      }
      if (action.move.kind === "castle-kingside" || action.move.kind === "castle-queenside") {
        return 7_500;
      }
      return 0;
  }
}

function compareActions(a: EngineAction, b: EngineAction): number {
  return actionPriority(b) - actionPriority(a);
}

function search(
  state: GameState,
  rootSide: Side,
  depth: number,
  alpha: number,
  beta: number
): number {
  if (state.winner || depth === 0) {
    return evaluateState(state, rootSide);
  }

  const actions = listActions(state, state.turn).sort(compareActions);
  if (actions.length === 0) {
    return evaluateState(state, rootSide);
  }

  const maximizing = state.turn === rootSide;

  if (maximizing) {
    let value = -Infinity;
    for (const action of actions) {
      value = Math.max(
        value,
        search(applyAction(state, action), rootSide, depth - 1, alpha, beta)
      );
      alpha = Math.max(alpha, value);
      if (beta <= alpha) {
        break;
      }
    }
    return value;
  }

  let value = Infinity;
  for (const action of actions) {
    value = Math.min(
      value,
      search(applyAction(state, action), rootSide, depth - 1, alpha, beta)
    );
    beta = Math.min(beta, value);
    if (beta <= alpha) {
      break;
    }
  }
  return value;
}

export function chooseEngineAction(
  state: GameState,
  side: Side,
  depth = MAX_SEARCH_DEPTH
): EngineAction | null {
  if (state.winner || state.turn !== side) {
    return null;
  }

  const actions = listActions(state, side).sort(compareActions);
  if (actions.length === 0) {
    return null;
  }

  let bestAction = actions[0];
  let bestScore = -Infinity;

  for (const action of actions) {
    const score = search(
      applyAction(state, action),
      side,
      Math.max(0, depth - 1),
      -Infinity,
      Infinity
    );

    if (score > bestScore) {
      bestScore = score;
      bestAction = action;
    }
  }

  return bestAction;
}
