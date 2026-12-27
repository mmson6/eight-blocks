import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import { ShopPage } from "../../../../../../src/frames/shop";
import { type ImportParams, importFor } from "../../../../../../src/server/import";
import { leads, only, workFor } from "../../../../../../src/server/work";
import { CheckImport } from "../../../../../../src/shelf/import-forms";

export const metadata: Metadata = { title: "Check what came in" };

/** What was found, before anything goes on sale (Web 8.5). */
export default async function Page({ params }: ImportParams) {
  const { slug, job: id } = await params;
  const [work, job] = await Promise.all([workFor(slug, `coffees/import/${id}`), importFor(slug, id)]);
  only(leads(work));
  const n = job.coffees.length;
  return (
    <ShopPage
      work={work}
      on="Coffees"
      back={job.columns ? `coffees/import/${id}/columns` : "coffees/import"}
      title={
        n === 0
          ? "No coffee found"
          : `${w.count(n, "coffee")} found${job.skipped.length > 0 ? `, ${w.count(job.skipped.length, "other item")} skipped` : ""}`
      }
      sub={`From ${job.from}, ${w.day(w.dayAt(job.at, work.timeZone), work.today)}`}
    >
      <CheckImport shop={slug} job={job} />
    </ShopPage>
  );
}
