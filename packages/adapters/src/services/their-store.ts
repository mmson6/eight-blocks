import { lookup } from "node:dns";
import https from "node:https";
import { isIP, type LookupFunction } from "node:net";
import { HelperSilent, type ShopifyProduct, type TheirStore } from "@hereabouts/core";

// An owner types the address of a store, and our server opens it. So it must never open anything inside of our own
// network: only names on the public internet, only https, and the address behind the name is looked at before we connect.

const PER_PAGE = 250;
const MOST_PAGES = 8;
const LARGEST_LIST = 8 * 1024 * 1024;
const LARGEST_PICTURE = 15 * 1024 * 1024;
const PATIENCE_MS = 10_000;

/** 10.x, 127.x, 192.168.x, link-local, shared, documentation and the like: nobody's shop is there. */
export function isInside(address: string): boolean {
  if (isIP(address) === 6) {
    const a = address.toLowerCase();
    const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(a);
    if (mapped?.[1]) return isInside(mapped[1]);
    // Only 2000::/3 is out in the world. The tunnels in it can carry an inside address.
    return (
      !/^[23][0-9a-f]{3}:/.test(a) ||
      a.startsWith("2002:") ||
      /^2001:0{0,4}:/.test(a) ||
      a.startsWith("2001:db8")
    );
  }
  const [a = 0, b = 0, c = 0] = address.split(".").map(Number);
  return (
    a === 0 ||
    a === 10 ||
    a === 127 ||
    a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && b === 168) ||
    (a === 192 && b === 0 && (c === 0 || c === 2)) ||
    (a === 198 && (b === 18 || b === 19)) ||
    (a === 198 && b === 51 && c === 100) ||
    (a === 203 && b === 0 && c === 113)
  );
}

/** The connection goes to exactly the address that was looked at, so a name cannot change in between. */
const publicOnly: LookupFunction = (host, options, done) => {
  lookup(host, { ...options, all: true }, (error, found) => {
    if (error) return done(error, "", 4);
    const outside = found.filter((f) => !isInside(f.address));
    const [first] = outside;
    if (!first || outside.length !== found.length) {
      return done(Object.assign(new Error("Not on the public internet"), { code: "EINSIDE" }), "", 4);
    }
    if ("all" in options && options.all) {
      return (done as unknown as (e: null, all: typeof outside) => void)(null, outside);
    }
    done(null, first.address, first.family);
  });
};

interface Answer {
  readonly status: number;
  readonly location: string | null;
  readonly bytes: Uint8Array;
}

function open(url: URL, largest: number, accept: string): Promise<Answer> {
  return new Promise((resolve, reject) => {
    const request = https.get(
      url,
      {
        lookup: publicOnly,
        timeout: PATIENCE_MS,
        signal: AbortSignal.timeout(PATIENCE_MS * 2),
        headers: { accept, "user-agent": "Hereabouts (hereabouts.coffee; asked by the owner of this store)" },
      },
      (response) => {
        const parts: Buffer[] = [];
        let size = 0;
        response.on("data", (part: Buffer) => {
          size += part.length;
          if (size > largest) request.destroy(new Error("Too large"));
          else parts.push(part);
        });
        response.on("error", reject);
        response.on("end", () =>
          resolve({
            status: response.statusCode ?? 0,
            location: response.headers.location ?? null,
            bytes: Buffer.concat(parts),
          }),
        );
      },
    );
    request.on("timeout", () => request.destroy(new Error("Too slow")));
    request.on("error", reject);
  });
}

/** Follows at most three signs to another address. Each of them is looked at again. */
async function fetchPublic(address: string, largest: number, accept: string): Promise<Answer> {
  let url = new URL(address);
  for (let signs = 0; ; signs++) {
    if (url.protocol !== "https:" || isIP(url.hostname.replace(/^\[|\]$/g, "")) !== 0 || url.port !== "") {
      throw new Error("Only public https addresses");
    }
    const answer = await open(url, largest, accept);
    if (answer.status < 300 || answer.status >= 400 || !answer.location) return answer;
    if (signs >= 3) throw new Error("Too many redirects");
    url = new URL(answer.location, url);
  }
}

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
