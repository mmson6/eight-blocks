import { giftDays, lookAtBag } from "@eightblocks/contracts";
import { ButtonLink, P, Stack, ToolTitle } from "@eightblocks/ui";
import type { Metadata } from "next";
import { SitePage } from "../../src/frames/site";
import { GiveForm } from "../../src/gifts/give-form";
import { giftBag } from "../../src/gifts/typed";
import { paths } from "../../src/paths";
import { ask, askForPage } from "../../src/server/api";
import { type Words, word } from "../../src/server/order";
import { visitor } from "../../src/server/visitor";

export const metadata: Metadata = { title: "Send it as a gift", robots: { index: false } };

/** Coffee for somebody else (Web 12.9). The address says which coffee, and nothing about the friend. */
export default async function Page({ searchParams }: { readonly searchParams: Words }) {
  const asked = {
    variant: (await word(searchParams, "variant")) ?? "",
    quantity: String(Math.min(20, Math.max(1, Number(await word(searchParams, "quantity")) || 1))),
  };
  const wish = { variantId: asked.variant, quantity: Number(asked.quantity) };
  const [{ market, closed }, days] = await Promise.all([
    visitor(),
    askForPage(
      giftDays,
      { query: { variantId: wish.variantId, quantity: asked.quantity } },
      paths.gift(asked),
    ),
  ]);
  const only = giftBag({ ...wish, grind: "whole_bean", shopId: days.shop.id, on: null });
  const bag =
    closed || days.days.length === 0
      ? null
      : await ask(lookAtBag, { body: { lines: [...only.lines], shops: [...only.shops] } });
  const line = bag?.lines[0];
  return (
    <SitePage max={620}>
      {bag && line && line.problem === null ? (
        <GiveForm line={line} days={days} perOrderCents={bag.beforeTaxCents} />
      ) : (
        <Stack gap={18}>
          <ToolTitle>{closed ? "Closed for a moment" : "Not as a gift right now"}</ToolTitle>
          <P>
            {closed
              ? "We take no new orders for a moment. Please try again soon."
              : `${days.shop.name} has no roast of this coffee that we could ship. Nothing has been charged.`}
          </P>
          <div>
            <ButtonLink to={paths.coffees(market.slug)} look="second">
              See all coffee
            </ButtonLink>
          </div>
        </Stack>
      )}
    </SitePage>
  );
}
