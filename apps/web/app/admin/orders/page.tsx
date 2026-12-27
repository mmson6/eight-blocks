import { listPayments, PaymentState } from "@eightblocks/contracts";
import type { Metadata } from "next";
import { OursPage } from "../../../src/frames/ours";
import { PaymentList } from "../../../src/ours/payments";
import { paths } from "../../../src/paths";
import { type Words, word } from "../../../src/server/order";
import { askOurs } from "../../../src/server/ours";

export const metadata: Metadata = { title: "Orders" };

/** Web 10.2 */
export default async function Page({ searchParams }: { readonly searchParams: Words }) {
  const [q, shop, wish] = await Promise.all([
    word(searchParams, "q"),
    word(searchParams, "shop"),
    word(searchParams, "state"),
  ]);
  const words = q?.trim().slice(0, 80) || undefined;
  const state = PaymentState.safeParse(wish).data;
  const first = await askOurs(
    listPayments,
    { query: { ...(words ? { q: words } : {}), ...(shop ? { shop } : {}), ...(state ? { state } : {}) } },
    paths.admin("orders", { q: words, shop, state }),
  );
  return (
    <OursPage on="Orders" title="Orders">
      <PaymentList filter={{ q: words, shop, state }} first={first} />
    </OursPage>
  );
}
