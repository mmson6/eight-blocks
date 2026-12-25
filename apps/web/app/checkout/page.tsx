import { listAddresses, lookAtBag, openCardFields, paymentSettings } from "@hereabouts/contracts";
import { ButtonLink, Stack, Text, ToolTitle, Wrap } from "@hereabouts/ui";
import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { BAG_COOKIE, readBag } from "../../src/bag/cookie";
import { Checkout } from "../../src/checkout/checkout";
import { Footer, Logo } from "../../src/frames/site";
import { paths } from "../../src/paths";
import { ask } from "../../src/server/api";
import { visitor } from "../../src/server/visitor";

export const metadata: Metadata = { title: "Check out", robots: { index: false } };

/** The checkout (Web 2.3 to 2.6, 2.10, 2.11). Nothing on it leads away from paying. */
export default async function CheckoutPage() {
  const raw = (await cookies()).get(BAG_COOKIE)?.value ?? "";
  const wish = readBag(raw);
  if (wish.lines.length === 0) redirect(paths.bag);
  const [{ me, market, closed }, bag, payment] = await Promise.all([
    visitor(),
    ask(lookAtBag, { body: { lines: [...wish.lines], shops: [...wish.shops] } }),
    ask(paymentSettings, {}),
  ]);
  const [saved, cards] = me
    ? await Promise.all([ask(listAddresses, {}), ask(openCardFields, {})])
    : [{ addresses: [] }, { browserSecret: null }];
  // What changed while it waited is said in the bag, before anybody types an address.
  if (bag.lines.some((l) => l.problem !== null || l.changed.length > 0)) redirect(paths.bag);
  return (
    <>
      <header className="checkout-head">
        <Wrap max={1080}>
          <div className="row row--between" style={{ minHeight: 64 }}>
            <Logo />
            <a className="link" href={paths.bag}>
              Back to bag
            </a>
          </div>
        </Wrap>
      </header>
      <main id="main" className="checkout-main">
        <Wrap max={1080}>
          <ToolTitle>{closed ? "Closed for a moment" : "Check out"}</ToolTitle>
          {closed ? (
            <Stack gap={18}>
              <Text>We take no new orders for a moment. Your bag stays as it is. Please try again soon.</Text>
              <div>
                <ButtonLink look="second" to={paths.bag}>
                  Back to bag
                </ButtonLink>
              </div>
            </Stack>
          ) : (
            <Checkout
              first={{ raw, bag }}
              me={me && { name: me.name, email: me.email }}
              payment={payment}
              saved={saved.addresses}
              keptCards={cards.browserSecret}
            />
          )}
        </Wrap>
      </main>
      <Footer market={market} />
    </>
  );
}
