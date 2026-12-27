import { readdirSync } from "node:fs";
import path from "node:path";

const APP = path.resolve(import.meta.dirname, "../../../apps/web/app");

/** Every page of the website, out of its folders: `/orders/[number]` is any one word behind `/orders/`. */
export const PAGES: readonly RegExp[] = readdirSync(APP, { recursive: true, withFileTypes: true })
  .filter((f) => f.isFile() && /^(page|route)\.tsx?$/.test(f.name))
  .map((f) => {
    const words = path.relative(APP, f.parentPath).split(path.sep).filter(Boolean);
    const one = (word: string): string =>
      word.startsWith("[...")
        ? ".+"
        : word.startsWith("[")
          ? "[^/]+"
          : word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    return new RegExp(`^/${words.map(one).join("/")}$`);
  });

/** Whether an address like "/orders/HB-1042?cancel=1" leads to a page. What the page then says is another question. */
export function isPage(address: string): boolean {
  const plain = (address.split(/[?#]/)[0] ?? "").replace(/\/$/, "") || "/";
  return PAGES.some((page) => page.test(plain));
}
