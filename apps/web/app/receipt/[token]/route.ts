import { openReceipt, pathOf } from "@eightblocks/contracts";
import { type NextRequest, NextResponse } from "next/server";
import { paths } from "../../../src/paths";
import { API, forVisitor } from "../../../src/server/api";

/** "View my order" in a receipt: this browser may see that payment from now on, without an account. */
export async function GET(request: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const to = (path: string) => NextResponse.redirect(new URL(path, process.env.WEB_URL ?? request.url), 303);
  const answer = await fetch(`${API}${pathOf(openReceipt, { params: { token } })}`, {
    method: "POST",
    headers: {
      ...forVisitor(request.headers, request.headers.get("cookie") ?? ""),
      "content-type": "application/json",
    },
    body: "{}",
    cache: "no-store",
  }).catch(() => null);
  if (!answer?.ok) return to("/orders/find?old=1");
  const { checkoutId, numbers } = (await answer.json()) as { checkoutId: string; numbers: string[] };
  // An email can lead to one page of an order. Anything else in the address is not followed.
  const wanted = request.nextUrl.searchParams.get("to") ?? "";
  const only = numbers.length === 1 ? numbers[0] : undefined;
  const mine = /^\/orders\/(EB-\d+(?:-[A-Z])?)(?:\/[\w/-]*)?(?:\?[\w=&-]*)?$/.exec(wanted);
  const response = to(
    mine?.[1] && numbers.includes(mine[1]) ? wanted : only ? paths.order(only) : paths.paid(checkoutId),
  );
  for (const cookie of answer.headers.getSetCookie()) response.headers.append("set-cookie", cookie);
  return response;
}
