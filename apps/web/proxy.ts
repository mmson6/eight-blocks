import { type NextRequest, NextResponse } from "next/server";
import { contentPolicy, NONCE_HEADER } from "./src/content-policy";
import { CITY_HEADER } from "./src/place/cookie";
import { isPrivate } from "./src/private-paths";
import { VISITOR, visitorAddress } from "./src/visitor-address";

const API = process.env.API_URL ?? "http://127.0.0.1:4000";
/** The last two are for the monitor outside: they say whether the database and the worker are well (docs/DEPLOY.md). */
const FOR_THE_API = /^\/((v1|files|test)\/|(readyz|workerz)$)/;
/**
 * "Unsubscribe" in a mail program. It sends a POST to this address by itself. A program that opens it as a page instead finds the
 * page (RFC 8058).
 */
const STOP = /^\/v1\/shop\/stop\/([^/]+)$/;
/** Our one address. The host asks for `/robots.txt` under another name, to see whether we are well (fly.web.toml). */
const OURS = process.env.WEB_URL ? new URL(process.env.WEB_URL) : null;
const ASKED_BY_THE_HOST = "/robots.txt";

/**
 * The browser knows one address only: the website passes calls to the API on. So the cookies stay ours, and no page of
 * another site can call us in somebody's name. The key tells the API that it is the website, so it believes whose call this is.
 *
 * A page that belongs to somebody tells search engines so in its header, and so does every page of a test site
 * (ARCHITECTURE.md, "Being found").
 */
export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  // One word for everything that comes of this request, down to the email (packages/adapters/src/trace.ts).
  const word = crypto.randomUUID();
  // `www.` and the address that our host gave us lead to the real one: nobody signs in twice, and a search engine knows one page.
  const isElsewhere = OURS !== null && request.headers.get("host") !== OURS.host;
  if (
    isElsewhere &&
    request.method === "GET" &&
    pathname !== ASKED_BY_THE_HOST &&
    !FOR_THE_API.test(pathname)
  )
    return NextResponse.redirect(new URL(`${pathname}${search}`, OURS), 308);
  const stop = request.method === "GET" ? STOP.exec(pathname) : null;
  if (stop) {
    const page = request.nextUrl.clone();
    page.pathname = `/stop/${stop[1]}`;
    return NextResponse.redirect(page);
  }
  if (!FOR_THE_API.test(pathname)) {
    const inside = new Headers(request.headers);
    inside.set(CITY_HEADER, pathname.split("/")[1] ?? "");
    // Next reads the word in the request and writes it on every script of the page.
    const nonce = btoa(crypto.randomUUID());
    const policy = contentPolicy(nonce, process.env.NODE_ENV === "development");
    inside.set(NONCE_HEADER, nonce);
    inside.set("content-security-policy", policy);
    inside.set("x-request-id", word);
    const answer = NextResponse.next({ request: { headers: inside } });
    answer.headers.set("content-security-policy", policy);
    if (process.env.PUBLIC_SITE !== "yes" || isPrivate(pathname)) {
      answer.headers.set("x-robots-tag", "noindex, nofollow");
    }
    return answer;
  }
  const headers = new Headers(request.headers);
  headers.delete("x-web-key");
  headers.set(VISITOR, visitorAddress(request.headers));
  headers.set("x-request-id", word);
  if (process.env.WEB_KEY) headers.set("x-web-key", process.env.WEB_KEY);
  // A line of its own for each call. Next keeps quiet lines open and does not know when the other side closes them. Whoever pressed in
  // that very moment read that we cannot be reached. A new line inside our network takes less than a thousandth of a second.
  headers.set("connection", "close");
  return NextResponse.rewrite(new URL(`${pathname}${search}`, API), { request: { headers } });
}

export const config = {
  matcher: [
    "/v1/:path*",
    "/files/:path*",
    "/test/:path*",
    "/((?!_next/|pictures/|files-to-fill/|v1/|files/|test/).*)",
  ],
};
