import { SITE } from "@eightblocks/phone/api/site";
import { inTheApp } from "./links";

export type FromOutside =
  /** A page of the app. */
  | { readonly open: string }
  /** A page that only the website has. */
  | { readonly web: string }
  /** A bank sent somebody back to the card sheet. */
  | { readonly stripe: string }
  /** The tool of whoever builds the app. */
  | { readonly tool: string }
  /** For another part of the app, like the way in of Google. No page changes. */
  | { readonly nothing: true };

/**
 * What a link means that comes from outside: an email, a message, a QR code, the browser. The phones give us addresses of the website
 * (app-links.json), and those of our own scheme.
 */
export function fromOutside(address: string, site: string = SITE): FromOutside {
  let url: URL;
  try {
    url = new URL(address, site || "https://app.invalid");
  } catch {
    return { open: "/" };
  }
  const isWeb = url.protocol === "https:" || url.protocol === "http:";
  if (!isWeb)
    return /^[a-z]+:\/\/stripe/.test(address)
      ? { stripe: address }
      : /^exp[+:]/.test(address)
        ? { tool: address }
        : { nothing: true };
  const path = `${url.pathname}${url.search}`;
  const page = inTheApp(path);
  return page === null ? { web: path } : { open: String(page) };
}
