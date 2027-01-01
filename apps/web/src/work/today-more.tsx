import type { Today, Work, WorkLine } from "@eightblocks/contracts";
import { isHeld } from "@eightblocks/core/live";
import { ButtonLink, Line, Lines, Muted, Note, Row, Stack, Text, Title } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { paths } from "../paths";
import { ItIsGone, SetAsideNow, ShelfIsRight, TakeOff } from "./shelf-buttons";

// What the page Today says besides the work of the day: what will stop the orders soon, the count before closing, and bags that belong to nobody.

type What = Today["soon"][number]["what"];
const SOON: Readonly<
  Record<What, { title: (on: string) => string; text: string; button: string; page: string }>
> = {
  license: {
    title: (on) => `Your food license ends ${on}`,
    text: "After that day no new orders come in. Send the new one, or the receipt for its renewal.",
    button: "Send the license",
    page: "open/business",
  },
  agreement: {
    title: (on) => `A new agreement counts ${on}`,
    text: "Read it and sign it before that day, and nothing stops.",
    button: "Read the agreement",
    page: "open/agreement",
  },
  details: {
    title: (on) => `Is everything still right? Please look ${on}`,
    text: "Once a year we ask for your name, address, bank and license. One tap if nothing has changed.",
    button: "Look at them",
    page: "check",
  },
  bank: {
    title: (on) => `Your money waits for a bank account ${on}`,
    text: "Without one, no new orders come in after that day.",
    button: "Connect a bank",
    page: "open/bank",
  },
  fee: {
    title: (on) => `Your fees go up ${on}`,
    text: "What you pay then stands beside what you pay today. Orders before that day keep today’s rate.",
    button: "See both",
    page: "open/agreement",
  },
  goal: {
    title: (on) => `Under one of the four goals since ${on}`,
    text: "Look at which one it is, and at the orders behind it.",
    button: "See the four numbers",
    page: "scorecard",
  },
};

/** Only for whoever leads the shop. A day is known, so nobody is surprised. */
export function Soon({ work, today: t }: { readonly work: Work; readonly today: Today }) {
  if (t.soon.length === 0) return null;
  return (
    <Stack gap={12}>
      {t.soon.map((s) => {
        const words = SOON[s.what];
        const on = w.when(s.on, work.today);
        return (
          <Note
            key={s.what}
            kind={s.weLook ? "info" : "look"}
            live={false}
            title={words.title(untilWords(s.what, on))}
          >
            <span>
              {s.weLook
                ? "Your new papers are here, and we look at them. You have nothing to do."
                : words.text}
            </span>
            {s.weLook ? null : (
              <div className="note__act">
                <ButtonLink look="second" small to={paths.shop(work.slug, words.page)}>
                  {words.button}
                </ButtonLink>
              </div>
            )}
          </Note>
        );
      })}
    </Stack>
  );
}
const untilWords = (what: What, on: string): string =>
  what === "agreement" ? `from ${on}` : what === "details" || what === "bank" ? `until ${on}` : on;

const bagsIn = (o: WorkLine): number => w.thatGo(o.items).reduce((n, i) => n + i.quantity, 0);
/** The shelf is counted in the last hour before the door closes. */
const COUNT_FROM_MS = 3_600_000;

/** Before the shop closes somebody counts: a bag that is gone was handed over, and nobody has pressed the button (roasters 2.9). */
export function CountTheShelf({ work, today: t }: { readonly work: Work; readonly today: Today }) {
  // A bag of a stopped roast is put away, and nobody has handed it over because of that.
  const pickups = t.pickups.filter((o) => !isHeld(o.state));
  if (!t.closing || pickups.length === 0) return null;
  const left = Date.parse(t.closing.at) - Date.parse(t.now);
  if (left > COUNT_FROM_MS || t.closing.counted) return null;
  const bags = pickups.reduce((n, o) => n + bagsIn(o), 0);
  return (
    <Stack gap={4} as="section">
      <Row between align="baseline" gap={16}>
        <Title>Before you close: is the shelf right?</Title>
        <Muted>
          {w.count(bags, "bag")} for {w.count(pickups.length, "person", "people")}
        </Muted>
      </Row>
      <Text as="p">Count the shelf. Is a bag gone? Then somebody has it, and nobody pressed the button.</Text>
      <Lines label="On the shelf before you close">
        {pickups.map((o) => (
          <Line
            key={o.number}
            title={o.name}
            sub={w.bagsOnList(w.thatGo(o.items))}
            to={paths.shop(work.slug, `orders/${o.number}`)}
          >
            <ItIsGone shop={work.slug} number={o.number} name={o.name} />
          </Line>
        ))}
      </Lines>
      <div style={{ paddingTop: 14 }}>
        <ShelfIsRight shop={work.slug} />
      </div>
    </Stack>
  );
}

/**
 * Ready bags that were sold in an order that is not complete yet, or that goes in a box: nobody else should buy them. On the day itself the live part
 * shows them. Here stand those that nobody has set aside since then.
 */
export function KeepThese({ work, lines }: { readonly work: Work; readonly lines: Today["toKeep"] }) {
  if (lines.length === 0) return null;
  return (
    <Stack gap={4} as="section">
      <Row between align="baseline" gap={16}>
        <Title>Ready bags that were sold</Title>
        <Muted>{w.count(lines.length, "order")}</Muted>
      </Row>
      <Lines label="Ready bags that were sold">
        {lines.map((o) => (
          <Line
            key={o.number}
            title={o.name}
            sub={`${o.coffees}. ${w.keepSays(o.keep.until, o.bags, work.today)}`}
            to={paths.shop(work.slug, `orders/${o.number}`)}
          >
            <SetAsideNow shop={work.slug} name={o.name} bags={o.keep.bags} />
          </Line>
        ))}
      </Lines>
    </Stack>
  );
}

/** The money went back, or nobody came: the bag still stands there, and belongs to nobody anymore (roasters 3.16). */
export function OffTheShelf({ work, today: t }: { readonly work: Work; readonly today: Today }) {
  if (t.offShelf.length === 0) return null;
  return (
    <Stack gap={4} as="section">
      <Row between align="baseline" gap={16}>
        <Title>Take these off the shelf</Title>
        <Muted>{w.count(t.offShelf.length, "order")}</Muted>
      </Row>
      <Lines label="Take these off the shelf">
        {t.offShelf.map((o) => (
          <Line
            key={o.number}
            title={o.name}
            sub={`${o.coffees}. ${w.whyNobodys(o)}${w.isAllStopped(o.items) ? ", so nobody else gets it" : ""}`}
            to={paths.shop(work.slug, `orders/${o.number}`)}
            below={o.sellable > 0}
          >
            <TakeOff shop={work.slug} number={o.number} name={o.name} sellable={o.sellable} />
          </Line>
        ))}
      </Lines>
    </Stack>
  );
}
