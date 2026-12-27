import { ApiError, openCopy } from "@eightblocks/contracts";
import { NextResponse } from "next/server";
import { folderFile } from "../../../../src/numbers/folder";
import { ask } from "../../../../src/server/api";
import { fileFor } from "../../../../src/server/csv";

/** The copy of somebody's data, made while they wait and only for them (Web 4.3). */
export async function GET(request: Request, { params }: { readonly params: Promise<{ token: string }> }) {
  const { token } = await params;
  const copyOf = () => ask(openCopy, { params: { token: decodeURIComponent(token) } });
  return fileFor(request, async () => {
    const copy = await copyOf().catch((error: unknown) => {
      if (error instanceof ApiError && (error.code === "code_ended" || error.code === "not_found"))
        return null;
      throw error;
    });
    // An old link, or one that belongs to somebody else: the account has a button for a new one.
    if (!copy) return new NextResponse(null, { status: 303, headers: { location: "/account" } });
    const { on, tables } = copy;
    return folderFile({
      name: "your-eightblocks-data",
      on,
      tables,
      about: [
        `Everything Eight Blocks knows about you, on ${on}.`,
        "",
        "account.csv                      Name, email, which emails you want, and where you are signed in.",
        "orders.csv                       What you bought, with the name, the address and the last four numbers of the card.",
        "addresses.csv                    The addresses you keep. Your cards are kept by Stripe.",
        "roasters-you-follow.csv",
        "businesses-you-order-for.csv  Coffee for an office or a cafe.",
        "what-you-said-about-coffees.csv  “Would you buy it again?”, and your notes.",
        "problems-you-reported.csv",
        "messages.csv                     What you wrote to us or a roaster about an order, and the answers.",
        "",
        "Something is wrong or missing? Write to help@eightblocks.market.",
      ],
    });
  });
}
