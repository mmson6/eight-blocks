import { type NextRequest, NextResponse } from "next/server";
import { CITY_HEADER } from "./src/place/cookie";
import { isPrivate } from "./src/private-paths";

const API = process.env.API_URL ?? "http://127.0.0.1:4000";
const FOR_THE_API = /^\/(v1|files|test)\//;

/**
 * The browser knows one address only: the website passes calls to the API on. So the cookies stay ours, and no page of
 * another site can call us in somebody's name. The key tells the API that it is the website, and the host has written
 * into `x-forwarded-for` whose call it is.
 *
 * A page that belongs to somebody tells search engines so in its header, and so does every page of a test site
 * (ARCHITECTURE.md, "Being found").
 */
export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  if (!FOR_THE_API.test(pathname)) {
    const inside = new Headers(request.headers);
    inside.set(CITY_HEADER, pathname.split("/")[1] ?? "");
    const answer = NextResponse.next({ request: { headers: inside } });
    if (process.env.PUBLIC_SITE !== "yes" || isPrivate(pathname)) {
      answer.headers.set("x-robots-tag", "noindex, nofollow");
    }
    return answer;
  }
  const headers = new Headers(request.headers);
  headers.delete("x-web-key");
  if (process.env.WEB_KEY) headers.set("x-web-key", process.env.WEB_KEY);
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
