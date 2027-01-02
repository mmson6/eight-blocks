import { only } from "../src/lists";
import { expect, type Page, test } from "../src/test";

type Browser = "Chrome" | "Safari";

/**
 * What a browser does that translates a page. Chrome puts every text into two elements of its own, Safari changes it for another text.
 * Both do it with what appears later, too.
 */
const translate = (page: Page, as: Browser) =>
  page.evaluate((browser) => {
    const theirs = new WeakSet<Node>();
    const wrap = (root: Node) => {
      const texts: Text[] = [];
      if (root.nodeType === Node.TEXT_NODE) texts.push(root as Text);
      else {
        const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
        while (walker.nextNode()) texts.push(walker.currentNode as Text);
      }
      for (const text of texts) {
        const parent = text.parentElement;
        if (!text.data.trim() || !parent || theirs.has(text)) continue;
        if (parent.closest("script, style, textarea, title, font")) continue;
        if (browser === "Safari") {
          const other = document.createTextNode(text.data);
          theirs.add(other);
          text.replaceWith(other);
          continue;
        }
        const outer = document.createElement("font");
        const inner = document.createElement("font");
        inner.textContent = text.data;
        outer.append(inner);
        text.replaceWith(outer);
      }
    };
    wrap(document.body);
    new MutationObserver((changes) => {
      for (const c of changes) for (const node of c.addedNodes) if (node.isConnected) wrap(node);
    }).observe(document.body, { childList: true, subtree: true });
  }, as);

/** The scripts of the page are at work. A browser translates after that. */
const ready = (page: Page) =>
  page.waitForFunction(() =>
    Object.keys(document.querySelector("main button") ?? {}).some((key) => key.startsWith("__reactProps")),
  );

for (const browser of ["Chrome", "Safari"] as const)
  test(`${browser} translates the page, and the prices on it are still right`, {
    annotation: only("A browser that changes the page under our feet breaks nothing."),
  }, async ({ page }) => {
    const broke = page.getByRole("heading", { name: "This did not load." });
    await page.goto("/chicago/coffee/blue-door/ethiopia-guji-hambela");
    await ready(page);
    await translate(page, browser);
    const size = page.getByRole("group", { name: "Size" });
    const add = page.getByRole("button", { name: /^Add to bag/ });
    await size.getByRole("button", { name: "2 lb" }).click();
    await expect(add).toHaveText(/\$52\.00/);
    await size.getByRole("button", { name: "12 oz" }).click();
    await page
      .getByRole("group", { name: /^How many/ })
      .first()
      .getByRole("button", { name: "One more" })
      .click();
    // The button says what they will pay, and not what stood there before.
    await expect(add).toHaveText(/\$44\.00/);
    await add.click();

    // The same page goes on, so the bag is translated as it appears.
    await expect(page.getByRole("heading", { name: "Your bag" })).toBeVisible();
    await expect(page.getByText("$41.00").first()).toBeVisible();
    await page.getByRole("button", { name: "One fewer" }).first().click();
    await expect(page.getByText("$19.00").first()).toBeVisible();
    await expect(page.getByText("$41.00")).toHaveCount(0);
    // Down to nothing: everything of the bag goes, and something else stands there.
    await page.getByRole("button", { name: "One fewer" }).first().click();
    await expect(page.getByRole("heading", { name: "Your bag is empty" })).toBeVisible();
    await expect(page.getByRole("button", { name: "One fewer" })).toHaveCount(0);
    await expect(broke).toHaveCount(0);
  });
