import { getWeek } from "@eightblocks/contracts";
import type { Metadata } from "next";
import { ShopPage } from "../../../../../src/frames/shop";
import { NoteForm } from "../../../../../src/numbers/note-form";
import { paths } from "../../../../../src/paths";
import { ask } from "../../../../../src/server/api";
import { leads, only, workFor } from "../../../../../src/server/work";

export const metadata: Metadata = { title: "Add a note" };

const isDay = (text: string | undefined): text is string =>
  text !== undefined && /^\d{4}-\d\d-\d\d$/.test(text);
const BACK = { week: "review", sales: "review/sales" } as const;

/** A note on the timeline (Web 15.11). */
export default async function Page({
  params,
  searchParams,
}: {
  readonly params: Promise<{ slug: string }>;
  readonly searchParams: Promise<{ on?: string; id?: string; back?: string }>;
}) {
  const { slug } = await params;
  const { on, id, back } = await searchParams;
  const work = await workFor(slug, "review/note");
  only(leads(work));
  const day = isDay(on) && on <= work.today ? on : work.today;
  // The note stands on the page of its week. A stranger's id finds nothing there, and the form is empty.
  const old =
    id && isDay(on)
      ? await ask(getWeek, { params: { shop: slug }, query: { week: on } })
          .then((x) => x.page?.notes.find((n) => n.id === id))
          .catch(() => undefined)
      : undefined;
  const to = BACK[back as keyof typeof BACK] ?? "review";
  return (
    <ShopPage work={work} on="Review" back={to} title={old ? "Change the note" : "Add a note"}>
      <NoteForm
        shop={slug}
        back={paths.shop(slug, to, to === "review" && isDay(on) ? { week: mondayOf(on) } : {})}
        note={{
          id: old?.id ?? null,
          on: old?.on ?? day,
          about: old?.about ?? "other",
          body: old?.body ?? "",
          everyYear: old?.everyYear ?? false,
        }}
      />
    </ShopPage>
  );
}
const mondayOf = (day: string): string => {
  const at = new Date(`${day}T00:00:00Z`);
  at.setUTCDate(at.getUTCDate() - ((at.getUTCDay() + 6) % 7));
  return at.toISOString().slice(0, 10);
};
