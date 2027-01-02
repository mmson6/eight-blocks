import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import path from "node:path";
import vm from "node:vm";
import type { Locator } from "@playwright/test";
import { parseAllDocuments } from "yaml";
import { expect, type Phone } from "./app";

// Plays the flows for a simulator (apps/mobile/flows) in the browser version of our app, so their words stay true when a page changes.
// It knows only what they use. What belongs to a phone (its questions, the home screen) does nothing here.

export const FLOWS = path.resolve(import.meta.dirname, "../../mobile/flows");
export const ROASTER_FLOWS = path.resolve(import.meta.dirname, "../../roasters/flows");

type Step = string | Readonly<Record<string, unknown>>;
interface Wish {
  readonly visible?: string;
  readonly notVisible?: string;
  readonly platform?: string;
  readonly timeout?: number;
}
const ROLES = ["button", "link", "tab", "radio", "menuitem", "switch", "checkbox"] as const;

export class Maestro {
  private readonly output: Record<string, string> = {};
  private copied = "";
  constructor(private readonly phone: Phone<never> | Phone) {}

  async play(file: string): Promise<void> {
    const [, steps] = parseAllDocuments(readFileSync(file, "utf8")).map((d) => d.toJS() as unknown);
    for (const step of steps as readonly Step[]) await this.step(step, path.dirname(file));
  }

  /** `${output.code}`. As in Maestro, it goes up to the last "}" of the line. */
  private filled(text: string): string {
    return text.replace(/\$\{([^$]*)\}/g, (_, code: string) =>
      String(vm.runInNewContext(code, this.known())),
    );
  }
  private known() {
    return { output: this.output, maestro: { copiedText: this.copied } };
  }
  /** Maestro compares the whole text, and what stands between the quotes is a pattern. */
  private pattern(text: string): RegExp {
    return new RegExp(`^(?:${this.filled(text)})$`);
  }
  private found(text: string): Locator {
    const { page } = this.phone;
    const name = this.pattern(text);
    let any = page.getByText(name).or(page.getByLabel(name)).or(page.getByPlaceholder(name));
    for (const role of ROLES) any = any.or(page.getByRole(role, { name }));
    return any.filter({ visible: true });
  }
  private pressable(text: string): Locator {
    const { page } = this.phone;
    const name = this.pattern(text);
    // A tap on the name of a page does nothing but put the keyboard away.
    let any = page.getByRole("textbox", { name }).or(page.getByRole("heading", { name }));
    for (const role of ROLES) any = any.or(page.getByRole(role, { name }));
    return any.filter({ visible: true }).last();
  }

  /**
   * An Android phone puts a comma between the words of a button, and an iPhone may put only a space. "6:00 pm" holds together with a space of
   * its own. A pattern has to fit both, or the flow finds nothing on a phone.
   */
  private async fitsPhones(text: string, at: Locator): Promise<void> {
    const words = await at.evaluate((e) => {
      if (e.hasAttribute("aria-label") || e instanceof HTMLInputElement || e instanceof HTMLTextAreaElement)
        return null;
      const all: string[] = [];
      const walk = document.createTreeWalker(e, NodeFilter.SHOW_TEXT);
      while (walk.nextNode())
        if (walk.currentNode.textContent?.trim()) all.push(walk.currentNode.textContent);
      return all;
    });
    for (const between of words ? [", ", " "] : [])
      expect(words?.join(between), `what a phone says for "${text}"`).toMatch(this.pattern(text));
  }

  /**
   * A phone taps the first thing on the page that says so, whether it is a button or a line of text in a card. Then the wrong page opens, and the
   * flow looks for its next words in vain. So only one thing may say it. A tab has a name of its own for that (`id`).
   */
  private async isOnlyOne(text: string): Promise<void> {
    const all = await this.found(text).evaluateAll((some) =>
      [
        ...new Set(
          some
            // Nobody hears it, and a phone does not name it either: the name beside a field.
            .filter((e) => !e.closest("[aria-hidden=true]"))
            .map(
              (e) =>
                e.closest(
                  "a, button, input, textarea, [role=button], [role=link], [role=tab], [role=radio], [role=menuitem], [role=switch], [role=checkbox]",
                ) ?? e,
            ),
        ),
      ].map((e) => (e.getAttribute("aria-label") ?? e.textContent ?? "").slice(0, 80)),
    );
    expect(all.length, `"${text}" could be ${all.map((a) => `“${a}”`).join(" or ")}`).toBe(1);
  }

  private async step(step: Step, folder: string): Promise<void> {
    const [what, value] = typeof step === "string" ? [step, null] : (Object.entries(step)[0] ?? ["", null]);
    const { page } = this.phone;
    const wish = value as Wish;
    switch (what) {
      case "launchApp": {
        const { clearState, stopApp } = (value ?? {}) as { clearState?: boolean; stopApp?: boolean };
        if (clearState) {
          await page.goto("/index.html");
          await page.evaluate(() => localStorage.clear());
          await page.context().clearCookies();
        }
        if (stopApp !== false) await this.phone.open("/");
        return;
      }
      case "tapOn":
        // As a finger does: the app takes a second tap in the same moment for a slip.
        await page.waitForTimeout(120);
        if (typeof value === "object" && value && "id" in value)
          return page.getByTestId(String(value.id)).filter({ visible: true }).click();
        await this.pressable(String(value)).waitFor();
        await this.isOnlyOne(String(value));
        await this.fitsPhones(String(value), this.pressable(String(value)));
        return this.pressable(String(value)).click();
      case "inputText":
        await expect(page.locator("input:focus, textarea:focus")).toHaveCount(1);
        return page.keyboard.type(this.filled(String(value)));
      case "assertVisible":
        return expect(this.found(String(value)).first()).toBeVisible();
      case "assertNotVisible":
        return expect(this.found(String(value))).toHaveCount(0);
      case "extendedWaitUntil":
        if (wish.visible)
          await expect(this.found(wish.visible).first()).toBeVisible({ timeout: wish.timeout ?? 10_000 });
        return;
      case "scrollUntilVisible": {
        const { element } = value as { readonly element: string };
        return this.pressable(element).scrollIntoViewIfNeeded();
      }
      case "runFlow": {
        if (typeof value === "string") return this.play(path.join(folder, value));
        const { when, commands } = value as { readonly when: Wish; readonly commands: readonly Step[] };
        if (when.platform && when.platform !== this.phone.by("iOS", "Android")) return;
        const isThere = (words: string) =>
          this.found(words)
            .first()
            .waitFor({ timeout: 3000 })
            .then(() => true)
            .catch(() => false);
        if (when.visible && !(await isThere(when.visible))) return;
        if (when.notVisible && (await isThere(when.notVisible))) return;
        for (const s of commands) await this.step(s, folder);
        return;
      }
      case "runScript": {
        const { file, env } = value as { readonly file: string; readonly env: Record<string, string> };
        this.script(
          path.join(folder, file),
          Object.fromEntries(Object.entries(env).map(([k, v]) => [k, this.filled(v)])),
        );
        return this.phone.tellTime();
      }
      case "evalScript":
        vm.runInNewContext(String(value).replace(/^\$\{|\}$/g, ""), this.known());
        return;
      case "assertTrue":
        return expect(this.filled(String(value)), String(value)).toBe("true");
      case "copyTextFrom":
        this.copied = (await this.found(String(value)).first().textContent()) ?? "";
        return;
      case "setAirplaneMode":
        // A browser gets the code of each page over the line, and a phone has it. So only our server is gone.
        return this.phone.given.down(value === "enabled", "gone");
      // A browser has no home screen to go to, so there the app itself sends what waited.
      case "killApp":
      case "hideKeyboard":
      case "pressKey":
      case "takeScreenshot":
      case "waitForAnimationToEnd":
        return;
      default:
        throw new Error(`Nobody here knows the step "${what}"`);
    }
  }

  private script(file: string, env: Readonly<Record<string, string>>): void {
    // A script waits for each answer, so it cannot use our own `fetch`.
    const post = (address: string, { body }: { readonly body: string }) => {
      const said = execFileSync(
        "curl",
        ["-s", "-X", "POST", "-w", "\n%{http_code}", "--data-binary", body, address],
        {
          encoding: "utf8",
        },
      );
      const at = said.lastIndexOf("\n");
      const status = Number(said.slice(at + 1));
      return { ok: status < 400, status, body: said.slice(0, at) };
    };
    vm.runInNewContext(readFileSync(file, "utf8"), {
      ...env,
      SHOP: this.phone.url,
      http: { post },
      json: (text: string) => JSON.parse(text) as unknown,
      output: this.output,
    });
  }
}
