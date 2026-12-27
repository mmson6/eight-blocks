import { howItWorks } from "@eightblocks/contracts";
import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import { PolicyPage, PolicyParts } from "../../src/help/policy";
import { ask } from "../../src/server/api";
import { visitor } from "../../src/server/visitor";

export const metadata: Metadata = { title: "Shipping and pickup" };

/** Web 11.11 */
export default async function ShippingPage() {
  const { market } = await visitor();
  const { shipsTo } = await ask(howItWorks, { query: { market: market.slug } });
  return (
    <PolicyPage id="shipping-and-pickup">
      <PolicyParts parts={w.shippingAndPickup(market.promises, shipsTo)} />
    </PolicyPage>
  );
}
