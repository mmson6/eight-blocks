import { listCompanies } from "@eightblocks/contracts";
import { Line, Lines, Muted, Stack } from "@eightblocks/ui";
import type { Metadata } from "next";
import { SignOut } from "../../../../src/account/sign-out";
import { BUSINESS_MENU, BusinessPage } from "../../../../src/frames/business";
import { paths } from "../../../../src/paths";
import { askForPage } from "../../../../src/server/api";
import { type CompanyParams, companyFor } from "../../../../src/server/business";

export const metadata: Metadata = { title: "Menu" };

/** The menu of a business on a phone (Web 13.8). A computer shows it beside every page. */
export default async function Page({ params }: CompanyParams) {
  const { company: slug } = await params;
  const company = await companyFor(slug, "menu");
  const { companies } = await askForPage(listCompanies, {}, paths.business(slug, "menu"));
  return (
    <BusinessPage company={company} title="Menu">
      <Stack gap={28}>
        <Lines label="Menu" className="rows--menu">
          {BUSINESS_MENU.map(([name, to, says]) => (
            <Line key={name} title={name} sub={says} to={paths.business(slug, to)} />
          ))}
        </Lines>
        <Stack gap={4} as="section">
          <Muted size={14}>You</Muted>
          <Lines label="You" className="rows--menu">
            {companies.length > 1 ? (
              <Line
                title="Another business"
                sub="You order for more than one"
                to={paths.business("", "", { all: "1" })}
              />
            ) : null}
            <Line title="Coffee for yourself" sub="Bags for your own kitchen" to={paths.home} />
            <Line title="Your account" sub="Name, email, and notices" to={paths.account} />
            <Line title="Help" sub="Write to us, or call" to={paths.help} />
          </Lines>
        </Stack>
        <SignOut />
      </Stack>
    </BusinessPage>
  );
}
