import { getNumbersFile } from "@eightblocks/contracts";
import { ButtonLink, P, Row, Stack } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import { ShopPage } from "../../../../../../src/frames/shop";
import { LookAtFile } from "../../../../../../src/numbers/file-forms";
import { SOURCE } from "../../../../../../src/numbers/file-words";
import { paths } from "../../../../../../src/paths";
import { askForPage } from "../../../../../../src/server/api";
import { leads, only, workFor } from "../../../../../../src/server/work";

export const metadata: Metadata = { title: "What is in the file" };

/** What is in a file, before anything of it counts (Web 18.7). */
export default async function Page({ params }: { readonly params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  const here = `review/files/${id}`;
  const work = await workFor(slug, here);
  only(leads(work));
  const f = await askForPage(getNumbersFile, { params: { shop: slug, id } }, paths.shop(slug, here));
  const isRoast = f.kind === "roast_log";
  const back = isRoast ? "roasts/log" : "review/sources";
  const thing = (n: number) => (isRoast ? w.count(n, "batch", "batches") : w.count(n, "order"));
  if (!f.look) {
    return (
      <ShopPage work={work} on={isRoast ? "Roast plan" : "Review"} back={back} title="This file is in">
        <Stack gap={20}>
          <P>
            {thing(f.brought)} came in with {f.name} on {w.monthDay(f.on)}.
          </P>
          <Row>
            <ButtonLink to={paths.shop(slug, isRoast ? "roasts/log" : "review")}>
              {isRoast ? "Roast log" : "See the review"}
            </ButtonLink>
          </Row>
        </Stack>
      </ShopPage>
    );
  }
  const { look } = f;
  const time = look.from && look.until ? w.sentence(w.days(look.from, look.until)) : "";
  return (
    <ShopPage
      work={work}
      on={isRoast ? "Roast plan" : "Review"}
      back={back}
      title={
        f.connected && !f.connected.isFirst
          ? `${thing(look.found)} ${look.found === 1 ? "waits" : "wait"} for one word`
          : look.missing.length > 0
            ? "One more thing about your file"
            : `${thing(look.found)} found`
      }
      sub={[
        f.connected
          ? `From ${SOURCE[f.source]}, by themselves`
          : isRoast || f.source === "csv"
            ? f.name
            : `${f.name} from ${SOURCE[f.source]}`,
        time,
        isRoast || look.cents === 0 ? "" : w.usd(look.cents),
      ]
        .filter(Boolean)
        .join(", ")}
    >
      <LookAtFile
        shop={slug}
        id={f.id}
        kind={f.kind}
        look={look}
        known={!isRoast && f.source !== "csv"}
        connected={f.connected}
        back={paths.shop(slug, back)}
      />
    </ShopPage>
  );
}
