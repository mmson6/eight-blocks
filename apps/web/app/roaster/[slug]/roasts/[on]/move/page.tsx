import { lookAtMove } from "@eightblocks/contracts";
import { ButtonLink, P, Stack } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import { ShopPage } from "../../../../../../src/frames/shop";
import { paths } from "../../../../../../src/paths";
import { askForPage } from "../../../../../../src/server/api";
import { type Words, word } from "../../../../../../src/server/order";
import { type RoastParams, roastFor } from "../../../../../../src/server/roast";
import { leads, only, workFor } from "../../../../../../src/server/work";
import { MoveForm } from "../../../../../../src/setup/move-form";

export const metadata: Metadata = { title: "Move a whole roast" };

/** What happens if this roast moves, and the button for it (Web 8.19). */
export default async function Page({ params, searchParams }: RoastParams & { readonly searchParams: Words }) {
  const { slug, on } = await params;
  const wish = await word(searchParams, "to");
  const [work, roast] = await Promise.all([workFor(slug, `roasts/${on}/move`), roastFor(slug, on, "move")]);
  only(leads(work));
  const day = w.weekdayName(on);
  if (roast.status === "roasted" || roast.status === "cancelled") {
    return (
      <ShopPage work={work} on="Roast plan" back={`roasts/${on}`} title={`${day} is done`}>
        <Stack gap={18} className="narrow-tool">
          <P size={17}>
            {roast.status === "roasted" ? "This roast is roasted already." : "This roast was called off."}{" "}
            There is nothing left to move.
          </P>
          <div>
            <ButtonLink look="second" to={paths.shop(slug, "roasts")}>
              To the roast plan
            </ButtonLink>
          </div>
        </Stack>
      </ShopPage>
    );
  }
  const look = await askForPage(
    lookAtMove,
    { params: { shop: slug, id: roast.id }, query: /^\d{4}-\d\d-\d\d$/.test(wish ?? "") ? { on: wish } : {} },
    paths.shop(slug, `roasts/${on}/move`),
  );
  return (
    <ShopPage
      work={work}
      on="Roast plan"
      back={`roasts/${on}`}
      title={`Move ${day}’s roast`}
      sub={`${w.day(on, work.today)}, orders ${look.orderBy > work.now ? "close" : "closed"} ${w.dayAndTime(look.orderBy, work.timeZone, work.today)}`}
    >
      <MoveForm
        key={look.to?.on}
        shop={slug}
        today={work.today}
        timeZone={work.timeZone}
        look={look}
        me={w.firstName(work.me.name)}
      />
    </ShopPage>
  );
}
