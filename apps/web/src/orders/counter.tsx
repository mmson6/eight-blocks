"use client";

import {
  type FriendPickup,
  friendSays,
  getFriendPickup,
  type Here,
  lookAtHere,
  nameForCounter,
  type Order,
  sayGotIt,
  sayHere,
  undoGotIt,
} from "@eightblocks/contracts";
import {
  Button,
  ButtonLink,
  Field,
  Icon,
  IconButton,
  Muted,
  Note,
  P,
  Row,
  Stack,
  Text,
  ToolTitle,
} from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { type FormEvent, type ReactNode, useEffect, useRef, useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";
import { LogoPicture } from "../frames/logo";
import { paths } from "../paths";
import { directionsTo } from "./order-words";

/** So often the page asks how it stands in the shop. */
const EVERY = 4_000;

/** Asks again and again while somebody looks at the page. */
function useHere<First extends Here | null>(first: First, look: () => Promise<Here>) {
  const [here, setHere] = useState<Here | First>(first);
  const asks = useRef(look);
  asks.current = look;
  const isOver = here?.state === "done";
  useEffect(() => {
    if (isOver) return;
    const ask = async () => {
      if (document.visibilityState !== "visible") return;
      // Without a signal the page stays as it is. The name on it is all that the counter needs.
      const now = await asks.current().catch(() => null);
      if (now) setHere(now);
    };
    const timer = window.setInterval(ask, EVERY);
    document.addEventListener("visibilitychange", ask);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", ask);
    };
  }, [isOver]);
  return [here, setHere] as const;
}

interface Bag {
  readonly name: string;
  readonly detail: string;
}

/** What somebody holds up at the counter: one sentence, the name as large as it goes, and what is in the bag (App C.3 to C.6, C.11). */
function Counter({
  here,
  about,
  own,
  bags,
  below,
  close,
  children,
}: {
  readonly here: Here;
  readonly about: w.CounterAbout;
  /** As they write their name themselves, in other letters. */
  readonly own: string | null;
  readonly bags: readonly Bag[];
  readonly below: ReactNode;
  readonly close?: string | undefined;
  readonly children: (words: w.CounterWords) => ReactNode;
}) {
  const words = w.counterWords(here, about);
  return (
    <main id="main" className="code-page counter-page">
      <Row between align="top" gap={12}>
        <div role="status">
          <Stack gap={4}>
            <Row gap={10}>
              {words.sign === "seen" ? (
                <span className="counter-page__tick" aria-hidden="true">
                  <Icon name="check" size={18} />
                </span>
              ) : null}
              <ToolTitle>{words.title}</ToolTitle>
            </Row>
            <P size={17}>{words.line}</P>
          </Stack>
        </div>
        {close ? <IconButton icon="x" label="Close" to={close} /> : null}
      </Row>
      <div className="counter-page__middle">
        <Stack gap={8}>
          <span className="counter-page__name">{about.name}</span>
          {own ? <Text size={28}>{own}</Text> : null}
        </Stack>
      </div>
      <div className="counter-page__bags">
        <Stack gap={10}>
          {bags.length > 1 ? (
            <Text as="p" strong size={20}>
              {w.count(bags.length, "coffee")}
            </Text>
          ) : null}
          {bags.map((b) => (
            <Stack key={`${b.name} ${b.detail}`} gap={0}>
              <Text strong size={17}>
                {b.name}
              </Text>
              <Muted size={15}>{b.detail}</Muted>
            </Stack>
          ))}
          {below}
        </Stack>
      </div>
      <Stack gap={10}>{children(words)}</Stack>
    </main>
  );
}

/** What goes home with them. A bag of a stopped roast stays in the shop. */
const bagsOf = (orders: readonly Order[]): Bag[] =>
  orders.flatMap((o) =>
    o.items
      .filter((i) => !i.stopped)
      .map((i) => ({ name: `${i.quantity} ${i.name}`, detail: `${i.size}, ${w.grind(i.grind)}` })),
  );

/** “I am here” on the page of an order: it rings in the shop, and the page for the counter opens. */
export function ImHere({
  number,
  look = "main",
}: {
  readonly number: string;
  readonly look?: "main" | "second";
}) {
  const router = useRouter();
  const { busy, wrong, run } = useCall();
  return (
    <>
      <Button
        className="grow-phone"
        look={look}
        busy={busy}
        onClick={() =>
          run(async () => {
            await askApi(sayHere, { params: { number }, body: { what: "counter" } });
            router.push(paths.order(number, "counter"));
          })
        }
      >
        I am here
      </Button>
      <Wrong>{wrong}</Wrong>
    </>
  );
}

/** They stand at a closed door and have told the shop. Somebody may be on the way to open it (roasters 2.14). */
export function AtTheDoor({ order: o }: { readonly order: Order }) {
  const [here] = useHere(null, () => askApi(lookAtHere, { params: { number: o.number } }));
  return (
    <div role="status">
      {here?.state === "opens_soon" ? (
        <Note title={`${w.shortShop(o.shop.name)} opens in a moment`} live={false}>
          <span>
            {here.opensAt ? `At ${w.time(here.opensAt, o.shop.timeZone)}. ` : ""}Somebody is on the way to the
            door.
          </span>
        </Note>
      ) : null}
    </div>
  );
}

/** The page for the counter, for whoever ordered. */
export function OrderCounter({
  order: o,
  others,
  first,
}: {
  readonly order: Order;
  /** Other bags of the same person on the same shelf. */
  readonly others: readonly Order[];
  readonly first: Here;
}) {
  const router = useRouter();
  const params = { number: o.number };
  const [here, setHere] = useHere(first, () => askApi(lookAtHere, { params }));
  const [tookIt, setTookIt] = useState(false);
  const { busy, wrong, run } = useCall();
  const orders = [o, ...others];
  const name = o.pickup?.name ?? "";
  const letters = o.counterName !== null;
  const about: w.CounterAbout = {
    shop: o.shop.name,
    note: o.shop.pickupNote,
    name: o.counterName?.says ?? name,
    inOtherLetters: letters && o.counterName?.says !== null,
    timeZone: o.shop.timeZone,
    today: o.today,
  };
  const say = (what: "counter" | "not_found" | "not_yet") =>
    run(async () => setHere(await askApi(sayHere, { params, body: { what } })));
  return (
    <Counter
      here={here}
      about={about}
      own={o.counterName?.says ? name : null}
      bags={bagsOf(orders)}
      close={paths.order(o.number)}
      below={
        <Row between gap={12}>
          <Muted size={15}>
            {o.isTest ? "A test order" : "Paid"}. {orders.map((x) => x.number).join(", ")}
          </Muted>
          {o.pickup ? <Muted size={15}>Code {o.pickup.code}</Muted> : null}
        </Row>
      }
    >
      {(words) => (
        <>
          <Wrong>{wrong}</Wrong>
          {o.counterName?.says === null ? <ReadableName order={o} /> : null}
          {words.mayRing ? (
            <Button full busy={busy} onClick={() => say("counter")}>
              I am here
            </Button>
          ) : null}
          {words.mayTake ? (
            <Button
              full
              look={words.mayRing ? "second" : "main"}
              busy={busy}
              onClick={() =>
                run(async () => {
                  await askApi(sayGotIt, { params });
                  setTookIt(true);
                  setHere({ ...here, state: "done" });
                })
              }
            >
              I have my coffee
            </Button>
          ) : null}
          {words.mayRingAgain ? (
            <Button full look="second" busy={busy} onClick={() => say("not_found")}>
              They cannot find it
            </Button>
          ) : null}
          {words.mayTakeBack ? (
            <Button full look="second" busy={busy} onClick={() => say("not_yet")}>
              I am not there yet
            </Button>
          ) : null}
          {here.state === "done" ? (
            <>
              <ButtonLink full to={paths.order(o.number)}>
                Back to my order
              </ButtonLink>
              {tookIt ? (
                <Button
                  full
                  look="second"
                  busy={busy}
                  onClick={() =>
                    run(async () => {
                      await askApi(undoGotIt, { params });
                      setTookIt(false);
                      setHere(await askApi(lookAtHere, { params }));
                      router.refresh();
                    })
                  }
                >
                  That was a mistake
                </Button>
              ) : null}
            </>
          ) : null}
        </>
      )}
    </Counter>
  );
}

/** Their name is in letters that nobody at the counter may be able to call out (App C.13). Asked once, and kept for the next orders. */
export function ReadableName({ order: o }: { readonly order: Order }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const { busy, wrong, setWrong, run } = useCall();
  const save = (event: FormEvent) => {
    event.preventDefault();
    if (!name.trim()) return setWrong("Type your name in letters from A to Z.");
    void run(
      async () => {
        await askApi(nameForCounter, { params: { number: o.number }, body: { name: name.trim() } });
        router.refresh();
      },
      (error) => (error.code === "invalid_request" ? "Please use letters from A to Z." : null),
    );
  };
  return (
    <form onSubmit={save} noValidate className="stack" style={{ gap: 10 }}>
      <Field
        label="How may they call you out?"
        maxLength={60}
        help="Not everybody at the counter can read your name. This one stands on your bag, too."
        value={name}
        wrong={wrong}
        autoComplete="off"
        onChange={(e) => setName(e.target.value)}
      />
      <Button type="submit" full look="second" busy={busy}>
        Save
      </Button>
    </form>
  );
}

/** The shop has their coffee out of its hands, and they said so themselves: for ten minutes it can be taken back. */
export function UndoGotIt({ number }: { readonly number: string }) {
  const router = useRouter();
  const { busy, wrong, run } = useCall();
  return (
    <>
      <Button
        look="second"
        busy={busy}
        onClick={() =>
          run(async () => {
            await askApi(undoGotIt, { params: { number } });
            router.refresh();
          })
        }
      >
        I do not have it yet
      </Button>
      <Wrong>{wrong}</Wrong>
    </>
  );
}

type Pickup = NonNullable<FriendPickup["pickup"]>;

/** The page of a friend who picks it up (App C.8). Nothing about the money stands on it. */
export function FriendCounter({
  token,
  pickup: p,
  today,
}: {
  readonly token: string;
  readonly pickup: Pickup;
  readonly today: string;
}) {
  const params = { token };
  const router = useRouter();
  const [here, setHere] = useHere(p.here, async () => {
    const now = await askApi(getFriendPickup, { params });
    // Somebody has it, or the link has ended: another page.
    if (now.state !== "ready") router.refresh();
    return now.pickup?.here ?? p.here;
  });
  const { busy, wrong, run } = useCall();
  const about: w.CounterAbout = {
    shop: p.shop.name,
    note: p.shop.pickupNote,
    name: p.name,
    timeZone: p.shop.timeZone,
    today,
  };
  const say = (what: "counter" | "not_found" | "not_yet" | "door") =>
    run(async () => setHere(await askApi(friendSays, { params, body: { what } })));
  const lines = p.coffees.map((c) => ({
    name: `${c.quantity} ${c.name}`,
    detail: `${c.size}, ${w.grind(c.grind)}`,
  }));
  // Not at the counter yet: where it is, and until when.
  if (here.state === "quiet") {
    const open = w.openNext(p.shop.hours, here.now, p.shop.timeZone, p.shop.closedDays);
    const until = !open
      ? ""
      : open.now
        ? `Today until ${w.clock(open.closes)}.`
        : `Open ${w.when(open.day, today)}, ${w.clock(open.opens)} to ${w.clock(open.closes)}.`;
    return (
      <main id="main" className="code-page counter-page">
        <LogoPicture height={24} />
        <div className="counter-page__middle">
          <Stack gap={8}>
            <Muted size={20}>Pick up for</Muted>
            <span className="counter-page__name">{p.name}</span>
          </Stack>
          <Stack gap={4}>
            {lines.map((l) => (
              <Text key={l.name} as="p" strong size={18}>
                {l.name}, {l.detail}
              </Text>
            ))}
            <P size={17}>
              Paid. {p.shop.name}, {p.shop.address}. {until}{" "}
              {p.holdUntil && p.holdUntil >= today ? `It waits until ${w.day(p.holdUntil, today)}. ` : ""}
              {p.shop.pickupNote ? w.closeSentence(p.shop.pickupNote) : ""}
            </P>
            {w.singleDayLines(p.shop.otherDays, today).map((line) => (
              <Muted key={line} as="p">
                {line}
              </Muted>
            ))}
          </Stack>
        </div>
        <div className="counter-page__bags">
          <Row between gap={12}>
            <Text size={18}>Code</Text>
            <span className="counter-page__code">{p.code}</span>
          </Row>
        </div>
        <Stack gap={10}>
          <Wrong>{wrong}</Wrong>
          {here.isOpen ? (
            <Button full busy={busy} onClick={() => say("counter")}>
              I am here
            </Button>
          ) : null}
          <ButtonLink full outside look={here.isOpen ? "second" : "main"} to={directionsTo(p.shop)}>
            Directions
          </ButtonLink>
          {here.isOpen ? (
            <Button full look="second" busy={busy} onClick={() => say("door")}>
              The door is closed
            </Button>
          ) : null}
        </Stack>
      </main>
    );
  }
  return (
    <Counter
      here={here}
      about={about}
      own={null}
      bags={lines}
      below={
        <Row between gap={12}>
          <Muted size={15}>Paid</Muted>
          <Text size={20} strong>
            Code {p.code}
          </Text>
        </Row>
      }
    >
      {(words) => (
        <>
          <Wrong>{wrong}</Wrong>
          {words.mayRing ? (
            <Button full busy={busy} onClick={() => say("counter")}>
              I am here
            </Button>
          ) : null}
          {words.mayRingAgain ? (
            <Button full look="second" busy={busy} onClick={() => say("not_found")}>
              They cannot find it
            </Button>
          ) : null}
          {words.mayTakeBack ? (
            <Button full look="second" busy={busy} onClick={() => say("not_yet")}>
              I am not there yet
            </Button>
          ) : null}
        </>
      )}
    </Counter>
  );
}
