export type Side = "white" | "black";

export type PieceKind =
  | "king"
  | "queen"
  | "rook"
  | "bishop"
  | "knight"
  | "pawn";

export type Square = {
  file: number;
  rank: number;
};

export type MoveKind =
  | "move"
  | "capture"
  | "castle-kingside"
  | "castle-queenside"
  | "en-passant";

export type GameResultReason =
  | "surrender"
  | "no-succession"
  | "feat-limit";

export type PendingSuccessionCause = "trapped" | "captured";

export type Piece = {
  id: string;
  side: Side;
  kind: PieceKind;
  originalKind: PieceKind;
  position: Square | null;
  hasMoved: boolean;
  promotedFromPawn: boolean;
  crown: "none" | "feat";
};

export type MoveCandidate = {
  pieceId: string;
  from: Square;
  to: Square;
  kind: MoveKind;
  captureId?: string;
  rookId?: string;
  rookFrom?: Square;
  rookTo?: Square;
  enPassantVictimId?: string;
};

export type PendingPromotion = {
  side: Side;
  pieceId: string;
  afterResolveTurn: Side;
};

export type PendingSuccession = {
  side: Side;
  cause: PendingSuccessionCause;
  afterResolveTurn: Side;
};

export type MoveRecord =
  | {
      type: "move";
      side: Side;
      text: string;
    }
  | {
      type: "succession";
      side: Side;
      text: string;
    }
  | {
      type: "state";
      side: Side;
      text: string;
    }
  | {
      type: "result";
      side: Side;
      text: string;
    };

export type SideState = {
  primaryKingId: string;
  activeMonarchId: string | null;
  primaryKingStatus: "active" | "trapped" | "captured";
  featKingsUsed: number;
};

export type GameState = {
  featKingLimit: number;
  turn: Side;
  pieces: Record<string, Piece>;
  board: Record<string, string | undefined>;
  sides: Record<Side, SideState>;
  enPassantTarget: Square | null;
  enPassantVictimId: string | null;
  pendingPromotion: PendingPromotion | null;
  pendingSuccession: PendingSuccession | null;
  winner: Side | null;
  resultReason: GameResultReason | null;
  history: MoveRecord[];
};
