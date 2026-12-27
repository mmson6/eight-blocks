import type { OwnPlace } from "@eightblocks/contracts";
import type { Metadata } from "next";
import { ShopPage } from "../../../../../../src/frames/shop";
import { SendNumbersFile } from "../../../../../../src/numbers/file-forms";
import { leads, only, workFor } from "../../../../../../src/server/work";

export const metadata: Metadata = { title: "Upload a file" };

/** Orders of their own store or register, or the list of a roasting program (Web 18.7, 16.9). */
export default async function Page({
  params,
  searchParams,
}: {
  readonly params: Promise<{ slug: string }>;
  readonly searchParams: Promise<{ place?: string; kind?: string }>;
}) {
  const { slug } = await params;
  const { place, kind } = await searchParams;
  const work = await workFor(slug, "review/files/new");
  only(leads(work));
  const isRoast = kind === "roast_log";
  const known = (["website", "counter", "wholesale"] as const).find((x) => x === place) ?? null;
  return (
    <ShopPage
      work={work}
      on={isRoast ? "Roast plan" : "Review"}
      back={isRoast ? "roasts/log" : "review/sources"}
      title={isRoast ? "Upload a roast file" : "Upload your orders"}
      sub={
        isRoast
          ? "The two weights of each batch, from the program at your roaster."
          : "Last week, or all of last year. We leave out what is here already."
      }
    >
      <SendNumbersFile shop={slug} kind={isRoast ? "roast_log" : "sales"} place={known as OwnPlace | null} />
    </ShopPage>
  );
}
