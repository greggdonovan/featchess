# Featchess

Single-page Feat Chess implementation based on the local proposal PDF. The app is built with React, Vite, and strict TypeScript, and the core engine is covered by Vitest tests.

## Scripts

- `npm install`
- `npm run dev`
- `npm test`
- `npm run test:coverage`
- `npx playwright install chromium`
- `npm run test:e2e`
- `npm run build`

## Hosting

The app is configured for static hosting with relative asset paths, so the generated `dist/` output works for a project site such as `github.com/greggdonovan/featchess`.

A GitHub Pages workflow is included at `.github/workflows/deploy-pages.yml`. Once the repository is pushed to `main`, enable GitHub Pages in the repository settings and choose **GitHub Actions** as the source.

## Rules Implemented

- Standard chess movement, promotion, en passant, and castling.
- No check or checkmate.
- A reigning King or Feat King is considered trapped when they have no legal adjacent move that avoids immediate capture.
- King capture or confinement triggers immediate Feat King succession if the side still has eligible nobility and remaining Feat King allowance.
- A trapped original king can automatically reclaim the crown when the confinement breaks.
- Promotion into the reigning Feat King's original type is blocked during that reign.

## Implementation Assumptions

The proposal is strong on concept but leaves a few operational details underspecified. This implementation makes these choices explicitly:

- The chosen Feat King remains on its current square and changes movement to king-like movement while reigning.
- The trapped original king stays on the board as a physical blocker and capture target, but cannot be moved while another Feat King reigns.
- Castling keeps standard occupancy and movement-history requirements, but ignores attack-based restrictions because the proposal removes check and allows kings to enter danger freely.
- The promotion restriction is treated as a type ban: while a rook is reigning as Feat King, for example, pawns cannot promote to rook.

## Test Coverage

- Engine and SPA component tests run under Vitest.
- Browser end-to-end tests run under Playwright against the built single-page app.
- The engine test suite covers succession chains, escape and reversion, trapped and captured monarch flows, castling, en passant, promotion restrictions, promoted nobles, surrender, and illegal action guards.
- The SPA tests cover square interaction, move execution, reset and surrender controls, promotion, succession, and a real browser flow where a king is captured, a Feat King is appointed, and play continues.
