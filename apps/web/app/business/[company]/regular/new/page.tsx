import { listBusinessRegulars } from "@eightblocks/contracts";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { RegularForm } from "../../../../../src/business/regular-form";
import { BusinessPage } from "../../../../../src/frames/business";
import { paths } from "../../../../../src/paths";
import { askForPage } from "../../../../../src/server/api";
import { type CompanyParams, companyFor } from "../../../../../src/server/business";

export const metadata: Metadata = { title: "New regular order" };

export default async function Page({ params }: CompanyParams) {
  const { company: slug } = await params;
  const company = await companyFor(slug, "regular/new");
  const page = await askForPage(
    listBusinessRegulars,
    { params: { company: slug } },
    paths.business(slug, "regular/new"),
  );
  if (page.roasters.length === 0) redirect(paths.business(slug, "regular"));
  return (
    <BusinessPage company={company} on="Regular orders" back="regular" title="New regular order">
      <RegularForm company={slug} roasters={page.roasters} regular={null} today={page.today} />
    </BusinessPage>
  );
}
