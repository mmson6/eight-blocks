import { Grind, giftDays, lookAtBag, openCardFields, paymentSettings } from "@eightblocks/contracts";
import { Text } from "@eightblocks/ui";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { CheckoutFrame } from "../../../src/checkout/frame";
import { GiftCheckout } from "../../../src/gifts/gift-checkout";
import { giftBag } from "../../../src/gifts/typed";
import { paths } from "../../../src/paths";
import { ask, askForPage } from "../../../src/server/api";
import { type Words, word } from "../../../src/server/order";
import { visitor } from "../../../src/server/visitor";

export const metadata: Metadata = { title: "Check out", robots: { index: false } };

/** Paying a gift (Web 12.9). It is one coffee, and the bag stays as it is. */
export default async function GiftCheckoutPage({ searchParams }: { readonly searchParams: Words }) {
  const asked = {
    variant: (await word(searchParams, "variant")) ?? "",
    quantity: String(Math.min(20, Math.max(1, Number(await word(searchParams, "quantity")) || 1))),
    on: await word(searchParams, "on"),
    grind: await word(searchParams, "grind"),
  };
  const form = paths.gift({ variant: asked.variant, quantity: asked.quantity });
  const [{ me, market, closed }, days] = await Promise.all([
    visitor(),
    askForPage(giftDays, { query: { variantId: asked.variant, quantity: asked.quantity } }, form),
  ]);
  const only = giftBag({
    variantId: asked.variant,
    quantity: Number(asked.quantity),
    grind: Grind.catch("whole_bean").parse(asked.grind),
    shopId: days.shop.id,
    on: days.days.find((d) => d.on === asked.on)?.on ?? null,
  });
  if (days.days.length === 0) redirect(form);
  const [bag, payment, cards] = await Promise.all([
    ask(lookAtBag, { body: { lines: [...only.lines], shops: [...only.shops] } }),
    ask(paymentSettings, {}),
    me ? ask(openCardFields, { query: {} }) : { browserSecret: null },
  ]);
  if (bag.lines.some((l) => l.problem !== null)) redirect(form);
  return (
    <CheckoutFrame
      title={closed ? "Closed for a moment" : "Check out"}
      back={{ label: "Back to the gift", to: form }}
      market={market}
    >
      {closed ? (
        <Text>We take no new orders for a moment. Please try again soon.</Text>
      ) : (
        <GiftCheckout
          first={{ raw: only.raw, bag }}
          me={me && { name: me.name, email: me.email }}
          payment={payment}
          keptCards={cards.browserSecret}
          form={form}
        />
      )}
    </CheckoutFrame>
  );
}
