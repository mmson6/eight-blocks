import { listBusinessRegulars } from "@eightblocks/contracts";
import { ButtonLink, Icon, Muted, Stack } from "@eightblocks/ui";
import type { Metadata } from "next";
import { RegularOfBusiness } from "../../../../src/business/regular-list";
import { BusinessPage } from "../../../../src/frames/business";
import { paths } from "../../../../src/paths";
import { askForPage } from "../../../../src/server/api";
import { type CompanyParams, companyFor } from "../../../../src/server/business";

export const metadata: Metadata = { title: "Regular orders" };

/** Web 13.12 */
export default async function Page({ params }: CompanyParams) {
  const { company: slug } = await params;
  const company = await companyFor(slug, "regular");
  const page = await askForPage(
    listBusinessRegulars,
    { params: { company: slug } },
    paths.business(slug, "regular"),
  );
  const mayBegin = page.roasters.length > 0;
  return (
    <BusinessPage company={company} on="Regular orders" title="Regular orders" blocked>
      <Stack gap={20}>
        {page.regular.map((r) => (
          <RegularOfBusiness key={r.id} company={slug} regular={r} today={page.today} />
        ))}
        {page.regular.length === 0 ? (
          <Muted as="p" size={16}>
            {mayBegin
              ? "None yet. The same bags come every week, every other week, or every four weeks, and you change them whenever you like."
              : "A regular order begins at a roaster that knows you. Order once, and when it has said yes, the order can repeat."}
          </Muted>
        ) : null}
        <div>
          {mayBegin ? (
            <ButtonLink look="second" to={paths.business(slug, "regular/new")}>
              <Icon name="plus" size={18} />
              New regular order
            </ButtonLink>
          ) : (
            <ButtonLink look="second" to={paths.business(slug, "order")}>
              Order once
            </ButtonLink>
          )}
        </div>
        <Muted size={14}>We email you the day before each cutoff.</Muted>
      </Stack>
    </BusinessPage>
  );
}
