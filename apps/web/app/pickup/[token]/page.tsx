import { ApiError, type FriendPickup, getFriendPickup } from "@eightblocks/contracts";
import { ButtonLink, P, Stack, ToolTitle } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import { SitePage } from "../../../src/frames/site";
import { FriendCounter } from "../../../src/orders/counter";
import { directionsTo } from "../../../src/orders/order-words";
import { ask } from "../../../src/server/api";

export const metadata: Metadata = { title: "Pick up a coffee", robots: { index: false } };

/** Whoever picks up a bag for a friend (App C.8). The link opens it, and no account is needed. */
export default async function Page({ params }: { readonly params: Promise<{ token: string }> }) {
  const { token } = await params;
  const found = await ask(getFriendPickup, { params: { token } }).catch((error): FriendPickup => {
    if (error instanceof ApiError && (error.code === "not_found" || error.code === "invalid_request"))
      return { state: "over", pickup: null };
    throw error;
  });
  const p = found.pickup;
  if (!p)
    return (
      <SitePage max={620}>
        <Stack gap={14}>
          <ToolTitle>{found.state === "picked_up" ? "It is picked up" : "This link has ended"}</ToolTitle>
          <P>
            {found.state === "picked_up"
              ? "Somebody has the coffee. Thank you for going there!"
              : "Your friend picks it up, or has sent the link to somebody else. There may be a newer one."}
          </P>
        </Stack>
      </SitePage>
    );
  const today = w.dayAt(p.here.now, p.shop.timeZone);
  if (found.state === "ready") return <FriendCounter token={token} pickup={p} today={today} />;
  // Its roast was stopped. What was wrong with it is for the friend to tell.
  if (found.state === "stays")
    return (
      <SitePage max={620}>
        <Stack gap={14}>
          <ToolTitle>Please do not go there today</ToolTitle>
          <P>
            {w.shortShop(p.shop.name)} keeps the coffee that {p.from} asked you to pick up. {p.from} knows
            more.
          </P>
        </Stack>
      </SitePage>
    );
  return (
    <SitePage max={620}>
      <Stack gap={20}>
        <Stack gap={14}>
          <ToolTitle>{p.from} asks you to pick up a coffee</ToolTitle>
          <P>
            {p.newTime ? `${w.shortShop(p.shop.name)} needs a little longer. ` : "It is not ready yet. "}
            {p.pickupFrom ? `We expect it ${w.dayAndTime(p.pickupFrom, p.shop.timeZone, today)}. ` : ""}
            This page says when it is there. Please look at it before you go.
          </P>
          <P>
            {p.shop.name}, {p.shop.address}
          </P>
        </Stack>
        <div>
          <ButtonLink look="second" outside to={directionsTo(p.shop)}>
            Directions
          </ButtonLink>
        </div>
      </Stack>
    </SitePage>
  );
}
