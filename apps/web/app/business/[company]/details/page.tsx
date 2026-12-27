import { Note, Stack } from "@eightblocks/ui";
import type { Metadata } from "next";
import { CompanyDetails } from "../../../../src/business/details";
import { BusinessPage } from "../../../../src/frames/business";
import { type CompanyParams, companyFor } from "../../../../src/server/business";
import { type Words, word } from "../../../../src/server/order";

export const metadata: Metadata = { title: "Business details" };

/** Address, sales tax, who may order, and the roasters of a business (Web 13.8, last line). */
export default async function Page({
  params,
  searchParams,
}: CompanyParams & { readonly searchParams: Words }) {
  const { company: slug } = await params;
  const company = await companyFor(slug, "details");
  const fresh = await word(searchParams, "new");
  return (
    <BusinessPage company={company} on="Business details" title="Business details">
      <Stack gap={[24, 32]}>
        {fresh && company.certificate === null && company.details.sellsItOn ? (
          <Note kind="calm" title="Your account is open">
            <span>One thing is left: your resale certificate, so that no sales tax is added.</span>
          </Note>
        ) : null}
        <CompanyDetails company={company} />
      </Stack>
    </BusinessPage>
  );
}
