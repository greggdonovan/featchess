import { devices, expect, test, type Page } from "@playwright/test";

const { defaultBrowserType: _defaultBrowserType, ...iphone13 } = devices["iPhone 13"];

function squareButton(page: Page, square: string) {
  return page.getByRole("button", {
    name: new RegExp(`^${square}(?:\\s|$)`, "i")
  });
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

test.use({
  ...iphone13,
  browserName: "chromium"
});

test("supports dragging pieces with touch input", async ({ page }) => {
  await page.goto("/");

  await dragWithTouch(page, "e2", "e4");

  await expect(page.getByText("Black to move.")).toBeVisible();
  await expect(page.getByText("White pawn e2 -> e4")).toBeVisible();
  await expect(page.getByRole("button", { name: /^e4 White pawn$/i })).toBeVisible();
});
