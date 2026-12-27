import { getCheckout } from "@eightblocks/contracts";
import type { Metadata } from "next";
import { CheckingPayment } from "../../../../src/checkout/checking";
import { Paid } from "../../../../src/checkout/paid";
import { BarePage, SitePage } from "../../../../src/frames/site";
import { paths } from "../../../../src/paths";
import { askForPage } from "../../../../src/server/api";

export const metadata: Metadata = { title: "Your order", robots: { index: false } };

/** What became of a payment: thank you (Web 2.7), or we are still asking (2.12). */
export default async function DonePage({ params }: { readonly params: Promise<{ id: string }> }) {
  const { id } = await params;
  const checkout = await askForPage(getCheckout, { params: { id } }, paths.paid(id));
  if (checkout.status === "paid") {
    return (
      <SitePage>
        <Paid checkout={checkout} />
      </SitePage>
    );
  }
  return (
    <BarePage>
      <CheckingPayment
        id={id}
        stands={checkout.status === "open" && checkout.paying ? "nobody_knows" : "not_paid"}
        totalCents={checkout.totalCents}
      />
    </BarePage>
  );
}
