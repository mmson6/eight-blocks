import { listBusinessRegulars } from "@eightblocks/contracts";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { RegularForm } from "../../../../../src/business/regular-form";
import { BusinessPage } from "../../../../../src/frames/business";
import { paths } from "../../../../../src/paths";
import { askForPage } from "../../../../../src/server/api";
import { companyFor } from "../../../../../src/server/business";

export const metadata: Metadata = { title: "Change a regular order" };

export default async function Page({
  params,
}: {
  readonly params: Promise<{ company: string; id: string }>;
}) {
  const { company: slug, id } = await params;
  const company = await companyFor(slug, `regular/${id}`);
  const page = await askForPage(
    listBusinessRegulars,
    { params: { company: slug } },
    paths.business(slug, `regular/${id}`),
  );
  const regular = page.regular.find((r) => r.id === id);
  if (!regular) notFound();
  return (
    <BusinessPage
      company={company}
      on="Regular orders"
      back="regular"
      title="Change it"
      sub={regular.shop.name}
    >
      <RegularForm company={slug} roasters={page.roasters} regular={regular} today={page.today} />
    </BusinessPage>
  );
}
