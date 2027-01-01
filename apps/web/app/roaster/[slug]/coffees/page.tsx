import { isOnPage } from "@eightblocks/core/live";
import { ButtonLink, Icon, Inline } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import { ShopPage } from "../../../../src/frames/shop";
import { paths } from "../../../../src/paths";
import { type Words, word } from "../../../../src/server/order";
import { shelfOf } from "../../../../src/server/shelf";
import { type ShopParams, workFor } from "../../../../src/server/work";
import { Coffees } from "../../../../src/shelf/coffees";
import { isShown } from "../../../../src/shelf/shelf-words";

export const metadata: Metadata = { title: "Coffees" };

/** Everything on the shelf (Web 8.1), and the sheet for bags that are ready now (8.3). */
export default async function Page({ params, searchParams }: ShopParams & { readonly searchParams: Words }) {
  const { slug } = await params;
  const [show, add] = await Promise.all([word(searchParams, "show"), word(searchParams, "add")]);
  const [work, shelf] = await Promise.all([workFor(slug, "coffees"), shelfOf(slug)]);
  const lead = work.can.manager;
  const on = shelf.coffees.filter((c) => isOnPage(c.state)).length;
  const drafts = shelf.coffees.filter((c) => c.state.is === "draft").length;
  return (
    <ShopPage
      work={work}
      on="Coffees"
      title="Coffees"
      sub={
        <>
          {[`${on} on your page`, drafts > 0 ? w.count(drafts, "draft") : null].filter(Boolean).join(", ")}
          {shelf.storeChanges > 0 ? (
            <>
              .{" "}
              <Inline to={paths.shop(slug, "coffees/changed")}>
                Your own store has {w.count(shelf.storeChanges, "change")}
              </Inline>
            </>
          ) : null}
        </>
      }
      actions={
        <>
          {work.weType ? null : (
            <ButtonLink look="second" small to={paths.shop(slug, "coffees", { add: "ready" })} scroll={false}>
              Add ready bags
            </ButtonLink>
          )}
          {lead ? (
            <>
              {/* What stands in their own store comes in only when they start it themselves. */}
              {work.weType ? null : (
                <ButtonLink look="second" small to={paths.shop(slug, "coffees/import")}>
                  Import
                </ButtonLink>
              )}
              <ButtonLink small to={paths.shop(slug, "coffees/new")}>
                <Icon name="plus" size={18} />
                Add a coffee
              </ButtonLink>
            </>
          ) : null}
        </>
      }
    >
      <Coffees
        key={add ?? ""}
        shop={slug}
        today={work.today}
        coffees={shelf.coffees}
        show={isShown(show) ? show : "all"}
        leads={lead}
        weType={work.weType}
        seesNumbers={shelf.seesNumbers}
        openReady={add === "ready"}
        readyDays={work.promises.readyDays}
      />
    </ShopPage>
  );
}
