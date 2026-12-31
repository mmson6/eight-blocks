import { getRoast, listBoxes, listShopOrders, type Waiting, type WorkLine } from "@eightblocks/contracts";
import { useAsk, useAskAll } from "@eightblocks/phone/api/query";
import { Box } from "@eightblocks/phone/kit/box";
import { Loaded, StaleLine } from "@eightblocks/phone/kit/loaded";
import { Segments } from "@eightblocks/phone/kit/pick";
import { Row, Rows } from "@eightblocks/phone/kit/rows";
import { useHoldsStill } from "@eightblocks/phone/kit/still";
import { T } from "@eightblocks/phone/kit/text";
import * as w from "@eightblocks/words";
import { useState } from "react";
import { View } from "react-native";
import { Cards } from "../kit/in-tab";
import { More, Tick, Tile } from "../kit/parts";
import { PersonCard } from "../kit/person-card";
import { paths } from "../paths";
import { useHere } from "../shop/here";
import { NoSignalCard } from "../shop/no-signal";
import { beat, useTrouble } from "../shop/pulse";
import { useShop } from "../shop/shop";
import { isHanded, type LineHere, linesAfter } from "../taps/after";
import { useAskedNow } from "../taps/leaves";
import { theirPage } from "../today/stage";
import { useWork } from "../today/work";
import { BoxCard, CafeCard, colorsIn, HereCard, PersonOf } from "./cards";
import { letterFor } from "./first-letters";
import { standsFor } from "./letter-cards";
import { MailRow } from "./mail";
import { byPerson, inOrder, sharedNames } from "./people";
import { type Shown, show, useChosen, useLists, useShown } from "./shown";
import { nextOnShelf, nextToRoast } from "./when-empty";

/** What stands on the shelf, what should stand there, and who is here (roasters 3.1, 3.29). */
export function useShelf() {
  const { day, toSetAside, toKeep, pickups } = useWork();
  const { pulse } = beat.useNow();
  const here = useHere().filter((h) => h.kind !== "door");
  const isHere = new Set(here.flatMap((h) => h.orders.map((o) => o.number)));
  const sold = new Set((pulse?.toSetAside ?? []).map((b) => b.number));
  const isOn = (l: LineHere) => l.here?.what === "ready";
  const open = toSetAside.filter((l) => !isHanded(l) && !isOn(l) && !isHere.has(l.number));
  const shelf = [...pickups, ...toSetAside.filter(isOn)].filter((l) => !isHanded(l));
  const hasNoSignal = useTrouble() !== null;
  return {
    day,
    here,
    /** Handed over here, and nobody else knows it yet, because there is no signal (10.1). */
    unsent: hasNoSignal ? [...pickups, ...toSetAside].filter((l) => isHanded(l) && !l.here?.isSent) : [],
    /** Bought from the ready bags a moment ago: nobody has set them aside yet. */
    sold: open.filter((l) => sold.has(l.number)),
    /** Out of the ready bags, too, for an order that still waits for a roast, or that goes in a box. */
    keep: toKeep.filter((l) => !isHere.has(l.number)),
    /** Seven days are over, and they may still come. */
    over: shelf.filter((l) => l.status === "expired" && !isHere.has(l.number)).sort(inOrder),
    shelf: shelf.filter((l) => l.status !== "expired" && !isHere.has(l.number)).sort(inOrder),
    /** Everybody whose bag stands there, also whoever is here now. */
    all: shelf,
    roasted: open.filter((l) => !sold.has(l.number)).sort(inOrder),
    off: day.data?.offShelf ?? [],
  };
}

/** A line above some cards: what they are, and how many. */
export function Heading({ children, end }: { readonly children: string; readonly end?: string }) {
  return (
    <Box row wrap spread="between" gap={10} px={4} pt={6} style={{ rowGap: 0 }}>
      <T k="small" tone="soft" accessibilityRole="header" style={{ flexShrink: 1 }}>
        {children}
      </T>
      {end ? (
        <T k="small" tone="soft">
          {end}
        </T>
      ) : null}
    </Box>
  );
}
const people = (n: number) => w.count(n, "person", "people");

/** The four lists: what waits on the shelf, what goes out in a box, what is not roasted yet, and what is over. */
export function Lists() {
  const { day } = useWork();
  const shown = useShown();
  const lists = useLists();
  const { all, here } = useShelf();
  const boxes = day.data?.toShip.length ?? 0;
  const cafes = (day.data?.forBusinesses ?? []).filter((b) => !b.isOut).length;
  const onShelf = new Set([
    ...all.map((l) => l.number),
    ...here.flatMap((h) => h.orders.map((o) => o.number)),
  ]);
  return (
    <>
      <Segments<Shown>
        label="Orders"
        value={shown}
        onChange={show}
        options={[
          { key: "shelf" as const, name: day.data ? `Shelf ${onShelf.size}` : "Shelf" },
          { key: "ship" as const, name: day.data ? `Ship ${boxes + cafes}` : "Ship" },
          { key: "roast" as const, name: "To roast" },
          { key: "done" as const, name: "Done" },
        ].filter((o) => lists.includes(o.key))}
      />
      <NoSignalCard />
      {shown === "shelf" ? (
        <Shelf />
      ) : shown === "ship" ? (
        <Ship />
      ) : shown === "roast" ? (
        <ToRoast />
      ) : (
        <Done />
      )}
    </>
  );
}

function Shelf() {
  const { work } = useShop();
  const { day, here, unsent, sold, keep, over, shelf, roasted, off, all } = useShelf();
  const isOn = useChosen();
  /** They say their name at the counter like everybody else. */
  const cafes = (day.data?.forBusinesses ?? []).filter((b) => b.getsThere === "pickup" && !b.isOut);
  const isAny = (h: Waiting) => h.orders.some((o) => isOn(o.number));
  const shared = sharedNames(byPerson(all));
  const cards = (lines: readonly LineHere[], asksName = false) =>
    lines.length === 0 ? null : (
      <Cards>
        {byPerson(lines).map((p, i, some) => {
          const first = w.firstName(p.called);
          const letter = letterFor(p.name);
          const isFirst = lines === shelf && letter !== letterFor(some[i - 1]?.name ?? "");
          return (
            <View key={p.key} ref={isFirst || (lines === shelf && i === 0) ? standsFor(letter) : null}>
              <PersonOf
                person={p}
                today={work.today}
                on={p.lines.some((l) => isOn(l.number))}
                // Two people with this name have a bag here, so a tap asks for the last name first (3.6).
                {...(asksName && shared.has(first.toLowerCase()) ? { to: paths.whichOne(first) } : {})}
              />
            </View>
          );
        })}
      </Cards>
    );
  const groups = [here, unsent, sold, keep, over, shelf, roasted, cafes, off];
  const count = groups.reduce((n, some) => n + some.length, 0);
  useHoldsStill(
    day.data ? groups.flatMap((some) => some.map((l) => ("id" in l ? l.id : l.number))).join() : null,
  );
  return (
    <Loaded of={day} needs="The shelf">
      {() => (
        <>
          {unsent.length > 0 ? (
            <Cards>
              {unsent.map((l) => (
                <PersonCard
                  key={l.number}
                  quiet
                  name={l.name}
                  lines={[`Handed over at ${w.time(l.here?.at ?? "", work.timeZone)}. Not sent yet`]}
                  colors={colorsIn([l])}
                  end={<Tick on size={28} />}
                  to={paths.order(l.number)}
                  on={isOn(l.number)}
                />
              ))}
            </Cards>
          ) : null}
          {here.length > 0 ? <Heading>Here now</Heading> : null}
          {here.length > 0 ? (
            <Cards>
              {here.map((h) => (
                <HereCard key={h.id} who={h} timeZone={work.timeZone} on={isAny(h)} to={theirPage(h)} />
              ))}
            </Cards>
          ) : null}
          {sold.length + keep.length > 0 ? <Heading>Just sold. Set them aside</Heading> : null}
          {cards(sold)}
          {keep.length > 0 ? (
            <Cards>
              {keep.map((l) => (
                <PersonCard
                  key={l.number}
                  name={l.name}
                  lines={[w.bagsLine(l.items), w.keepSays(l.keep.until, l.bags, work.today)]}
                  colors={colorsIn([l])}
                  to={paths.order(l.number)}
                  on={isOn(l.number)}
                />
              ))}
            </Cards>
          ) : null}
          {over.length > 0 ? <Heading>Seven days are over</Heading> : null}
          {cards(over, true)}
          {shelf.length > 0 ? (
            <Heading end={people(byPerson(shelf).length)}>On the shelf, A to Z</Heading>
          ) : null}
          {cards(shelf, true)}
          {roasted.length > 0 ? (
            <Heading end={people(byPerson(roasted).length)}>Roasted, not on the shelf yet</Heading>
          ) : null}
          {cards(roasted)}
          {cafes.length > 0 ? <Heading>Cafés that pick up</Heading> : null}
          {cafes.map((b) => (
            <CafeCard key={b.number} bags={b} on={isOn(b.number)} />
          ))}
          {off.length > 0 ? <Heading>Take these off the shelf</Heading> : null}
          {off.map((o) => (
            <PersonCard
              key={o.number}
              name={o.name}
              lines={[w.whyNobodys(o)]}
              colors={colorsIn([o])}
              badge={{ says: "Take it off", shade: "amber" }}
              to={paths.order(o.number)}
              on={isOn(o.number)}
            />
          ))}
          {count === 0 ? <NobodyOnShelf now={day.data?.now ?? ""} /> : null}
        </>
      )}
    </Loaded>
  );
}

function NobodyOnShelf({ now }: { readonly now: string }) {
  const { shop, work } = useShop();
  const next = useAsk(getRoast, { params: { shop, on: "next" } }, { keep: true, fresh: 60 });
  return <Empty title="Nobody has a bag here.">{nextOnShelf(next.data ?? null, { ...work, now })}</Empty>;
}

export function Empty({ title, children }: { readonly title: string; readonly children: string }) {
  return (
    <Box gap={6} px={4} pt={18}>
      <T k="h3">{title}</T>
      <T tone="soft">{children}</T>
    </Box>
  );
}

/** Boxes and bags for cafés, the ones that are late first (3.10, 3.24). */
export function useBoxes() {
  const { shop } = useShop();
  const boxes = useAsk(listBoxes, { params: { shop } }, { keep: true, fresh: 15 });
  return { boxes, waits: (boxes.data?.boxes ?? []).filter((b) => b.printedAt === null) };
}
function Ship() {
  const { day } = useWork();
  const { boxes } = useBoxes();
  const isOn = useChosen();
  const cafes = (day.data?.forBusinesses ?? []).filter((b) => !b.isOut);
  const byNumber = new Map(
    [...(day.data?.toShip ?? []), ...(day.data?.cameBack ?? [])].map((l) => [l.number, l]),
  );
  const back = (day.data?.cameBack ?? []).filter(
    (l) => !(boxes.data?.boxes ?? []).some((b) => b.number === l.number),
  );
  return (
    <Loaded of={boxes} needs="The list of boxes">
      {({ boxes: all, mail, labelsWaitSince, collect }) => {
        const [open, printed] = [
          all.filter((b) => !b.printedAt || b.hint),
          all.filter((b) => b.printedAt && !b.hint),
        ];
        const card = (b: (typeof all)[number]) => {
          const line = byNumber.get(b.number);
          return <BoxCard key={b.number} box={b} colors={line ? colorsIn([line]) : []} on={isOn(b.number)} />;
        };
        const isEmpty = all.length + cafes.length + back.length === 0;
        return (
          <>
            {labelsWaitSince ? (
              <Rows inset={62}>
                <Row
                  title="Labels do not work right now"
                  sub="We keep trying, and tell you when they are there"
                  picture={<Tile icon="printer" shade="amber" />}
                />
              </Rows>
            ) : null}
            {back.length > 0 ? <Heading>Came back</Heading> : null}
            {back.map((l) => (
              <PersonCard
                key={l.number}
                name={l.name}
                size={23}
                lines={[l.coffees]}
                colors={colorsIn([l])}
                badge={{ says: "Came back", shade: "amber" }}
                to={paths.order(l.number)}
                on={isOn(l.number)}
              />
            ))}
            {open.length > 0 ? <Cards>{open.map(card)}</Cards> : null}
            {printed.length > 0 ? (
              <Heading end={w.count(printed.length, "box", "boxes")}>The label is printed</Heading>
            ) : null}
            {printed.length > 0 ? <Cards>{printed.map(card)}</Cards> : null}
            {all.length > 0 ? <MailRow mail={mail} collect={collect} /> : null}
            {cafes.length > 0 ? <Heading>Cafés and offices</Heading> : null}
            {cafes.map((b) => (
              <CafeCard key={b.number} bags={b} on={isOn(b.number)} />
            ))}
            {isEmpty ? (
              <Empty title="No box waits.">Boxes stand here as soon as their coffee is roasted.</Empty>
            ) : null}
          </>
        );
      }}
    </Loaded>
  );
}

/** Page after page of a long list, as far as somebody wants to see it. */
function usePages(what: "open" | "done") {
  const { shop } = useShop();
  const asked = useAskedNow();
  const [from, setFrom] = useState<readonly string[]>([]);
  const query = (before?: string) => ({
    params: { shop },
    query: { show: what, ...(before ? { before } : {}) },
  });
  const first = useAsk(listShopOrders, query(), { keep: true, fresh: 15 });
  const more = useAskAll(listShopOrders, from.map(query), { fresh: 60 });
  const last = from.length > 0 ? more.at(-1) : first.data;
  const next = last?.next ?? null;
  return {
    first,
    lines: linesAfter([...(first.data?.orders ?? []), ...more.flatMap((m) => m.orders)], [], asked),
    more: next && more.length === from.length ? () => setFrom([...from, next]) : null,
  };
}

/** Everything that waits for a roast, day by day (3.26). */
function ToRoast() {
  const { work } = useShop();
  const isOn = useChosen();
  const { day } = useWork();
  const none = nextToRoast(day.data?.next ?? null, { ...work, now: day.data?.now ?? "" });
  const { first, lines, more } = usePages("open");
  const waits = lines.filter((l) => ["placed", "scheduled"].includes(l.status) && l.roastOn !== null);
  const days = [...new Set(waits.map((l) => l.roastOn ?? ""))].sort();
  return (
    <Loaded of={first} needs="This list">
      {() => (
        <>
          {days.map((on) => {
            const some = waits.filter((l) => l.roastOn === on);
            const bags = some.reduce((n, l) => n + l.bags, 0);
            return (
              <Box key={on} gap={9}>
                <Heading end={`${w.count(bags, "bag")} for ${people(byPerson(some).length)}`}>
                  {w.sentence(w.longDayAndHint(on, work.today))}
                </Heading>
                <Cards>
                  {some.map((l) => (
                    <PersonOf
                      key={l.number}
                      person={{ key: l.number, name: l.name, called: l.called, lines: [l] }}
                      today={work.today}
                      on={isOn(l.number)}
                      size={23}
                    />
                  ))}
                </Cards>
              </Box>
            );
          })}
          {days.length === 0 ? <Empty title={none.title}>{none.text}</Empty> : null}
          <More onPress={more} />
        </>
      )}
    </Loaded>
  );
}

const PROOF = { name: "by name", code: "with the code", qr: "with the code", count: "by the count" } as const;
/** "1:32 pm, by name": when it left, and how. */
export function doneSays(l: WorkLine, timeZone: string, today: string): string {
  if (l.status === "cancelled") return "Cancelled";
  if (l.status === "refunded") return "The money went back";
  if (l.status === "shipped" && w.comesBack(l)) return "On its way back to you";
  if (l.status === "shipped" && w.lateBox({ ...l, today })) return "Late in the mail. We look for it";
  if (l.status === "shipped")
    return `On its way${l.town ? ` to ${l.town}` : ""}${l.arrives ? `. It arrives ${w.days(l.arrives.from, l.arrives.until)}` : ""}`;
  if (l.status === "expired") return "Nobody came";
  if (l.neverLeft) return w.WHY_NOBODYS[l.moneyInstead ? "money_back" : "new_bag"];
  if (!l.handed) return l.get === "shipping" ? "Delivered" : "Picked up";
  if (l.handed.how === "customer") return `${w.time(l.handed.at, timeZone)}, they said so`;
  if (l.handed.how === "count") return "Sometime on that day, by the count";
  return `${w.time(l.handed.at, timeZone)}${l.handed.how ? `, ${PROOF[l.handed.how]}` : ""}`;
}
function Done() {
  const { work } = useShop();
  const isOn = useChosen();
  const { first, lines, more } = usePages("done");
  const dayOf = (l: WorkLine) => (l.handed ? w.dayAt(l.handed.at, work.timeZone) : null);
  const away = lines.filter((l) => l.status === "shipped");
  const over = lines.filter((l) => l.status !== "shipped" && !l.handed);
  const days = [...new Set(lines.map(dayOf).filter((d) => d !== null))].sort().reverse();
  const card = (l: WorkLine) => (
    <PersonCard
      key={l.number}
      name={l.name}
      size={23}
      lines={[doneSays(l, work.timeZone, work.today)]}
      colors={colorsIn([l])}
      to={paths.order(l.number)}
      on={isOn(l.number)}
    />
  );
  return (
    <Loaded of={first} needs="This list">
      {() => (
        <>
          <StaleLine of={first} />
          {away.length > 0 ? (
            <Heading end={w.count(away.length, "box", "boxes")}>On their way</Heading>
          ) : null}
          {away.length > 0 ? <Cards>{away.map(card)}</Cards> : null}
          {days.map((on) => (
            <Box key={on} gap={9}>
              <Heading>{w.sentence(on === work.today ? "today" : w.longDay(on))}</Heading>
              <Cards>
                {lines
                  .filter((l) => dayOf(l) === on && l.status !== "shipped")
                  .sort((a, b) => (a.handed && b.handed ? b.handed.at.localeCompare(a.handed.at) : 0))
                  .map(card)}
              </Cards>
            </Box>
          ))}
          {over.length > 0 ? <Heading>Without a pickup</Heading> : null}
          {over.length > 0 ? <Cards>{over.map(card)}</Cards> : null}
          {lines.length === 0 ? (
            <Empty title="Nobody has picked up today.">What was picked up or sent stands here.</Empty>
          ) : null}
          <More onPress={more} />
        </>
      )}
    </Loaded>
  );
}
