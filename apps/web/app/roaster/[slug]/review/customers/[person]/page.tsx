import { getRegular } from "@eightblocks/contracts";
import { Muted, Note, Stack } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import { ShopPage } from "../../../../../../src/frames/shop";
import { WriteToRegular } from "../../../../../../src/numbers/write-regular";
import { paths } from "../../../../../../src/paths";
import { askForPage } from "../../../../../../src/server/api";
import { leads, only, workFor } from "../../../../../../src/server/work";

export const metadata: Metadata = { title: "Write to a regular" };

/** One line to somebody who used to come and does not anymore (Web 15.8). */
export default async function Page({
  params,
}: {
  readonly params: Promise<{ slug: string; person: string }>;
}) {
  const { slug, person } = await params;
  const page = `review/customers/${person}`;
  const work = await workFor(slug, page);
  only(leads(work));
  const r = await askForPage(getRegular, { params: { shop: slug, person } }, paths.shop(slug, page));
  const first = w.firstName(r.name);
  const often = r.everyWeeks === 1 ? "every week" : `every ${w.numberWord(r.everyWeeks)} weeks`;
  return (
    <ShopPage work={work} on="Review" back="review/customers" title={`Write to ${first}`}>
      <Stack gap={20}>
        <Muted as="p" size={16}>
          {first} bought {r.coffee ?? "coffee"} {often} until {w.monthDay(r.lastOn)}
          {r.mayWrite ? ", and allowed messages from you." : "."}
        </Muted>
        {r.mayWrite ? (
          <WriteToRegular shop={slug} r={r} today={work.today} />
        ) : (
          <Note title={`${first} did not allow messages`}>
            <span>So we do not send one. You can still say hello at the counter.</span>
          </Note>
        )}
      </Stack>
    </ShopPage>
  );
}
