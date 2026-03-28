import type {
  GameResultReason,
  GameState,
  MoveCandidate,
  PendingSuccessionCause,
  Piece,
  PieceKind,
  Side,
  Square
} from "./types";

const FILES = ["a", "b", "c", "d", "e", "f", "g", "h"] as const;
const KNIGHT_DELTAS = [
  [1, 2],
  [2, 1],
  [2, -1],
  [1, -2],
  [-1, -2],
  [-2, -1],
  [-2, 1],
  [-1, 2]
] as const;
const KING_DELTAS = [
  [-1, -1],
  [0, -1],
  [1, -1],
  [-1, 0],
  [1, 0],
  [-1, 1],
  [0, 1],
  [1, 1]
] as const;
const BISHOP_DELTAS = [
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1]
] as const;
const ROOK_DELTAS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1]
] as const;

function cloneSquare(square: Square | null): Square | null {
  return square ? { ...square } : null;
}

function clonePiece(piece: Piece): Piece {
  return {
    ...piece,
    position: cloneSquare(piece.position)
  };
}

function cloneState(state: GameState): GameState {
  return {
    ...state,
    board: { ...state.board },
    pieces: Object.fromEntries(
      Object.entries(state.pieces).map(([id, piece]) => [id, clonePiece(piece)])
    ),
    sides: {
      white: { ...state.sides.white },
      black: { ...state.sides.black }
    },
    enPassantTarget: cloneSquare(state.enPassantTarget),
    pendingPromotion: state.pendingPromotion
      ? { ...state.pendingPromotion }
      : null,
    pendingSuccession: state.pendingSuccession
      ? { ...state.pendingSuccession }
      : null,
    history: [...state.history]
  };
}

function otherSide(side: Side): Side {
  return side === "white" ? "black" : "white";
}

function squareKey(square: Square): string {
  return `${square.file},${square.rank}`;
}

function onBoard(square: Square): boolean {
  return (
    square.file >= 0 &&
    square.file < 8 &&
    square.rank >= 0 &&
    square.rank < 8
  );
}

function addSquare(square: Square, deltaFile: number, deltaRank: number): Square {
  return { file: square.file + deltaFile, rank: square.rank + deltaRank };
}

function getPieceById(state: GameState, pieceId: string): Piece {
  const piece = state.pieces[pieceId];
  if (!piece) {
    throw new Error(`Unknown piece: ${pieceId}`);
  }
  return piece;
}

export function getPieceAt(state: GameState, square: Square): Piece | null {
  const occupantId = state.board[squareKey(square)];
  return occupantId ? state.pieces[occupantId] ?? null : null;
}

function setPiecePosition(
  state: GameState,
  pieceId: string,
  nextSquare: Square | null
): void {
  const piece = getPieceById(state, pieceId);
  if (piece.position) {
    delete state.board[squareKey(piece.position)];
  }
  piece.position = cloneSquare(nextSquare);
  if (nextSquare) {
    state.board[squareKey(nextSquare)] = pieceId;
  }
}

function capturePiece(state: GameState, pieceId: string): void {
  const piece = getPieceById(state, pieceId);
  if (!piece.position) {
    return;
  }
  if (pieceId === state.sides[piece.side].primaryKingId) {
    state.sides[piece.side].primaryKingStatus = "captured";
  }
  setPiecePosition(state, pieceId, null);
  if (state.sides[piece.side].activeMonarchId === pieceId) {
    state.sides[piece.side].activeMonarchId = pieceId;
  }
}

function createPiece(
  side: Side,
  kind: PieceKind,
  file: number,
  rank: number
): Piece {
  return {
    id: `${side}-${kind}-${file}-${rank}`,
    side,
    kind,
    originalKind: kind,
    position: { file, rank },
    hasMoved: false,
    promotedFromPawn: false,
    crown: "none"
  };
}

function createInitialPieces(): Record<string, Piece> {
  const pieces: Piece[] = [];
  const backRank: PieceKind[] = [
    "rook",
    "knight",
    "bishop",
    "queen",
    "king",
    "bishop",
    "knight",
    "rook"
  ];

  for (let file = 0; file < 8; file += 1) {
    pieces.push(createPiece("white", backRank[file], file, 0));
    pieces.push(createPiece("white", "pawn", file, 1));
    pieces.push(createPiece("black", "pawn", file, 6));
    pieces.push(createPiece("black", backRank[file], file, 7));
  }

  return Object.fromEntries(pieces.map((piece) => [piece.id, piece]));
}

function buildBoard(pieces: Record<string, Piece>): Record<string, string | undefined> {
  const board: Record<string, string | undefined> = {};
  Object.values(pieces).forEach((piece) => {
    if (piece.position) {
      board[squareKey(piece.position)] = piece.id;
    }
  });
  return board;
}

export function createInitialGame(featKingLimit = 1): GameState {
  const pieces = createInitialPieces();
  const whiteKingId = "white-king-4-0";
  const blackKingId = "black-king-4-7";

  return {
    featKingLimit,
    turn: "white",
    pieces,
    board: buildBoard(pieces),
    sides: {
      white: {
        primaryKingId: whiteKingId,
        activeMonarchId: whiteKingId,
        primaryKingStatus: "active",
        featKingsUsed: 0
      },
      black: {
        primaryKingId: blackKingId,
        activeMonarchId: blackKingId,
        primaryKingStatus: "active",
        featKingsUsed: 0
      }
    },
    enPassantTarget: null,
    enPassantVictimId: null,
    pendingPromotion: null,
    pendingSuccession: null,
    winner: null,
    resultReason: null,
    history: []
  };
}

export function algebraic(square: Square): string {
  return `${FILES[square.file]}${square.rank + 1}`;
}

function pieceLabel(kind: PieceKind): string {
  return kind === "knight" ? "knight" : kind;
}

function describePiece(piece: Piece): string {
  if (piece.crown === "feat") {
    return `Feat ${pieceLabel(piece.originalKind)}`;
  }
  return pieceLabel(piece.kind);
}

function pushHistory(state: GameState, entry: GameState["history"][number]): void {
  state.history.push(entry);
}

function getPromotionOptions(state: GameState, side: Side): PieceKind[] {
  const activeId = state.sides[side].activeMonarchId;
  const bannedKind =
    activeId && activeId !== state.sides[side].primaryKingId
      ? state.pieces[activeId]?.originalKind ?? null
      : null;

  return ["queen", "rook", "bishop", "knight"].filter(
    (kind): kind is PieceKind => kind !== bannedKind
  );
}

function pieceIsInactiveTrappedKing(state: GameState, piece: Piece): boolean {
  const sideState = state.sides[piece.side];
  return (
    piece.id === sideState.primaryKingId &&
    sideState.primaryKingStatus === "trapped" &&
    sideState.activeMonarchId !== piece.id
  );
}

function forEachRay(
  state: GameState,
  from: Square,
  deltas: readonly (readonly [number, number])[],
  visit: (target: Square, occupant: Piece | null) => boolean
): void {
  deltas.forEach(([deltaFile, deltaRank]) => {
    let cursor = addSquare(from, deltaFile, deltaRank);

    while (onBoard(cursor)) {
      const occupant = getPieceAt(state, cursor);
      const shouldStop = visit(cursor, occupant);
      if (shouldStop || occupant) {
        break;
      }
      cursor = addSquare(cursor, deltaFile, deltaRank);
    }
  });
}

function getControlledSquaresForPiece(state: GameState, piece: Piece): Square[] {
  if (!piece.position) {
    return [];
  }
  const controlled: Square[] = [];

  switch (piece.kind) {
    case "pawn": {
      const direction = piece.side === "white" ? 1 : -1;
      [-1, 1].forEach((deltaFile) => {
        const target = addSquare(piece.position!, deltaFile, direction);
        if (onBoard(target)) {
          controlled.push(target);
        }
      });
      break;
    }
    case "knight": {
      KNIGHT_DELTAS.forEach(([deltaFile, deltaRank]) => {
        const target = addSquare(piece.position!, deltaFile, deltaRank);
        if (onBoard(target)) {
          controlled.push(target);
        }
      });
      break;
    }
    case "bishop": {
      forEachRay(state, piece.position, BISHOP_DELTAS, (target) => {
        controlled.push(target);
        return false;
      });
      break;
    }
    case "rook": {
      forEachRay(state, piece.position, ROOK_DELTAS, (target) => {
        controlled.push(target);
        return false;
      });
      break;
    }
    case "queen": {
      forEachRay(
        state,
        piece.position,
        [...BISHOP_DELTAS, ...ROOK_DELTAS],
        (target) => {
          controlled.push(target);
          return false;
        }
      );
      break;
    }
    case "king": {
      KING_DELTAS.forEach(([deltaFile, deltaRank]) => {
        const target = addSquare(piece.position!, deltaFile, deltaRank);
        if (onBoard(target)) {
          controlled.push(target);
        }
      });
      break;
    }
  }

  return controlled;
}

function squareIsControlled(state: GameState, side: Side, square: Square): boolean {
  return Object.values(state.pieces).some((piece) => {
    if (piece.side !== side || !piece.position) {
      return false;
    }
    return getControlledSquaresForPiece(state, piece).some(
      (controlled) => controlled.file === square.file && controlled.rank === square.rank
    );
  });
}

function monarchIsUnderAttack(state: GameState, side: Side, piece: Piece): boolean {
  if (!piece.position) {
    return false;
  }
  return squareIsControlled(state, otherSide(side), piece.position);
}

function searchStateForSide(state: GameState, side: Side): GameState {
  return {
    ...state,
    turn: side,
    pendingPromotion: null,
    pendingSuccession: null,
    winner: null,
    resultReason: null
  };
}

function simulateMoveWithoutResolution(state: GameState, move: MoveCandidate): GameState {
  const next = cloneState(state);
  executeMoveOnState(next, move);
  return next;
}

function activeMonarchAfterPotentialReversion(state: GameState, side: Side): Piece | null {
  const sideState = state.sides[side];
  const primaryKing = state.pieces[sideState.primaryKingId];

  if (
    sideState.primaryKingStatus === "trapped" &&
    sideState.activeMonarchId !== sideState.primaryKingId &&
    primaryKing?.position &&
    !monarchIsUnderAttack(state, side, primaryKing)
  ) {
    return primaryKing;
  }

  const activeId = sideState.activeMonarchId;
  return activeId ? state.pieces[activeId] ?? null : null;
}

function trapTargetAfterMove(state: GameState, side: Side): Piece | null {
  return activeMonarchAfterPotentialReversion(state, side);
}

function sideHasEscapeMove(state: GameState, side: Side): boolean {
  const moveSearchState = searchStateForSide(state, side);

  return Object.values(moveSearchState.pieces)
    .filter((piece) => piece.side === side && piece.position)
    .some((piece) =>
      listLegalMoves(moveSearchState, piece.id).some((move) => {
        const simulated = simulateMoveWithoutResolution(moveSearchState, move);
        const monarch = trapTargetAfterMove(simulated, side);
        return Boolean(
          monarch?.position && !monarchIsUnderAttack(simulated, side, monarch)
        );
      })
    );
}

function monarchIsTrapped(state: GameState, side: Side): boolean {
  const monarch = trapTargetAfterMove(state, side);
  if (!monarch?.position) {
    return false;
  }
  return monarchIsUnderAttack(state, side, monarch) && !sideHasEscapeMove(state, side);
}

export function isMonarchTrapped(state: GameState, side: Side): boolean {
  return monarchIsTrapped(state, side);
}

function primaryKingHasEscaped(state: GameState, side: Side): boolean {
  const sideState = state.sides[side];
  if (sideState.primaryKingStatus !== "trapped") {
    return false;
  }
  const king = state.pieces[sideState.primaryKingId];
  if (!king?.position) {
    return false;
  }
  return !monarchIsUnderAttack(state, side, king);
}

function revertActiveFeatKing(state: GameState, side: Side): void {
  const activeId = state.sides[side].activeMonarchId;
  if (!activeId || activeId === state.sides[side].primaryKingId) {
    return;
  }
  const piece = state.pieces[activeId];
  if (!piece || !piece.position) {
    return;
  }
  piece.kind = piece.originalKind;
  piece.crown = "none";
}

function resolvePrimaryKingEscape(state: GameState): void {
  (["white", "black"] as Side[]).forEach((side) => {
    if (!primaryKingHasEscaped(state, side)) {
      return;
    }
    revertActiveFeatKing(state, side);
    state.sides[side].activeMonarchId = state.sides[side].primaryKingId;
    state.sides[side].primaryKingStatus = "active";
    pushHistory(state, {
      type: "state",
      side,
      text: `${sideLabel(side)} king escapes confinement and reclaims the crown.`
    });
  });
}

function listEligibleSuccessors(state: GameState, side: Side): Piece[] {
  const activeId = state.sides[side].activeMonarchId;
  return Object.values(state.pieces)
    .filter((piece) => piece.side === side && piece.position)
    .filter((piece) => piece.id !== activeId)
    .filter((piece) => ["queen", "rook", "bishop", "knight"].includes(piece.originalKind))
    .map((piece) => piece as Piece);
}

export function listSuccessionOptions(state: GameState, side: Side): Piece[] {
  if (!state.pendingSuccession || state.pendingSuccession.side !== side) {
    return [];
  }
  return listEligibleSuccessors(state, side);
}

function concludeGame(
  state: GameState,
  loser: Side,
  reason: GameResultReason
): GameState {
  state.winner = otherSide(loser);
  state.resultReason = reason;
  state.pendingPromotion = null;
  state.pendingSuccession = null;
  pushHistory(state, {
    type: "result",
    side: loser,
    text:
      reason === "surrender"
        ? `${sideLabel(loser)} surrenders.`
        : reason === "feat-limit"
          ? `${sideLabel(loser)} has reached the Feat King limit.`
          : `${sideLabel(loser)} has no nobility left for succession.`
  });
  return state;
}

function getSuccessionNeed(
  state: GameState,
  side: Side
): { cause: PendingSuccessionCause } | null {
  const activeId = state.sides[side].activeMonarchId;
  if (!activeId) {
    return null;
  }

  const activePiece = state.pieces[activeId];
  if (!activePiece?.position) {
    return { cause: "captured" };
  }

  if (isMonarchTrapped(state, side)) {
    return { cause: "trapped" };
  }

  return null;
}

function resolveImmediateState(
  state: GameState,
  prioritySide: Side,
  afterResolveTurn: Side
): GameState {
  resolvePrimaryKingEscape(state);

  const firstNeed = getSuccessionNeed(state, prioritySide);
  if (firstNeed) {
    return prepareSuccession(state, prioritySide, firstNeed.cause, afterResolveTurn);
  }

  const secondSide = otherSide(prioritySide);
  const secondNeed = getSuccessionNeed(state, secondSide);
  if (secondNeed) {
    return prepareSuccession(state, secondSide, secondNeed.cause, afterResolveTurn);
  }

  state.pendingSuccession = null;
  state.turn = afterResolveTurn;
  return state;
}

function prepareSuccession(
  state: GameState,
  side: Side,
  cause: PendingSuccessionCause,
  afterResolveTurn: Side
): GameState {
  const sideState = state.sides[side];
  const options = listEligibleSuccessors(state, side);
  if (sideState.featKingsUsed >= state.featKingLimit) {
    return concludeGame(state, side, "feat-limit");
  }
  if (options.length === 0) {
    return concludeGame(state, side, "no-succession");
  }
  if (cause === "trapped" && sideState.activeMonarchId === sideState.primaryKingId) {
    sideState.primaryKingStatus = "trapped";
  }
  if (cause === "captured" && sideState.activeMonarchId === sideState.primaryKingId) {
    sideState.primaryKingStatus = "captured";
  }
  state.pendingSuccession = {
    side,
    cause,
    afterResolveTurn
  };
  state.turn = side;
  return state;
}

function cloneMove(move: MoveCandidate): MoveCandidate {
  return {
    ...move,
    from: { ...move.from },
    to: { ...move.to },
    rookFrom: move.rookFrom ? { ...move.rookFrom } : undefined,
    rookTo: move.rookTo ? { ...move.rookTo } : undefined
  };
}

function listSlidingMoves(
  state: GameState,
  piece: Piece,
  deltas: readonly (readonly [number, number])[]
): MoveCandidate[] {
  if (!piece.position) {
    return [];
  }
  const moves: MoveCandidate[] = [];
  forEachRay(state, piece.position, deltas, (target, occupant) => {
    if (occupant?.side === piece.side) {
      return true;
    }
    moves.push({
      pieceId: piece.id,
      from: piece.position!,
      to: target,
      kind: occupant ? "capture" : "move",
      captureId: occupant?.id
    });
    return Boolean(occupant);
  });
  return moves;
}

function listCastlingMoves(state: GameState, piece: Piece): MoveCandidate[] {
  if (!piece.position || piece.id !== state.sides[piece.side].primaryKingId) {
    return [];
  }
  const sideState = state.sides[piece.side];
  if (sideState.activeMonarchId !== piece.id || sideState.primaryKingStatus !== "active") {
    return [];
  }
  if (piece.hasMoved) {
    return [];
  }
  const rank = piece.side === "white" ? 0 : 7;
  const rookTargets = [
    {
      rookSquare: { file: 7, rank },
      emptyFiles: [5, 6],
      kingTo: { file: 6, rank },
      rookTo: { file: 5, rank },
      kind: "castle-kingside" as const
    },
    {
      rookSquare: { file: 0, rank },
      emptyFiles: [1, 2, 3],
      kingTo: { file: 2, rank },
      rookTo: { file: 3, rank },
      kind: "castle-queenside" as const
    }
  ];

  return rookTargets.flatMap((entry) => {
    const rook = getPieceAt(state, entry.rookSquare);
    if (
      !rook ||
      rook.side !== piece.side ||
      rook.kind !== "rook" ||
      rook.originalKind !== "rook" ||
      rook.hasMoved
    ) {
      return [];
    }
    const blocked = entry.emptyFiles.some((file) =>
      Boolean(getPieceAt(state, { file, rank }))
    );
    if (blocked) {
      return [];
    }
    return [
      {
        pieceId: piece.id,
        from: piece.position!,
        to: entry.kingTo,
        kind: entry.kind,
        rookId: rook.id,
        rookFrom: entry.rookSquare,
        rookTo: entry.rookTo
      }
    ];
  });
}

function listPawnMoves(state: GameState, piece: Piece): MoveCandidate[] {
  if (!piece.position) {
    return [];
  }
  const direction = piece.side === "white" ? 1 : -1;
  const startRank = piece.side === "white" ? 1 : 6;
  const moves: MoveCandidate[] = [];
  const forwardOne = addSquare(piece.position, 0, direction);
  if (onBoard(forwardOne) && !getPieceAt(state, forwardOne)) {
    moves.push({
      pieceId: piece.id,
      from: piece.position,
      to: forwardOne,
      kind: "move"
    });
    const forwardTwo = addSquare(piece.position, 0, direction * 2);
    if (
      piece.position.rank === startRank &&
      !piece.hasMoved &&
      onBoard(forwardTwo) &&
      !getPieceAt(state, forwardTwo)
    ) {
      moves.push({
        pieceId: piece.id,
        from: piece.position,
        to: forwardTwo,
        kind: "move"
      });
    }
  }
  [-1, 1].forEach((deltaFile) => {
    const target = addSquare(piece.position!, deltaFile, direction);
    if (!onBoard(target)) {
      return;
    }
    const occupant = getPieceAt(state, target);
    if (occupant && occupant.side !== piece.side) {
      moves.push({
        pieceId: piece.id,
        from: piece.position!,
        to: target,
        kind: "capture",
        captureId: occupant.id
      });
      return;
    }
    if (
      state.enPassantTarget &&
      target.file === state.enPassantTarget.file &&
      target.rank === state.enPassantTarget.rank &&
      state.enPassantVictimId
    ) {
      moves.push({
        pieceId: piece.id,
        from: piece.position!,
        to: target,
        kind: "en-passant",
        enPassantVictimId: state.enPassantVictimId
      });
    }
  });
  return moves;
}

function listKingMoves(state: GameState, piece: Piece): MoveCandidate[] {
  if (!piece.position) {
    return [];
  }
  const moves: MoveCandidate[] = [];
  KING_DELTAS.forEach(([deltaFile, deltaRank]) => {
    const target = addSquare(piece.position!, deltaFile, deltaRank);
    if (!onBoard(target)) {
      return;
    }
    const occupant = getPieceAt(state, target);
    if (occupant?.side === piece.side) {
      return;
    }
    moves.push({
      pieceId: piece.id,
      from: piece.position!,
      to: target,
      kind: occupant ? "capture" : "move",
      captureId: occupant?.id
    });
  });
  return [...moves, ...listCastlingMoves(state, piece)];
}

export function listLegalMoves(state: GameState, pieceId: string): MoveCandidate[] {
  if (state.winner || state.pendingPromotion || state.pendingSuccession) {
    return [];
  }
  const piece = state.pieces[pieceId];
  if (!piece?.position || piece.side !== state.turn) {
    return [];
  }
  if (pieceIsInactiveTrappedKing(state, piece)) {
    return [];
  }

  switch (piece.kind) {
    case "pawn":
      return listPawnMoves(state, piece).map(cloneMove);
    case "knight":
      return KNIGHT_DELTAS.flatMap(([deltaFile, deltaRank]) => {
        const target = addSquare(piece.position!, deltaFile, deltaRank);
        if (!onBoard(target)) {
          return [];
        }
        const occupant = getPieceAt(state, target);
        if (occupant?.side === piece.side) {
          return [];
        }
        const move: MoveCandidate = {
          pieceId,
          from: piece.position!,
          to: target,
          kind: occupant ? "capture" : "move",
          captureId: occupant?.id
        };
        return [move];
      }).map(cloneMove);
    case "bishop":
      return listSlidingMoves(state, piece, BISHOP_DELTAS).map(cloneMove);
    case "rook":
      return listSlidingMoves(state, piece, ROOK_DELTAS).map(cloneMove);
    case "queen":
      return listSlidingMoves(state, piece, [...BISHOP_DELTAS, ...ROOK_DELTAS]).map(
        cloneMove
      );
    case "king":
      return listKingMoves(state, piece).map(cloneMove);
  }
}

function moveNeedsPromotion(piece: Piece, target: Square): boolean {
  return (
    piece.kind === "pawn" &&
    ((piece.side === "white" && target.rank === 7) ||
      (piece.side === "black" && target.rank === 0))
  );
}

function executeMoveOnState(state: GameState, move: MoveCandidate): Piece {
  state.enPassantTarget = null;
  state.enPassantVictimId = null;

  const piece = getPieceById(state, move.pieceId);

  if (move.kind === "capture" && move.captureId) {
    capturePiece(state, move.captureId);
  }

  if (move.kind === "en-passant" && move.enPassantVictimId) {
    capturePiece(state, move.enPassantVictimId);
  }

  if (
    (move.kind === "castle-kingside" || move.kind === "castle-queenside") &&
    move.rookId &&
    move.rookTo
  ) {
    setPiecePosition(state, piece.id, move.to);
    setPiecePosition(state, move.rookId, move.rookTo);
    getPieceById(state, move.rookId).hasMoved = true;
  } else {
    setPiecePosition(state, piece.id, move.to);
  }

  if (piece.kind === "pawn" && Math.abs(move.to.rank - move.from.rank) === 2) {
    state.enPassantTarget = {
      file: move.from.file,
      rank: (move.from.rank + move.to.rank) / 2
    };
    state.enPassantVictimId = piece.id;
  }

  piece.hasMoved = true;
  return piece;
}

function moveText(piece: Piece, move: MoveCandidate): string {
  const label = piece.crown === "feat" ? `Feat ${piece.originalKind}` : piece.kind;
  const connector =
    move.kind === "capture" || move.kind === "en-passant" ? "x" : "->";
  if (move.kind === "castle-kingside") {
    return `${sideLabel(piece.side)} castles kingside`;
  }
  if (move.kind === "castle-queenside") {
    return `${sideLabel(piece.side)} castles queenside`;
  }
  return `${sideLabel(piece.side)} ${label} ${algebraic(move.from)} ${connector} ${algebraic(move.to)}`;
}

export function applyMove(state: GameState, move: MoveCandidate): GameState {
  if (state.winner || state.pendingPromotion || state.pendingSuccession) {
    throw new Error("Cannot move while the game is waiting on another decision.");
  }

  const legal = listLegalMoves(state, move.pieceId);
  const chosen = legal.find(
    (candidate) =>
      candidate.to.file === move.to.file &&
      candidate.to.rank === move.to.rank &&
      candidate.kind === move.kind
  );
  if (!chosen) {
    throw new Error("Illegal move.");
  }

  const next = cloneState(state);
  const movedPiece = executeMoveOnState(next, chosen);

  pushHistory(next, {
    type: "move",
    side: movedPiece.side,
    text: moveText(movedPiece, chosen)
  });

  const nextTurn = otherSide(movedPiece.side);
  if (moveNeedsPromotion(movedPiece, chosen.to)) {
    next.pendingPromotion = {
      side: movedPiece.side,
      pieceId: movedPiece.id,
      afterResolveTurn: nextTurn
    };
    next.turn = movedPiece.side;
    return next;
  }

  return resolveImmediateState(next, movedPiece.side, nextTurn);
}

export function listPromotionChoices(state: GameState): PieceKind[] {
  if (!state.pendingPromotion) {
    return [];
  }
  return getPromotionOptions(state, state.pendingPromotion.side);
}

export function choosePromotion(state: GameState, kind: PieceKind): GameState {
  if (!state.pendingPromotion) {
    throw new Error("No promotion is pending.");
  }

  const allowed = listPromotionChoices(state);
  if (!allowed.includes(kind)) {
    throw new Error("Invalid promotion piece.");
  }

  const next = cloneState(state);
  const pending = next.pendingPromotion!;
  const piece = getPieceById(next, pending.pieceId);
  piece.kind = kind;
  piece.originalKind = kind;
  piece.promotedFromPawn = true;
  next.pendingPromotion = null;
  pushHistory(next, {
    type: "state",
    side: pending.side,
    text: `${sideLabel(pending.side)} pawn promotes to ${kind}.`
  });
  return resolveImmediateState(next, pending.side, pending.afterResolveTurn);
}

export function chooseSuccession(state: GameState, pieceId: string): GameState {
  if (!state.pendingSuccession) {
    throw new Error("No succession is pending.");
  }

  const options = listSuccessionOptions(state, state.pendingSuccession.side).map(
    (piece) => piece.id
  );
  if (!options.includes(pieceId)) {
    throw new Error("Invalid Feat King choice.");
  }

  const next = cloneState(state);
  const pending = next.pendingSuccession!;
  const sideState = next.sides[pending.side];
  const previousActiveId = sideState.activeMonarchId;

  if (
    pending.cause === "trapped" &&
    previousActiveId &&
    previousActiveId !== sideState.primaryKingId
  ) {
    revertActiveFeatKing(next, pending.side);
  }

  const successor = getPieceById(next, pieceId);
  successor.kind = "king";
  successor.crown = "feat";
  sideState.activeMonarchId = successor.id;
  sideState.featKingsUsed += 1;
  next.pendingSuccession = null;

  pushHistory(next, {
    type: "succession",
    side: pending.side,
    text: `${sideLabel(pending.side)} crowns ${pieceLabel(successor.originalKind)} at ${algebraic(successor.position!)} as Feat King.`
  });

  return resolveImmediateState(next, pending.side, pending.afterResolveTurn);
}

export function surrender(state: GameState, side: Side = state.turn): GameState {
  if (state.winner) {
    return state;
  }
  const next = cloneState(state);
  return concludeGame(next, side, "surrender");
}

export function activeMonarch(state: GameState, side: Side): Piece | null {
  const activeId = state.sides[side].activeMonarchId;
  return activeId ? state.pieces[activeId] ?? null : null;
}

export function sideLabel(side: Side): string {
  return side === "white" ? "White" : "Black";
}

export function isSquareEqual(a: Square, b: Square): boolean {
  return a.file === b.file && a.rank === b.rank;
}

export function squareClassParity(square: Square): "light" | "dark" {
  return (square.file + square.rank) % 2 === 1 ? "light" : "dark";
}

export function createEmptyGame(featKingLimit = 1): GameState {
  return {
    featKingLimit,
    turn: "white",
    pieces: {},
    board: {},
    sides: {
      white: {
        primaryKingId: "white-king",
        activeMonarchId: null,
        primaryKingStatus: "captured",
        featKingsUsed: 0
      },
      black: {
        primaryKingId: "black-king",
        activeMonarchId: null,
        primaryKingStatus: "captured",
        featKingsUsed: 0
      }
    },
    enPassantTarget: null,
    enPassantVictimId: null,
    pendingPromotion: null,
    pendingSuccession: null,
    winner: null,
    resultReason: null,
    history: []
  };
}

export function placePiece(
  state: GameState,
  piece: Omit<Piece, "id"> & { id?: string }
): GameState {
  const next = cloneState(state);
  const id =
    piece.id ??
    `${piece.side}-${piece.originalKind}-${piece.position?.file ?? "x"}-${piece.position?.rank ?? "x"}`;
  next.pieces[id] = {
    ...piece,
    id,
    position: cloneSquare(piece.position)
  };
  if (piece.position) {
    next.board[squareKey(piece.position)] = id;
  }
  if (piece.originalKind === "king") {
    next.sides[piece.side].primaryKingId = id;
    if (next.sides[piece.side].primaryKingStatus === "captured") {
      next.sides[piece.side].primaryKingStatus = "active";
    }
    if (!next.sides[piece.side].activeMonarchId) {
      next.sides[piece.side].activeMonarchId = id;
    }
  }
  return next;
}
