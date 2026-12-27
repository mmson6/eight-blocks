import { HelperSilent, type ShopifyProduct, type TheirStore } from "@eightblocks/core";
import { type Answer, fetchPublic } from "./public-web";

const PER_PAGE = 250;
const MOST_PAGES = 8;
const LARGEST_LIST = 8 * 1024 * 1024;
const LARGEST_PICTURE = 15 * 1024 * 1024;

/** The product list that every Shopify store shows to visitors (`/products.json`). */
export function makeTheirStore(): TheirStore {
  return {
    async products(host) {
      const all: ShopifyProduct[] = [];
      for (let page = 1; page <= MOST_PAGES; page++) {
        let answer: Answer;
        try {
          answer = await fetchPublic(
            `https://${host}/products.json?limit=${PER_PAGE}&page=${page}`,
            LARGEST_LIST,
            "application/json",
          );
        } catch (error) {
          // A name that nobody has is a typo, not a pause.
          if (["ENOTFOUND", "EINSIDE"].includes((error as NodeJS.ErrnoException).code ?? ""))
            return "no_store";
          throw new HelperSilent(host, { cause: error });
        }
        if (answer.status === 401 || answer.status === 403) return "closed";
        if (answer.status === 429 || answer.status >= 500) throw new HelperSilent(host);
        if (answer.status !== 200) return "no_store";
        let list: unknown;
        try {
          list = (JSON.parse(new TextDecoder().decode(answer.bytes)) as { products?: unknown }).products;
        } catch {
          // A closed store answers with its password page.
          return /password/i.test(new TextDecoder().decode(answer.bytes.slice(0, 20_000)))
            ? "closed"
            : "no_store";
        }
        if (!Array.isArray(list)) return "no_store";
        all.push(...(list as ShopifyProduct[]));
        if (list.length < PER_PAGE) break;
      }
      return all;
    },

    async picture(url) {
      try {
        const answer = await fetchPublic(url, LARGEST_PICTURE, "image/*");
        return answer.status === 200 ? answer.bytes : null;
      } catch {
        return null;
      }
    },
  };
}
