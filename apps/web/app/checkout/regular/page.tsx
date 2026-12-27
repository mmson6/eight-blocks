import {
  ApiError,
  EveryWeeks,
  Grind,
  listAddresses,
  lookAtBag,
  lookAtRegular,
  openCardFields,
  paymentSettings,
} from "@eightblocks/contracts";
import { ButtonLink, Stack, Text } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { type BagInBrowser, writeBag } from "../../../src/bag/cookie";
import { Checkout } from "../../../src/checkout/checkout";
import { CheckoutFrame } from "../../../src/checkout/frame";
import { paths } from "../../../src/paths";
import { ask, askForPage } from "../../../src/server/api";
import { type Words, word } from "../../../src/server/order";
import { visitor } from "../../../src/server/visitor";

export const metadata: Metadata = { title: "Check out", robots: { index: false } };

/** Paying the first one begins a regular order (Web 12.6). It is one coffee, and the bag stays as it is. */
export default async function RegularCheckoutPage({ searchParams }: { readonly searchParams: Words }) {
  const { me, market, closed } = await visitor();
  const asked = {
    variant: (await word(searchParams, "variant")) ?? "",
    grind: Grind.catch("whole_bean").parse(await word(searchParams, "grind")),
    quantity: String(Math.min(20, Math.max(1, Number(await word(searchParams, "quantity")) || 1))),
    every: String(EveryWeeks.catch(2).parse(Number(await word(searchParams, "every")))),
    get: (await word(searchParams, "get")) === "pickup" ? ("pickup" as const) : ("shipping" as const),
  };
  const here = paths.checkoutRegular(asked);
  if (!me) redirect(paths.signIn(here));
  const quantity = Number(asked.quantity);

  let look: Awaited<ReturnType<typeof lookNow>>;
  const lookNow = () =>
    askForPage(
      lookAtRegular,
      { query: { variantId: asked.variant, quantity, everyWeeks: asked.every, get: asked.get } },
      here,
    );
  try {
    look = await lookNow();
  } catch (error) {
    if (!(error instanceof ApiError) || error.code !== "sold_out") throw error;
    return (
      <CheckoutFrame
        title="Not regularly right now"
        back={{ label: "See all coffee", to: paths.coffees(market.slug) }}
        market={market}
      >
        <Stack gap={18}>
          <Text>
            No roast of this coffee takes orders often enough at the moment. Nothing has been charged.
          </Text>
          <div>
            <ButtonLink look="second" to={paths.coffees(market.slug)}>
              See all coffee
            </ButtonLink>
          </div>
        </Stack>
      </CheckoutFrame>
    );
  }
  const { coffee } = look;
  const toCoffee = paths.coffee(coffee.market, coffee.shop.slug, coffee.slug);
  const only: BagInBrowser = {
    lines: [{ variantId: asked.variant, grind: asked.grind, quantity, from: "roast", saw: null }],
    shops: [{ roasteryId: coffee.shop.id, get: look.get, trips: "one" }],
  };
  const [bag, payment, saved, cards] = await Promise.all([
    ask(lookAtBag, { body: { lines: [...only.lines], shops: [...only.shops] } }),
    ask(paymentSettings, {}),
    ask(listAddresses, {}),
    ask(openCardFields, { query: { kept: "1" } }),
  ]);
  if (bag.lines.some((l) => l.problem !== null)) redirect(toCoffee);
  return (
    <CheckoutFrame
      title={closed ? "Closed for a moment" : w.sentence(w.everyWeeks(look.everyWeeks))}
      back={{ label: "Back to the coffee", to: toCoffee }}
      market={market}
    >
      {closed ? (
        <Text>We take no new orders for a moment. Please try again soon.</Text>
      ) : (
        <Checkout
          first={{ raw: writeBag(only), bag }}
          me={{ name: me.name, email: me.email }}
          payment={payment}
          saved={saved.addresses}
          keptCards={cards.browserSecret}
          regular={{ everyWeeks: look.everyWeeks, after: look.after, coffee: toCoffee }}
        />
      )}
    </CheckoutFrame>
  );
}
