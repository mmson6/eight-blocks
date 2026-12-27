import { listSuppliers } from "@eightblocks/contracts";
import { Inline, Muted } from "@eightblocks/ui";
import type { Metadata } from "next";
import { SupplierTable } from "../../../../src/business/suppliers";
import { BusinessPage } from "../../../../src/frames/business";
import { paths } from "../../../../src/paths";
import { askForPage } from "../../../../src/server/api";
import { type CompanyParams, companyFor } from "../../../../src/server/business";

export const metadata: Metadata = { title: "Roasters who supply businesses" };

/** Web 13.10 */
export default async function Page({ params }: CompanyParams) {
  const { company: slug } = await params;
  const company = await companyFor(slug, "roasters");
  const { roasters } = await askForPage(
    listSuppliers,
    { params: { company: slug } },
    paths.business(slug, "roasters"),
  );
  return (
    <BusinessPage company={company} on="Roasters" title="Roasters who supply businesses">
      {roasters.length === 0 ? (
        <Muted as="p" size={16}>
          Nobody near you supplies businesses yet. If you know a roaster who would, send them this page:{" "}
          <Inline to={paths.forRoasteries}>For roasteries</Inline>.
        </Muted>
      ) : (
        <SupplierTable company={slug} roasters={roasters} today={company.today} />
      )}
    </BusinessPage>
  );
}
