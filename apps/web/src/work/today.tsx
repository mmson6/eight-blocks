import type { HeldBecause, ShopNow, Today, Work, WorkLine } from "@eightblocks/contracts";
import { hasEnded, isHeld } from "@eightblocks/core/live";
import {
  ButtonLink,
  Figure,
  Line,
  Lined,
  Lines,
  Muted,
  Note,
  OnComputer,
  OnPhone,
  P,
  Panel,
  Row,
  SmallTitle,
  Split,
  Stack,
  Text,
  TextLink,
  Title,
} from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import type { ReactNode } from "react";
import { paths } from "../paths";
import { HearOfTheApp } from "../team/the-app";
import { BusinessLine } from "../wholesale/business-line";
import { PlaceTest, TakeOrdersAgain } from "./buttons";
import { type BagsToHandOver, HandOver } from "./hand-over";
import { AskLater, NewTimes } from "./late";
import { onTheShelf, whatFor } from "./line-words";
import { Live } from "./live";
import { CountTheShelf, KeepThese, OffTheShelf, Soon } from "./today-more";

/** What the counter needs to know about bags that wait. Others with the same first name are named too. */
export const bagsOf = (o: WorkLine, all: readonly WorkLine[], today: string): BagsToHandOver => ({
  number: o.number,
  name: o.name,
  coffees: w.bagsOnList(w.thatGo(o.items)),
  staysHere: w.staysHere(o.items),
  whyItStays: w.whyItStays(o.items),
  detail: o.roastedOn ? `Roasted ${w.day(o.roastedOn, today)}` : o.number,
  alsoCalled: all
    .filter((x) => x.number !== o.number && w.firstName(x.name) === w.firstName(o.name))
    .map((x) => x.name),
});

const Part = ({
  title,
  more,
  children,
}: {
  readonly title: string;
  readonly more?: ReactNode;
  readonly children: ReactNode;
}) => (
  <Stack gap={4} as="section">
    <Row between align="baseline" gap={16}>
      <Title>{title}</Title>
      {more}
    </Row>
    {children}
  </Stack>
);

/** The morning screen (Web 7.1): what is late, what waits, what is roasted today. */
export function TodayPage({
  work,
  today: t,
  above,
}: {
  readonly work: Work;
  readonly today: Today;
  /** Orders whose ready bag stands in the live part above (`AtCounter`). */
  readonly above: readonly string[];
}) {
  const to = (page: string, query = {}) => paths.shop(work.slug, page, query);
  const order = (o: WorkLine) => to(`orders/${o.number}`);
  const nothing =
    !t.roast &&
    t.offShelf.length + t.toKeep.length === 0 &&
    t.pickups.length + t.toShip.length + t.toSetAside.length + t.forBusinesses.length + t.fresher.length ===
      0;
  const calm = nothing && t.late.length + t.questions.length + t.stops.length + t.keepBack.length === 0;
  // A bag that was ready when somebody bought it belongs to no roast here.
  const packAt = t.toSetAside.find((o) => o.roastOn && !o.fromReady)?.roastOn;
  // Its roast days may go on for its own bags, but here nobody orders for them anymore.
  const hasClosed = hasEnded(work.state);
  const next = hasClosed && t.next?.orders === 0 ? null : t.next;
  return (
    <Stack gap={[28, 40]}>
      <Live />
      <Held work={work} />
      <HearOfTheApp />
      <Urgent work={work} today={t} />
      <Soon work={work} today={t} />
      <Split
        width={400}
        gap={[28, 40]}
        side={
          <Stack gap={16}>
            <OnComputer>{t.roast ? <RoastNow work={work} roast={t.roast} /> : null}</OnComputer>
            {next ? <NextRoast work={work} next={next} /> : null}
          </Stack>
        }
      >
        <Stack gap={[28, 32]}>
          <OnPhone>{t.roast ? <RoastNow work={work} roast={t.roast} /> : null}</OnPhone>
          {t.cameBack.length > 0 ? (
            <Part
              title="Boxes that came back"
              more={<Muted>{w.count(t.cameBack.length, "box", "boxes")}</Muted>}
            >
              <Lines label="Boxes that came back">
                {t.cameBack.map((o) => (
                  <Line key={o.number} title={o.name} sub={o.coffees} to={order(o)}>
                    <ButtonLink look="second" small to={order(o)} label={`Open, ${o.name}`}>
                      Open
                    </ButtonLink>
                  </Line>
                ))}
              </Lines>
            </Part>
          ) : null}
          <KeepThese work={work} lines={t.toKeep.filter((o) => !above.includes(o.number))} />
          {t.toSetAside.length > 0 ? (
            <Part title="Set aside for pickup" more={<Muted>{w.count(t.toSetAside.length, "order")}</Muted>}>
              <Lines label="Set aside for pickup">
                {t.toSetAside.map((o) => (
                  <Line
                    key={o.number}
                    title={o.name}
                    sub={`${o.coffees}${o.isNewBag ? ", a new bag" : ""}${o.wasBoxed ? ". They pick it up after all: take it out of its box" : ""}`}
                    to={order(o)}
                  >
                    <ButtonLink look="second" small to={order(o)} label={`Open, ${o.name}`}>
                      Open
                    </ButtonLink>
                  </Line>
                ))}
              </Lines>
              <div style={{ paddingTop: 14 }}>
                <ButtonLink small to={packAt ? to(`roasts/${packAt}`) : to("orders")}>
                  Pack them
                </ButtonLink>
              </div>
            </Part>
          ) : null}
          {t.pickups.length > 0 ? (
            <Part title="Pickups waiting" more={<Muted>{w.count(t.pickups.length, "order")}</Muted>}>
              <Lines label="Pickups waiting">
                {t.pickups.map((o) => (
                  <Line
                    key={o.number}
                    title={o.name}
                    sub={
                      isHeld(o.state)
                        ? "Do not hand it over: this batch is stopped"
                        : `${onTheShelf(o, work.today, work.timeZone)}${o.stopped ? `. ${w.staysHere(o.items)}. ${w.whyItStays(o.items)}` : ""}`
                    }
                    to={order(o)}
                  >
                    {isHeld(o.state) ? null : (
                      <HandOver
                        shop={work.slug}
                        order={bagsOf(o, t.pickups, work.today)}
                        needsCode={t.needsCode}
                      />
                    )}
                  </Line>
                ))}
              </Lines>
            </Part>
          ) : null}
          <CountTheShelf work={work} today={t} />
          <OffTheShelf work={work} today={t} />
          {t.toShip.length > 0 ? (
            <Part title="To ship today" more={<Muted>{w.count(t.toShip.length, "order")}</Muted>}>
              <Lines label="To ship today">
                {t.toShip.map((o) => (
                  <Line
                    key={o.number}
                    title={o.name}
                    sub={onTheShelf(o, work.today, work.timeZone)}
                    to={order(o)}
                  >
                    <ButtonLink
                      look="second"
                      small
                      to={to("labels")}
                      label={`${o.label ? "Label printed" : "Print label"}, ${o.name}`}
                    >
                      {o.label ? "Label printed" : "Print label"}
                    </ButtonLink>
                  </Line>
                ))}
              </Lines>
            </Part>
          ) : null}
          {t.forBusinesses.length > 0 ? (
            <Part
              title="For cafés and offices"
              more={<Muted>{w.count(t.forBusinesses.length, "order")}</Muted>}
            >
              <Lines label="For cafés and offices">
                {t.forBusinesses.map((b) => (
                  <BusinessLine key={b.number} shop={work.slug} bags={b} today={work.today} />
                ))}
              </Lines>
            </Part>
          ) : null}
          {t.fresher.length > 0 ? (
            <>
              <OnPhone>
                <Lines>
                  <Line
                    title={w.count(t.fresher.length, "new order")}
                    sub={`Since yesterday${sameDay(t.fresher, work.today)}`}
                    to={to("orders")}
                  >
                    <ButtonLink look="second" small to={to("orders")}>
                      See {t.fresher.length === 1 ? "it" : "them"}
                    </ButtonLink>
                  </Line>
                </Lines>
              </OnPhone>
              <OnComputer>
                <Part title="New since yesterday" more={<TextLink to={to("orders")}>All orders</TextLink>}>
                  <Lines label="New since yesterday">
                    {t.fresher.slice(0, 6).map((o) => (
                      <Line key={o.number} title={o.name} sub={whatFor(o, work.today)} to={order(o)}>
                        <ButtonLink look="second" small to={order(o)} label={`See order, ${o.name}`}>
                          See order
                        </ButtonLink>
                      </Line>
                    ))}
                  </Lines>
                </Part>
              </OnComputer>
            </>
          ) : null}
          {calm ? (
            <Stack gap={10}>
              <Title>Nothing waits for you</Title>
              <P>
                {next
                  ? `${w.count(next.orders, "order")} so far for ${w.day(next.on, work.today)}. We write to you when the roast closes.`
                  : hasClosed
                    ? "Every order from here is done."
                    : "No roast is planned. Set your roast days, and customers can order for them."}
              </P>
              {next || hasClosed ? null : <TextLink to={to("days")}>Roast days</TextLink>}
            </Stack>
          ) : null}
        </Stack>
      </Split>
    </Stack>
  );
}

const sameDay = (orders: readonly WorkLine[], today: string): string => {
  const days = new Set(orders.map((o) => o.roastOn));
  const [day] = days;
  if (days.size !== 1 || !day) return "";
  return `, ${orders.length === 1 ? "" : orders.length === 2 ? "both " : "all "}for ${w.day(day, today)}`;
};

/** Questions with a clock, and what should have happened already. */
function Urgent({ work, today: t }: { readonly work: Work; readonly today: Today }) {
  const to = (page: string) => paths.shop(work.slug, page);
  return (
    <>
      {t.stops.map((s) => {
        const { title, text } = w.offTheShelf(s);
        return (
          <Note key={s.id} kind="bad" title={title}>
            <span>{text}.</span>
            <div className="note__act">
              <ButtonLink small to={to(`problems/stopped/${s.id}`)}>
                What to do now
              </ButtonLink>
            </div>
          </Note>
        );
      })}
      {t.questions.map((q) => (
        <Note key={q.id} kind="look" title={`${w.shortName(q.name)}: ${w.problemInText(q.kind)}`}>
          <span>
            Please answer by {w.deadline(q.answerBy, work.timeZone, work.today)}. Without an answer we believe
            the customer.
          </span>
          <div className="note__act">
            <ButtonLink small to={to(`problems/${q.id}`)}>
              Answer
            </ButtonLink>
          </div>
        </Note>
      ))}
      {t.keepBack.map((o) => {
        const { title, text } = w.keepBoxBack({
          why: o.why,
          name: o.name,
          stays: o.items.filter((i) => i.stopped).map((i) => i.name),
        });
        return (
          <Note key={o.number} kind="bad" title={title}>
            <span>{text}.</span>
            <div className="note__act">
              <ButtonLink small to={to(`orders/${o.number}`)}>
                Open the order
              </ButtonLink>
            </div>
          </Note>
        );
      })}
      {t.late.length > 0 ? (
        <Note
          kind="bad"
          title={
            t.late.length === 1
              ? "One order is late"
              : `${w.sentence(w.numberWord(t.late.length))} orders are late`
          }
        >
          <span>
            {t.late.some((o) => o.what === "roast")
              ? "Were they roasted? Then press the button on the roast plan. If not, choose a new day, and we write to the customers."
              : t.late.every((o) => o.what === "box")
                ? "Roasted, and still without a label. Customers were promised that it leaves on this day."
                : "Roasted, and the customers wait to hear that it is ready."}
          </span>
          <Lines className="rows--tight">
            {t.late.map((o) => (
              <Line
                key={o.number}
                title={o.name}
                sub={`${o.coffees}, since ${w.dayAndTime(o.since, work.timeZone, work.today)}`}
              >
                <ButtonLink
                  look="second"
                  small
                  to={
                    o.what === "roast" && o.roastOn
                      ? to(`roasts/${o.roastOn}`)
                      : o.what === "box"
                        ? to("labels")
                        : to(`orders/${o.number}`)
                  }
                >
                  {o.what === "roast" ? "Roast plan" : o.what === "box" ? "Print label" : "Open"}
                </ButtonLink>
              </Line>
            ))}
          </Lines>
          <NotYet work={work} today={t} />
        </Note>
      ) : null}
    </>
  );
}

/** Nobody has pressed the button, and it is not done yet either: later tonight, or a new time for whoever waits (roasters 2.4, 2.12). */
function NotYet({ work, today: t }: { readonly work: Work; readonly today: Today }) {
  const roast = t.late.find((o) => o.what === "roast" && o.roastOn === work.today)?.roastOn;
  const ready = t.late.filter((o) => o.what === "ready");
  return (
    <>
      {roast ? <AskLater shop={work.slug} roastOn={roast} timeZone={work.timeZone} /> : null}
      {ready.length > 0 && t.newTimes.length > 0 ? (
        <NewTimes
          shop={work.slug}
          numbers={ready.map((o) => o.number)}
          times={t.newTimes}
          timeZone={work.timeZone}
          today={work.today}
        />
      ) : null}
    </>
  );
}

/** Somebody gave notice, and the last day is over (Web 9.6). Nothing opens again, so no button says so. */
function Closed({
  work,
  title,
  text,
  next: [button, page],
}: {
  readonly work: Work;
  readonly title: string;
  readonly text: string;
  readonly next: readonly [button: string, page: string];
}) {
  return (
    <Note kind="look" title={title} live={false}>
      <span>{text}</span>
      {work.can.owner ? (
        <div className="note__act">
          <ButtonLink look="second" small to={paths.shop(work.slug, page)}>
            {button}
          </ButtonLink>
        </div>
      ) : null}
    </Note>
  );
}

interface Why {
  readonly text: string;
  readonly button: string;
  /** Of the shop. null: they write to us. */
  readonly page: string | null;
}
type HeldNow = Extract<ShopNow, { is: "held" }>;
const WHY: Readonly<Record<HeldBecause, (now: HeldNow, today: string) => Why>> = {
  license_ran_out: ({ licenseEnded }, today) => ({
    text: `Your food license ${licenseEnded ? `ended on ${w.day(licenseEnded, today)}` : "has ended"}. Send the new one, or the receipt for its renewal, and orders open again the same day.`,
    button: "Send the license",
    page: "open/business",
  }),
  agreement_missing: () => ({
    text: "The new agreement counts from today, and nobody has signed it yet. Read it and sign, and orders open again at once.",
    button: "Read the agreement",
    page: "open/agreement",
  }),
  details_unconfirmed: () => ({
    text: "Once a year we ask whether your name, address, bank and license are still right. One tap, and orders open again.",
    button: "Look at them",
    page: "check",
  }),
  bank_missing: () => ({
    text: "Your money waits, and there is no bank account to send it to. Connect one, and orders open again.",
    button: "Connect a bank",
    page: "open/bank",
  }),
  us: ({ note }) => ({
    text: note
      ? `${w.withDot(`We stopped them: “${note}”`)} What is paid goes on.`
      : "We stopped them. Our email says why, and what has to happen first.",
    button: "Write to us",
    page: null,
  }),
};
const PAUSED = "New orders are paused";
/** Why new orders wait, and the one button that ends it (Web 7.23). */
const HELD: w.Says<ShopNow, [Work], ReactNode> = {
  page_only: () => null,
  setting_up: () => null,
  open: () => null,
  held: (now, work) => {
    const { text, button, page } = WHY[now.because](now, work.today);
    return (
      <Note kind="look" title={PAUSED}>
        <span>{text}</span>
        <div className="note__act">
          <ButtonLink to={page ? paths.shop(work.slug, page) : paths.help}>{button}</ButtonLink>
        </div>
      </Note>
    );
  },
  paused: ({ since, until, note }, { slug, timeZone, today }) => (
    <Note
      kind="look"
      title={
        until
          ? `${PAUSED} until ${w.day(until, today)}`
          : `${PAUSED}${since ? ` since ${w.when(w.dayAt(since, timeZone), today)}` : ""}`
      }
    >
      <span>
        {note ? `${w.withDot(`Customers read: “${note}”`)} ` : "What is paid goes on. "}
        {until ? "They open again by themselves in the morning." : ""}
      </span>
      <div className="note__act">
        <Row gap={10} wrap>
          <TakeOrdersAgain shop={slug} />
          <ButtonLink look="second" small to={paths.shop(slug, "pause")}>
            Change the day
          </ButtonLink>
        </Row>
      </div>
    </Note>
  ),
  ending: ({ lastOrderOn }, work) => (
    <Closed
      work={work}
      title="New orders have ended"
      text={`${w.day(lastOrderOn, work.today)} was the last day. What is paid goes on, and then your last money comes.`}
      next={["What comes next", "leave"]}
    />
  ),
  closed: (_, work) => (
    <Closed
      work={work}
      title="This shop is closed here"
      text="Everything is paid. Your numbers, statements and files stay open to you."
      next={["Your numbers and files", "review/sources"]}
    />
  ),
};
export const Held = ({ work }: { readonly work: Work }) => w.say(HELD, work.state, work);

function RoastNow({ work, roast: r }: { readonly work: Work; readonly roast: NonNullable<Today["roast"]> }) {
  const done = r.state.is === "roasted";
  return (
    <Panel as="section">
      <Stack gap={14}>
        <Stack gap={2}>
          <Text strong tone="accent" size={14}>
            {done ? "Roasted today" : "Roast today"}
          </Text>
          <Figure size={[26, 30]}>
            {r.grams === 0 ? "Nothing planned yet" : w.pounds(r.grams)}
            {r.batches ? `, ${w.count(r.batches, "batch", "batches")}` : ""}
          </Figure>
          <Text size={15}>
            {r.orders === 0
              ? r.grams === 0
                ? "Nobody ordered for it here. Your own bags can still go in."
                : r.businessGrams > 0
                  ? `${w.pounds(r.businessGrams)} of it for cafés and offices.`
                  : "No order from here is in it. All of it is yours."
              : `${w.pounds(r.hereGrams)} of it for ${w.count(r.orders, "order")} here.${r.grams > r.hereGrams ? ` The rest is for ${r.businessGrams > 0 ? "cafés and offices, " : ""}your own orders and the shelf.` : ""}`}
          </Text>
        </Stack>
        <Lines label={done ? "Roasted today" : "Roast today"}>
          {r.coffees.map((c) => (
            <Line
              key={c.name}
              title={c.name}
              sub={
                c.batches && c.eachGrams
                  ? `${w.count(c.batches, "batch", "batches")} of ${w.pounds(c.eachGrams, 1)} green`
                  : undefined
              }
              value={<Figure size={22}>{w.pounds(c.grams)}</Figure>}
            />
          ))}
        </Lines>
        <ButtonLink full to={paths.shop(work.slug, `roasts/${r.on}`)}>
          Open roast plan
        </ButtonLink>
      </Stack>
    </Panel>
  );
}

function NextRoast({ work, next }: { readonly work: Work; readonly next: NonNullable<Today["next"]> }) {
  return (
    <Lined as="section">
      <Stack gap={10}>
        <Stack gap={2}>
          <Muted size={14}>Next roast</Muted>
          <SmallTitle as="h2">{w.longDay(next.on).replace(/(\w+), (\w{3})\w* /, "$1, $2 ")}</SmallTitle>
        </Stack>
        <Text size={15}>
          {next.grams === 0
            ? "No bags yet. "
            : next.bags === 0
              ? `${w.pounds(next.grams)} so far. `
              : `${w.count(next.bags, "bag")} so far, ${w.pounds(next.grams)}. `}
          {next.state.is === "open" ? "Orders close " : "Orders closed "}
          <strong>{w.dayAndTime(next.orderBy, work.timeZone, work.today)}</strong>.
        </Text>
        <Row gap={20}>
          <TextLink to={paths.shop(work.slug, `roasts/${next.on}`)}>See it</TextLink>
          {work.can.manager ? (
            <TextLink to={paths.shop(work.slug, `roasts/${next.on}/move`)}>Move it</TextLink>
          ) : null}
        </Row>
      </Stack>
    </Lined>
  );
}

/** Before the very first order (Web 7.2). */
export function FirstDay({ work, today: t }: { readonly work: Work; readonly today: Today }) {
  const lead = work.can.manager;
  return (
    <Stack gap={22} className="narrow-tool">
      <Live />
      <Held work={work} />
      <Panel>
        <Stack gap={8}>
          {work.state.is === "open" ? (
            <Text strong tone="accent" size={14}>
              You are open
            </Text>
          ) : null}
          <Figure size={28}>No orders yet</Figure>
          <Text>
            {t.next
              ? `Your first roast here is ${w.day(t.next.on, work.today)}. Orders close ${w.dayAndTime(t.next.orderBy, work.timeZone, work.today)}.`
              : "Set a roast day, or add bags that are ready now, so that people can order."}
          </Text>
        </Stack>
      </Panel>
      {lead ? (
        <>
          <Lined>
            <Stack gap={14}>
              <SmallTitle as="h2">Start with the people who already buy from you</SmallTitle>
              <P size={15}>
                Put the QR code by the register. Anyone who orders through it is your customer, at 0%
                commission, for good.
              </P>
              <ButtonLink full to={paths.shop(work.slug, "links")}>
                Get my QR code
              </ButtonLink>
            </Stack>
          </Lined>
          <Lined>
            <Stack gap={12}>
              <SmallTitle as="h2">Try it yourself</SmallTitle>
              <P size={15}>Place a test order. No card is charged, and you see each step from both sides.</P>
              {t.testOrder ? (
                <ButtonLink look="second" full to={paths.shop(work.slug, "test-order")}>
                  Go on with your test order
                </ButtonLink>
              ) : (
                <PlaceTest shop={work.slug} />
              )}
            </Stack>
          </Lined>
        </>
      ) : null}
    </Stack>
  );
}

/** "Closed early today": everybody on the shift can say it (roasters 8.16). */
export const OtherHours = ({ work }: { readonly work: Work }) =>
  !work.can.staff || hasEnded(work.state) ? null : (
    <ButtonLink look="second" small to={paths.shop(work.slug, "days/other", { day: work.today })}>
      Other hours today
    </ButtonLink>
  );
export const PauseButton = ({ work }: { readonly work: Work }) =>
  work.state.is === "open" && work.can.manager ? (
    <ButtonLink look="second" small to={paths.shop(work.slug, "pause")}>
      Pause new orders
    </ButtonLink>
  ) : null;
