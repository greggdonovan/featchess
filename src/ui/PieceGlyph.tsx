import type { Piece, PieceKind } from "../engine";

type PieceGlyphProps = {
  piece: Piece;
  activeMonarch: boolean;
  primaryTrapped: boolean;
  dragging?: boolean;
};

function badgeLabel(kind: PieceKind): string {
  switch (kind) {
    case "queen":
      return "Q";
    case "rook":
      return "R";
    case "bishop":
      return "B";
    case "knight":
      return "N";
    case "king":
      return "K";
    case "pawn":
      return "P";
  }
}

function pieceLetter(kind: PieceKind): "P" | "N" | "B" | "R" | "Q" | "K" {
  switch (kind) {
    case "pawn":
      return "P";
    case "knight":
      return "N";
    case "bishop":
      return "B";
    case "rook":
      return "R";
    case "queen":
      return "Q";
    case "king":
      return "K";
  }
}

function pieceAsset(piece: Piece): string {
  const sidePrefix = piece.side === "white" ? "w" : "b";
  const kind = piece.crown === "feat" ? "king" : piece.kind;
  return `${import.meta.env.BASE_URL}piece/cburnett/${sidePrefix}${pieceLetter(kind)}.svg`;
}

export function PieceGlyph({
  piece,
  activeMonarch,
  primaryTrapped,
  dragging = false
}: PieceGlyphProps) {
  const classes = [
    "piece-token",
    piece.side,
    activeMonarch ? "monarch" : "",
    piece.crown === "feat" ? "feat" : "",
    primaryTrapped ? "trapped" : "",
    dragging ? "dragging-source" : ""
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <div className={classes}>
      <img
        className="piece-glyph"
        src={pieceAsset(piece)}
        alt=""
        aria-hidden="true"
        draggable={false}
      />
      {primaryTrapped ? <span className="piece-slash" aria-hidden="true" /> : null}
      {piece.crown === "feat" ? (
        <span className="piece-badge">{badgeLabel(piece.originalKind)}</span>
      ) : null}
    </div>
  );
}
