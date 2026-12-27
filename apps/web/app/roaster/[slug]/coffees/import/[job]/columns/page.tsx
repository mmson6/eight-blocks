import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ShopPage } from "../../../../../../../src/frames/shop";
import { paths } from "../../../../../../../src/paths";
import { type ImportParams, importFor } from "../../../../../../../src/server/import";
import { leads, only, workFor } from "../../../../../../../src/server/work";
import { Columns } from "../../../../../../../src/shelf/import-forms";

export const metadata: Metadata = { title: "Check the columns" };

/** What each column of their file means (Web 8.24). */
export default async function Page({ params }: ImportParams) {
  const { slug, job: id } = await params;
  const [work, job] = await Promise.all([workFor(slug, `coffees/import/${id}/columns`), importFor(slug, id)]);
  only(leads(work));
  if (!job.columns) redirect(paths.shop(slug, `coffees/import/${id}`));
  return (
    <ShopPage
      work={work}
      on="Coffees"
      back="coffees/import/file"
      title="Check the columns once"
      sub={`${job.from}, ${w.count(job.lines, "line")}, ${job.coffeeLines} of them coffee`}
    >
      <Columns shop={slug} job={job} />
    </ShopPage>
  );
}
