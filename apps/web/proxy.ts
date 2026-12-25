import { type NextRequest, NextResponse } from "next/server";

const API = process.env.API_URL ?? "http://127.0.0.1:4000";

/**
 * The browser knows one address only: the website passes calls to the API on. So the cookies stay ours, and no page of
 * another site can call us in somebody's name. The key tells the API that it is the website, and the host has written
 * into `x-forwarded-for` whose call it is.
 */
export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const headers = new Headers(request.headers);
  headers.delete("x-web-key");
  if (process.env.WEB_KEY) headers.set("x-web-key", process.env.WEB_KEY);
  return NextResponse.rewrite(new URL(`${pathname}${search}`, API), { request: { headers } });
}

export const config = { matcher: ["/v1/:path*", "/files/:path*", "/test/:path*"] };
