"use client";

import type { ListingsShown, OurListingList } from "@eightblocks/contracts";
import { ButtonLink, Field, Line, Lines, Muted, Row, Stack, State, Table } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useTyped } from "../../browser/use-typed";
import { paths } from "../../paths";
import { listingPath } from "./path";

const TONES: Readonly<Record<string, "bad" | "look" | "good">> = {
  claim: "look",
  remove: "bad",
  change: "look",
  wrong: "look",
  no_hours: "look",
  orders: "good",
  theirs: "good",
};
/** Which list, with how much is in it. */
export const ListingTabs = ({
  on,
  counts,
}: { readonly on: ListingsShown } & Pick<OurListingList, "counts">) => {
  const tab = (show: ListingsShown, words: string) => (
    <ButtonLink
      key={show}
      look={on === show ? "chosen" : "chip"}
      small
      to={paths.admin("listings", { show: show === "all" ? undefined : show })}
    >
      {words} · {counts[show]}
    </ButtonLink>
  );
  return (
    <Row gap={10} wrap as="nav" aria-label="Which listings">
      {tab("all", "All")}
      {tab("check", "Needs checking")}
      {tab("claims", "Claims")}
      {tab("remove", "Asked to be removed")}
      {tab("suggested", "Not listed yet")}
      {counts.down > 0 || on === "down" ? tab("down", "Taken down") : null}
    </Row>
  );
};

export const FindListing = ({ q, show }: { readonly q: string; readonly show: ListingsShown }) => {
  const { typed, setTyped } = useTyped(q, (words) =>
    paths.admin("listings", { show: show === "all" ? undefined : show, q: words || undefined }),
  );
  return (
    <div style={{ maxWidth: 480 }}>
      <Field
        label="Find a roastery"
        type="search"
        placeholder="Name, town or website"
        value={typed}
        onChange={(e) => setTyped(e.target.value)}
      />
    </div>
  );
};

const NOTHING: Readonly<Record<ListingsShown, string>> = {
  all: "Nothing is listed yet. Bring in a list, or add the first one.",
  check: "Everything is looked at.",
  claims: "Nobody says that a page is theirs.",
  remove: "Nobody asked for a page to go.",
  suggested: "Nobody misses a roastery.",
  down: "Nothing was taken down.",
};

/** Web 10.9 */
export function ListingTable({
  page,
  show,
  q,
}: {
  readonly page: OurListingList;
  readonly show: ListingsShown;
  readonly q: string;
}) {
  if (show === "suggested" && page.suggested.length > 0) {
    return (
      <Lines label="Not listed yet">
        {page.suggested.map((s) => (
          <Line
            key={s.id}
            title={s.name}
            sub={`${s.address}. From ${s.person}, ${w.latelyInText(s.at, page.timeZone, page.today)}`}
            to={paths.admin("listings/new", { from: s.id })}
          />
        ))}
      </Lines>
    );
  }
  if (page.listings.length === 0) {
    return (
      <Muted as="p" size={16}>
        {q ? "Nothing found. Try one word of the name, or the town." : NOTHING[show]}
      </Muted>
    );
  }
  return (
    <Table
      caption="Listings"
      columns={[
        { name: "Roastery", width: "23%" },
        { name: "Where", width: "15%" },
        { name: "State", width: "19%" },
        { name: show === "down" ? "Taken down" : "Checked", width: "15%" },
        { name: "Photos", right: true, width: "8%" },
        { name: "Want to hear", right: true, width: "10%" },
        { name: <span className="sr-only">Open</span> },
      ]}
      rows={page.listings.map((l) => {
        const tone = TONES[l.needs];
        const words = w.LISTING_NEEDS[l.needs] ?? l.needs;
        const button = l.needs === "claim" || l.needs === "change" || l.needs === "wrong" ? "Check" : "Open";
        const isTheirs = l.needs === "orders" || l.needs === "theirs";
        const when = l.downOn
          ? w.day(l.downOn, page.today)
          : isTheirs && !l.checked
            ? "By them"
            : w.checkedWhen(l.checked, (d) => short(d, page));
        const open = (
          <ButtonLink key="o" look="second" small to={listingPath(l.slug)} label={`${button} ${l.name}`}>
            {button}
          </ButtonLink>
        );
        return {
          key: l.slug,
          cells: [
            l.name,
            l.place ?? "",
            <State key="s" {...(tone ? { tone } : {})}>
              {words}
            </State>,
            when,
            String(l.photos),
            String(l.asked),
            open,
          ],
          phone: {
            title: l.name,
            sub: [l.place, words.toLowerCase(), l.asked > 0 ? `${l.asked} want to hear` : null]
              .filter(Boolean)
              .join(", "),
            action: open,
          },
        };
      })}
    />
  );
}
const short = (on: string, { today }: Pick<OurListingList, "today">): string =>
  on.slice(0, 4) === today.slice(0, 4) ? w.monthDay(on) : w.monthDayYear(on);

export const MoreListings = ({
  page,
  show,
  q,
  from,
}: {
  readonly page: OurListingList;
  readonly show: ListingsShown;
  readonly q: string;
  readonly from: number;
}) => (
  <Stack gap={12}>
    {page.more || from > 0 ? (
      <Row gap={10} wrap>
        {from > 0 ? (
          <ButtonLink look="second" small to={at(show, q, Math.max(0, from - 50))}>
            The ones before
          </ButtonLink>
        ) : null}
        {page.more ? (
          <ButtonLink look="second" small to={at(show, q, from + page.listings.length)}>
            Show more
          </ButtonLink>
        ) : null}
      </Row>
    ) : null}
    <Muted size={14}>
      A page that nobody has claimed shows facts only. Whoever wants theirs gone is gone the same day.
    </Muted>
  </Stack>
);
const at = (show: ListingsShown, q: string, from: number): string =>
  paths.admin("listings", {
    show: show === "all" ? undefined : show,
    q: q || undefined,
    from: from > 0 ? String(from) : undefined,
  });
