import { expect, test, type Page } from "@playwright/test";

function squareButton(page: Page, square: string) {
  return page.getByRole("button", {
    name: new RegExp(`^${square}(?:\\s|$)`, "i")
  });
}

async function move(page: Page, from: string, to: string) {
  await squareButton(page, from).click();
  await squareButton(page, to).click();
}

async function box(locator: ReturnType<Page["locator"]>) {
  const current = await locator.boundingBox();
  if (!current) {
    throw new Error("Expected locator to have a bounding box.");
  }
  return current;
}

async function center(locator: ReturnType<Page["locator"]>) {
  const current = await box(locator);
  return {
    x: current.x + current.width / 2,
    y: current.y + current.height / 2
  };
}

async function dragWithMouse(page: Page, from: string, to: string) {
  const source = await center(squareButton(page, from));
  const target = await center(squareButton(page, to));

  await page.mouse.move(source.x, source.y);
  await page.mouse.down();
  await page.mouse.move(target.x, target.y, { steps: 10 });
  await page.mouse.up();
}

async function dragWithTouch(page: Page, from: string, to: string) {
  const source = squareButton(page, from);
  const fromPoint = await center(source);
  const toPoint = await center(squareButton(page, to));

  await source.dispatchEvent("pointerdown", {
    pointerId: 7,
    pointerType: "touch",
    isPrimary: true,
    button: 0,
    clientX: fromPoint.x,
    clientY: fromPoint.y
  });
  await source.dispatchEvent("pointermove", {
    pointerId: 7,
    pointerType: "touch",
    isPrimary: true,
    button: 0,
    clientX: toPoint.x,
    clientY: toPoint.y
  });
  await source.dispatchEvent("pointerup", {
    pointerId: 7,
    pointerType: "touch",
    isPrimary: true,
    button: 0,
    clientX: toPoint.x,
    clientY: toPoint.y
  });
}

test.describe("Featchess SPA", () => {
  test("uses standard chess board colors and Lichess-like piece scale", async ({
    page
  }) => {
    await page.goto("/");

    await expect(squareButton(page, "a1")).toHaveClass(/dark/);
    await expect(squareButton(page, "h1")).toHaveClass(/light/);
    await expect(squareButton(page, "a8")).toHaveClass(/light/);

    const kingSquare = await box(squareButton(page, "e1"));
    const kingPiece = await box(squareButton(page, "e1").locator(".piece-token"));

    expect(kingPiece.width / kingSquare.width).toBeGreaterThan(0.9);
    expect(kingPiece.height / kingSquare.height).toBeGreaterThan(0.9);
  });

  test("keeps the board visually dominant on desktop", async ({ page }) => {
    await page.goto("/");

    const hero = await box(page.locator(".hero-panel"));
    const board = await box(page.locator(".board-frame"));
    const info = await box(page.locator(".info-panel"));

    expect(board.width).toBeGreaterThan(hero.width * 2);
    expect(board.width).toBeGreaterThan(info.width * 2);
  });

  test("keeps the board squares even and stable while pieces move", async ({ page }) => {
    await page.goto("/");

    const board = page.locator(".board-grid");
    const initialBoard = await box(board);
    const initialA8 = await box(squareButton(page, "a8"));
    const initialD4 = await box(squareButton(page, "d4"));
    const initialH1 = await box(squareButton(page, "h1"));

    expect(Math.abs(initialBoard.width - initialBoard.height)).toBeLessThan(1);
    expect(Math.abs(initialA8.width - initialA8.height)).toBeLessThan(1);
    expect(Math.abs(initialA8.width - initialD4.width)).toBeLessThan(1);
    expect(Math.abs(initialA8.height - initialD4.height)).toBeLessThan(1);
    expect(Math.abs(initialA8.width - initialH1.width)).toBeLessThan(1);
    expect(Math.abs(initialA8.height - initialH1.height)).toBeLessThan(1);

    await move(page, "e2", "e4");
    await move(page, "d7", "d6");

    const movedBoard = await box(board);
    const movedE4 = await box(squareButton(page, "e4"));
    const movedD6 = await box(squareButton(page, "d6"));
    const movedH1 = await box(squareButton(page, "h1"));

    expect(Math.abs(initialBoard.width - movedBoard.width)).toBeLessThan(1);
    expect(Math.abs(initialBoard.height - movedBoard.height)).toBeLessThan(1);
    expect(Math.abs(movedE4.width - movedE4.height)).toBeLessThan(1);
    expect(Math.abs(movedE4.width - movedD6.width)).toBeLessThan(1);
    expect(Math.abs(movedE4.height - movedD6.height)).toBeLessThan(1);
    expect(Math.abs(movedE4.width - movedH1.width)).toBeLessThan(1);
    expect(Math.abs(movedE4.height - movedH1.height)).toBeLessThan(1);
  });

  test("plays moves and exercises the core controls", async ({ page }) => {
    await page.goto("/");

    await expect(page.getByText("White to move.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Take Back" })).toBeDisabled();
    await move(page, "e2", "e4");

    await expect(page.getByText("Black to move.")).toBeVisible();
    await expect(page.getByText("White pawn e2 -> e4")).toBeVisible();
    await expect(page.getByRole("button", { name: "Take Back" })).toBeEnabled();

    await page.getByRole("button", { name: "Take Back" }).click();
    await expect(page.getByText("White to move.")).toBeVisible();
    await expect(page.getByText("No engagements recorded yet.")).toBeVisible();
    await expect(page.getByRole("button", { name: /^e2 White pawn$/i })).toBeVisible();
    await expect(page.getByRole("button", { name: /^e4 White pawn$/i })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Take Back" })).toBeDisabled();

    await move(page, "e2", "e4");

    await page.getByRole("button", { name: "Flip Board" }).click();
    await expect(page.getByRole("button", { name: "Standard View" })).toBeVisible();

    await page.getByRole("button", { name: "Reset Campaign" }).click();
    await expect(page.getByText("White to move.")).toBeVisible();
    await expect(page.getByText("No engagements recorded yet.")).toBeVisible();

    await page.getByRole("button", { name: "Surrender" }).click();
    await expect(page.getByText("Black wins by surrender.")).toBeVisible();
    await expect(page.getByText("White surrenders.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Surrender" })).toBeDisabled();
  });

  test("supports dragging pieces with a mouse", async ({ page }) => {
    await page.goto("/");

    await dragWithMouse(page, "e2", "e4");

    await expect(page.getByText("Black to move.")).toBeVisible();
    await expect(page.getByText("White pawn e2 -> e4")).toBeVisible();
    await expect(page.getByRole("button", { name: /^e4 White pawn$/i })).toBeVisible();
  });

  test("switches into engine mode and receives an automatic reply", async ({ page }) => {
    await page.goto("/");

    await page.getByRole("combobox", { name: "Game mode" }).selectOption("engine");
    await expect(page.getByText("Engine mode. You command White.")).toBeVisible();

    await move(page, "e2", "e4");

    await expect(page.getByText("White pawn e2 -> e4")).toBeVisible();
    await expect(page.getByText(/^Black (pawn|knight|bishop|rook|queen|king)/i)).toBeVisible();
    await expect(page.getByText("White to move.")).toBeVisible();
  });

  test("handles succession from confinement and lets the new Feat King keep playing", async ({
    page
  }) => {
    await page.goto("/");

    await move(page, "f2", "f3");
    await move(page, "e7", "e6");
    await move(page, "g2", "g4");
    await move(page, "d8", "h4");

    await expect(page.getByText("White must appoint a Feat King")).toBeVisible();
    await page
      .getByRole("button", { name: /appoint bishop at f1 as feat king/i })
      .click();

    await expect(page.getByText("White to move.")).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Feat bishop at f1" })
    ).toBeVisible();

    await page.getByRole("button", { name: "Take Back" }).click();
    await expect(page.getByText("White must appoint a Feat King")).toBeVisible();
    await page
      .getByRole("button", { name: /appoint bishop at f1 as feat king/i })
      .click();

    await move(page, "f1", "f2");

    await expect(page.getByText("Black to move.")).toBeVisible();
    await expect(page.getByText("White Feat bishop f1 -> f2")).toBeVisible();
    await expect(
      page.getByText("White king escapes confinement and reclaims the crown.")
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "King at e1" })
    ).toBeVisible();
  });

});
