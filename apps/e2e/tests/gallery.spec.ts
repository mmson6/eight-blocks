import { only } from "../src/lists";
import { press } from "../src/shop";
import { expect, isSound, type Page, test } from "../src/test";

// Every piece of packages/ui on one page, in every state it has. Pages show most of them in one state only, so a
// button nobody can read while a finger rests on it, or a focus nobody sees, is found here.

test.beforeEach(({ page }) => page.goto("/gallery"));

const now = (page: Page) =>
  page.evaluate(() => {
    const on = document.activeElement as HTMLElement | null;
    if (!on || on === document.body) return null;
    const seen = (e: Element) => {
      const s = getComputedStyle(e);
      return (s.outlineStyle !== "none" && Number.parseFloat(s.outlineWidth) >= 2) || s.boxShadow !== "none";
    };
    // Some pieces show it on the frame around them: the search box, the choice with its two lines.
    const frame = on.closest("label, .search, .field, .choice");
    return {
      what: `${on.tagName.toLowerCase()} ${on.getAttribute("aria-label") ?? on.textContent?.trim().slice(0, 40) ?? ""}`,
      seen: seen(on) || (frame !== null && seen(frame)),
    };
  });

test("no piece has a barrier, whatever its state", {
  annotation: only("Every piece in each of its states, for a screen reader."),
}, async ({ page, small }) => {
  await isSound(page);
  const buttons = page.getByRole("region", { name: "Buttons" }).getByRole("button");
  const looks = ["main", "second", "ink", "quiet", "danger", "chip", "chosen"];
  for (const look of looks) {
    const button = buttons.and(page.getByRole("button", { name: look, exact: true }));
    if (small) await button.focus();
    else await button.hover();
    expect(await contrast(page, look), `the words on "${look}"`).toBeGreaterThanOrEqual(4.5);
  }
  await press(page, "Open the panel");
  await expect(page.getByRole("dialog")).toBeVisible();
  await isSound(page);
  await page.getByRole("dialog").getByRole("button", { name: "Keep it" }).click();
  for (const chart of await page.getByRole("button", { name: "Table", exact: true }).all())
    await chart.click();
  await isSound(page);
});

test("the keyboard reaches everything, and one sees where it is", {
  annotation: only("A keyboard sees where it is."),
}, async ({ page, small }) => {
  test.skip(small, "a phone has no Tab key");
  const steps: { what: string; seen: boolean }[] = [];
  for (let i = 0; i < 120; i++) {
    await page.keyboard.press("Tab");
    const on = await now(page);
    if (!on) break;
    steps.push(on);
  }
  expect(steps.length).toBeGreaterThan(50);
  expect(steps.filter((s) => !s.seen).map((s) => s.what)).toEqual([]);
});

test("what a keyboard can do with the fields", {
  annotation: only("The keys of each kind of field, and a panel that holds them."),
}, async ({ page, small }) => {
  test.skip(small, "a phone has no arrow keys");
  const [slider, more] = [
    page.getByRole("slider", { name: /^Price of a bag/ }),
    page.getByRole("button", { name: "One more" }),
  ];
  await slider.focus();
  await page.keyboard.press("ArrowRight");
  await expect(slider).toHaveAttribute("aria-valuetext", "$22.50");
  await more.focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await expect(more).toBeDisabled();
  const night = page.getByRole("switch", { name: "Look every night" });
  await night.focus();
  await page.keyboard.press("Space");
  await expect(night).toHaveAttribute("aria-checked", "false");
  await page.getByRole("radio", { name: /^I grind it myself/ }).focus();
  await page.keyboard.press("ArrowDown");
  await expect(page.getByRole("radio", { name: /^In a drip machine/ })).toBeChecked();

  const open = page.getByRole("button", { name: "Open the panel" });
  await open.focus();
  await page.keyboard.press("Enter");
  const panel = page.getByRole("dialog", { name: "Take this size away?" });
  await expect(panel).toBeVisible();
  // The page behind it cannot be reached while it is open.
  for (let i = 0; i < 5; i++) {
    await page.keyboard.press("Tab");
    expect(
      await page.evaluate(
        () => document.activeElement?.closest("dialog") !== null || document.activeElement === document.body,
      ),
    ).toBe(true);
  }
  await page.keyboard.press("Escape");
  await expect(panel).toBeHidden();
  await expect(open).toBeFocused();
});

/** The words of this button against what is behind them, as WCAG counts it. */
function contrast(page: Page, name: string): Promise<number> {
  return page
    .getByRole("region", { name: "Buttons" })
    .getByRole("button", { name, exact: true })
    .evaluate(async (button) => {
      // A button changes its color in a tenth of a second.
      await Promise.all(button.getAnimations().map((a) => a.finished.catch(() => undefined)));
      const canvas = new OffscreenCanvas(1, 1).getContext("2d", { willReadFrequently: true });
      const rgb = (css: readonly string[]) => {
        if (!canvas) throw new Error("no canvas");
        canvas.fillStyle = "#fff";
        canvas.fillRect(0, 0, 1, 1);
        for (const c of css) {
          canvas.fillStyle = c;
          canvas.fillRect(0, 0, 1, 1);
        }
        return [...canvas.getImageData(0, 0, 1, 1).data].slice(0, 3);
      };
      const light = (css: readonly string[]) => {
        const [r = 0, g = 0, b = 0] = rgb(css).map((v) => {
          const x = v / 255;
          return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
        });
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      };
      const behind: string[] = [];
      for (let e: Element | null = button; e; e = e.parentElement)
        behind.unshift(getComputedStyle(e).backgroundColor);
      const [a, b] = [light(behind), light([...behind, getComputedStyle(button).color])];
      return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    });
}

test("what a chart says about a mark stays on the smallest screen", {
  annotation: only("The tip of a chart is not cut off."),
}, async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 800 });
  const marks = await page.locator(".tips [data-t]").all();
  let seen = 0;
  for (const mark of marks) {
    await mark.scrollIntoViewIfNeeded();
    const at = await mark.boundingBox();
    if (!at || at.width < 2 || at.height < 2) continue;
    // The hint changes its side in the middle, so there it has the least room.
    const middle = Math.min(Math.max(158, at.x + 1), at.x + at.width - 1);
    await page.mouse.move(middle, at.y + at.height / 2);
    const hint = page.locator(".tip");
    // Another mark may lie on top of this one.
    if ((await hint.count()) === 0) continue;
    const box = await hint.boundingBox();
    if (!box) continue;
    seen += 1;
    expect(box.x, `${await mark.getAttribute("data-t")}`).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width, `${await mark.getAttribute("data-t")}`).toBeLessThanOrEqual(320);
  }
  expect(seen).toBeGreaterThan(5);
});
