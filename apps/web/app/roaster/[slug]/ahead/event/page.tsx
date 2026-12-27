import { getRoasting, listShopCoffees } from "@eightblocks/contracts";
import type { Metadata } from "next";
import { ShopPage } from "../../../../../src/frames/shop";
import { EventForm } from "../../../../../src/numbers/event-form";
import { paths } from "../../../../../src/paths";
import { askForPage } from "../../../../../src/server/api";
import { leads, only, workFor } from "../../../../../src/server/work";

export const metadata: Metadata = { title: "Something only you know" };

/** A market, a holiday trip, a new café (Web 16.3). */
export default async function Page({
  params,
  searchParams,
}: {
  readonly params: Promise<{ slug: string }>;
  readonly searchParams: Promise<{ id?: string }>;
}) {
  const { slug } = await params;
  const { id } = await searchParams;
  const work = await workFor(slug, "ahead/event");
  only(leads(work));
  const here = paths.shop(slug, "ahead/event", { id });
  const [{ events }, { coffees }] = await Promise.all([
    askForPage(getRoasting, { params: { shop: slug } }, here),
    askForPage(listShopCoffees, { params: { shop: slug } }, here),
  ]);
  const event = events.find((e) => e.id === id) ?? null;
  return (
    <ShopPage
      work={work}
      on="Plan ahead"
      back="ahead/roasting"
      title={event ? event.name : "What is coming?"}
      sub="It goes into the roast plan, the green order and the bank."
    >
      <EventForm
        key={event?.id ?? "new"}
        shop={slug}
        today={work.today}
        event={event}
        coffees={coffees
          .filter((c) => c.kind === "coffee" && c.status !== "archived")
          .map((c) => ({ id: c.id, name: c.name }))}
        back={paths.shop(slug, "ahead/roasting")}
      />
    </ShopPage>
  );
}
