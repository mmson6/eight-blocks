import { suggestForEvent } from "@eightblocks/contracts";
import { ButtonLink, P, Stack } from "@eightblocks/ui";
import type { Metadata } from "next";
import { EventForm } from "../../../../src/business/event-form";
import { BusinessPage } from "../../../../src/frames/business";
import { paths } from "../../../../src/paths";
import { askForPage } from "../../../../src/server/api";
import { type CompanyParams, companyFor } from "../../../../src/server/business";

export const metadata: Metadata = { title: "Coffee for an event" };

/** Web 13.13 */
export default async function Page({ params }: CompanyParams) {
  const { company: slug } = await params;
  const company = await companyFor(slug, "event");
  const look = await askForPage(
    suggestForEvent,
    { params: { company: slug }, query: {} },
    paths.business(slug, "event"),
  );
  return (
    <BusinessPage
      company={company}
      on="Event order"
      title="Coffee for an event"
      sub="A lot of coffee for one day. You ask, the roaster says yes or no"
      blocked
    >
      {look.roasters.length === 0 ? (
        <Stack gap={16}>
          <P>No roaster near you takes orders for events yet.</P>
          <div>
            <ButtonLink look="second" to={paths.business(slug, "roasters")}>
              Look at the roasters
            </ButtonLink>
          </div>
        </Stack>
      ) : (
        <EventForm company={slug} first={look} open={company.unpaid === null} />
      )}
    </BusinessPage>
  );
}
