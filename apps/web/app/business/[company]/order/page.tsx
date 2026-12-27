import { getOrderSheet } from "@eightblocks/contracts";
import { ButtonLink, Note, Stack } from "@eightblocks/ui";
import type { Metadata } from "next";
import { Sheet } from "../../../../src/business/order-sheet";
import { Running } from "../../../../src/business/running";
import { BusinessPage } from "../../../../src/frames/business";
import { paths } from "../../../../src/paths";
import { askForPage } from "../../../../src/server/api";
import { type CompanyParams, companyFor } from "../../../../src/server/business";
import { type Words, word } from "../../../../src/server/order";

export const metadata: Metadata = { title: "Order" };

/** Web 13.11 */
export default async function Page({
  params,
  searchParams,
}: CompanyParams & { readonly searchParams: Words }) {
  const { company: slug } = await params;
  const [company, roaster, fresh] = await Promise.all([
    companyFor(slug, "order"),
    word(searchParams, "roaster"),
    word(searchParams, "new"),
  ]);
  const sheet = await askForPage(getOrderSheet, { params: { company: slug } }, paths.business(slug, "order"));
  return (
    <BusinessPage
      company={company}
      on="Order"
      title="Order"
      sub="One order, one invoice, any number of roasters"
      blocked
    >
      <Stack gap={[32, 48]}>
        {fresh && sheet.running.length === 0 ? (
          <Note kind="calm" title="Your account is open">
            <span>
              Pick a few bags, or ask for a free sample first. You pay once a month, after the coffee is
              there.
            </span>
            <div style={{ paddingTop: 8 }}>
              <ButtonLink look="second" small to={paths.business(slug, "roasters")}>
                Free samples
              </ButtonLink>
            </div>
          </Note>
        ) : null}
        <Sheet
          company={slug}
          sheet={sheet}
          roaster={sheet.coffees.some((c) => c.shop.slug === roaster) ? (roaster ?? null) : null}
          open={sheet.unpaid === null}
        />
        <Running company={slug} orders={sheet.running} today={sheet.today} />
      </Stack>
    </BusinessPage>
  );
}
