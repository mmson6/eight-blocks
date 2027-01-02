"use client";

import {
  answerHere,
  answerItsMe,
  getPulse,
  handOverMany,
  markReady,
  type Pulse,
  undoHandOver,
  type Waiting,
} from "@eightblocks/contracts";
import { ITS_ME_MINUTES, isHeld, OPENS_IN_MINUTES, placeOf, UNDO_MINUTES } from "@eightblocks/core/live";
import {
  Button,
  ButtonLink,
  Figure,
  Icon,
  Line,
  Lines,
  Muted,
  Note,
  P,
  Panel,
  Row,
  Stack,
  Text,
  Title,
} from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";
import { paths } from "../paths";
import { CodeForAll } from "./hand-over";
import { SetAsideNow } from "./shelf-buttons";
import { canSound, playBell, useSound } from "./sound";

const EVERY_MS = 5_000;
const BELL_MS = 4_000;
/** So long a tap on the wrong name can be taken back here. The server allows ten minutes. */
const UNDO_MS = UNDO_MINUTES * 60_000;

interface Handed {
  readonly name: string;
  readonly numbers: readonly string[];
  readonly at: number;
}

/**
 * Whoever stands at the counter or at a closed door, bags that somebody has just bought, and "Is it you?" (Web 7.1, roasters 2.2, 2.14, 3.23).
 * A shop without a tablet hears the bell here, as long as this page is open in a browser.
 */
export function AtCounter({
  shop,
  first,
  needsCode,
  timeZone,
}: {
  readonly shop: string;
  /** As the page found it. Nothing may jump under a finger a moment later. */
  readonly first: Pulse;
  readonly needsCode: boolean;
  readonly timeZone: string;
}) {
  const router = useRouter();
  const [now, setNow] = useState<Pulse>(first);
  const [handed, setHanded] = useState<Handed | null>(null);
  const stamp = useRef(first.stamp);
  const { awake, wake } = useSound(true);

  const ask = useCallback(async () => {
    const p = await askApi(getPulse, {
      params: { shop },
      body: { browser: { canRing: canSound() } },
    }).catch(() => null);
    if (!p) return;
    setNow(p);
    // Something else has changed too: the rest of the page follows.
    if (stamp.current !== p.stamp) router.refresh();
    stamp.current = p.stamp;
  }, [shop, router]);

  // Also behind other windows: that is where this page is most of the day.
  useEffect(() => {
    void ask();
    const timer = window.setInterval(() => void ask(), EVERY_MS);
    return () => window.clearInterval(timer);
  }, [ask]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: the server hears at once that this page can ring from now on
  useEffect(() => void ask(), [awake]);

  const rings = !now.tabletRings && now.here.some((h) => !h.seen && h.opensAt === null);
  useEffect(() => {
    if (!rings) return;
    playBell();
    const timer = window.setInterval(playBell, BELL_MS);
    return () => window.clearInterval(timer);
  }, [rings]);

  useEffect(() => {
    if (!handed) return;
    const timer = window.setTimeout(() => setHanded(null), UNDO_MS);
    return () => window.clearTimeout(timer);
  }, [handed]);

  const quiet = now.here.length + now.toSetAside.length === 0 && !now.itsMe && !handed;
  if (quiet && (awake || now.tabletRings || !now.isOpen)) return null;
  return (
    <Stack gap={16} as="section" aria-label="At the counter">
      {now.itsMe ? <IsItYou ask={now.itsMe} done={ask} /> : null}
      <div role="status" className="stack" style={{ gap: 16 }}>
        {now.here.map((h) => (
          <Here
            key={h.id}
            shop={shop}
            here={h}
            needsCode={needsCode}
            timeZone={timeZone}
            today={now.today}
            done={ask}
            onHanded={(numbers) => {
              setHanded({ name: h.name, numbers, at: Date.now() });
              void ask();
              router.refresh();
            }}
          />
        ))}
        {handed ? (
          <HandedOver
            shop={shop}
            handed={handed}
            undone={() => {
              setHanded(null);
              void ask();
              router.refresh();
            }}
          />
        ) : null}
      </div>
      {now.toSetAside.length > 0 ? (
        <SetAside shop={shop} bags={now.toSetAside} timeZone={timeZone} today={now.today} done={ask} />
      ) : null}
      {awake || now.tabletRings || !now.isOpen ? null : (
        <Row gap={14} wrap>
          <Button look="second" small onClick={wake}>
            <Icon name="alert" size={18} />
            Click here, so that it can ring
          </Button>
          <Muted size={14}>A browser makes a sound only after a click. Once every morning is enough.</Muted>
        </Row>
      )}
    </Stack>
  );
}

const coffeesOf = (h: Waiting): readonly { readonly key: string; readonly words: string }[] =>
  h.orders.flatMap((o) =>
    o.coffees.map((c, i) => ({
      key: `${o.number} ${i}`,
      words: `${c.quantity > 1 ? `${c.quantity} × ` : ""}${c.name}, ${c.size}, ${w.grind(c.grind)}`,
    })),
  );

function Here({
  shop,
  here: h,
  needsCode,
  timeZone,
  today,
  done,
  onHanded,
}: {
  readonly shop: string;
  readonly here: Waiting;
  readonly needsCode: boolean;
  readonly timeZone: string;
  readonly today: string;
  readonly done: () => Promise<void>;
  readonly onHanded: (numbers: readonly string[]) => void;
}) {
  const { busy, wrong, run } = useCall();
  const first = h.name.split(" ")[0] ?? h.name;
  const good = h.orders.filter((o) => !isHeld(o.state));
  const stopped = h.orders.filter((o) => isHeld(o.state));
  /** Bought a moment ago, and it has no name on it yet. */
  const isLoose = (o: Waiting["orders"][number]) => placeOf(o.state).is === "from_the_shelf";
  /** With two coffees only one can be stopped. */
  const part = good.flatMap((o) => o.staysHere);
  const order = (n: string) => paths.shop(shop, `orders/${n}`);
  const say = (answer: "one_minute" | "not_here" | "opens_soon") =>
    run(async () => {
      await askApi(answerHere, { params: { shop, id: h.id }, body: { answer } });
      await done();
    });
  const [asksForCode, setAsksForCode] = useState(false);
  const give = (code: string | null = null) =>
    run(
      async () => {
        const numbers = good.map((o) => o.number);
        await askApi(handOverMany, {
          params: { shop },
          body: { numbers, proof: code ? "code" : "name", code, idSeen: needsCode && !code },
        });
        onHanded(numbers);
      },
      (error) =>
        error.code === "too_late"
          ? "This order cannot be handed over now. Open it to see why."
          : error.code === "code_wrong"
            ? "That is not the code for any of these orders. Please ask them to show it again."
            : null,
    );
  const door = h.kind === "door";
  return (
    <Panel as="article">
      <Stack gap={14}>
        <Stack gap={2}>
          <Text strong tone="accent" size={14}>
            {door
              ? `${first} pressed “The shop is closed”`
              : `${h.kind === "not_found" ? "Still here" : "Here"} since ${w.time(h.since, timeZone)}`}
          </Text>
          {door ? (
            <Title as="p">{first} stands at your door.</Title>
          ) : (
            <Figure size={[34, 44]}>{h.name}</Figure>
          )}
          {door ? (
            <P>Your hours say that you are open now.</P>
          ) : (
            coffeesOf(h).map((c) => (
              <Text key={c.key} as="p" size={17}>
                {c.words}
              </Text>
            ))
          )}
          {!door && h.orders.some(isLoose) ? (
            <P>
              {h.orders.every(isLoose) ? "It stands" : "One of them stands"} with the bags that anybody can
              buy.
            </P>
          ) : null}
          {h.kind === "not_found" ? <P>Nobody has found the bag so far.</P> : null}
        </Stack>
        {stopped.length > 0 ? (
          <Note kind="bad" live={false} title="Do not hand this one over">
            <span>
              {w.list(stopped.flatMap((o) => o.staysHere))}{" "}
              {stopped.flatMap((o) => o.staysHere).length === 1 ? "is" : "are"} from a batch that is stopped.
            </span>
          </Note>
        ) : null}
        {part.length > 0 ? (
          <Note
            kind="bad"
            live={false}
            title={`The ${w.list(part.map(w.shortCoffee))} ${part.length === 1 ? "stays" : "stay"} here`}
          >
            <span>
              {part.length === 1 ? "Its" : "Their"} roast was stopped. Give {first} only what stands above.
            </span>
          </Note>
        ) : null}
        <Wrong>{asksForCode ? "" : wrong}</Wrong>
        {asksForCode ? (
          <CodeForAll
            orders={good.length}
            first={first}
            busy={busy}
            wrong={wrong}
            give={(code) => void give(code)}
            onClose={() => setAsksForCode(false)}
          />
        ) : null}
        {door ? (
          <Row gap={10} wrap>
            <Button busy={busy} onClick={() => say("opens_soon")}>
              We open in {OPENS_IN_MINUTES} minutes
            </Button>
            <ButtonLink look="second" to={paths.shop(shop, "days/other", { day: today })}>
              Closed today, or later
            </ButtonLink>
            {h.orders[0] ? (
              <ButtonLink look="second" to={paths.shop(shop, `orders/${h.orders[0].number}/message`)}>
                We are open. Write to {first}
              </ButtonLink>
            ) : null}
          </Row>
        ) : (
          <Row gap={10} wrap>
            {good.length === 0 ? null : needsCode && good.length === 1 ? (
              <ButtonLink to={order(good[0]?.number ?? "")}>Hand over</ButtonLink>
            ) : (
              <Button busy={busy} onClick={() => (needsCode ? setAsksForCode(true) : void give())}>
                Hand over
                {good.length > 2 ? ` all ${w.numberWord(good.length)}` : good.length === 2 ? " both" : ""}
              </Button>
            )}
            {h.kind === "not_found" && h.orders[0] ? (
              <ButtonLink look="second" to={order(h.orders[0].number)}>
                Look at the order
              </ButtonLink>
            ) : null}
            {h.seen ? null : (
              <Button look="second" busy={busy} onClick={() => say("one_minute")}>
                One minute
              </Button>
            )}
            <Button look="second" busy={busy} onClick={() => say("not_here")}>
              Nobody is here
            </Button>
          </Row>
        )}
        {h.seen && !door ? <Muted size={14}>{first} reads: “They saw it. One minute.”</Muted> : null}
        {door && h.opensAt ? (
          <Muted size={14}>
            {first} reads that you open at {w.time(h.opensAt, timeZone)}.
          </Muted>
        ) : null}
      </Stack>
    </Panel>
  );
}

function HandedOver({
  shop,
  handed: h,
  undone,
}: {
  readonly shop: string;
  readonly handed: Handed;
  readonly undone: () => void;
}) {
  const { busy, wrong, run } = useCall();
  return (
    <Note title={`Handed over to ${h.name}`} icon="check">
      <div className="note__act">
        <Button
          look="second"
          small
          busy={busy}
          onClick={() =>
            run(async () => {
              for (const number of h.numbers) await askApi(undoHandOver, { params: { shop, number } });
              undone();
            })
          }
        >
          Undo, wrong person
        </Button>
      </div>
      <Wrong>{wrong}</Wrong>
    </Note>
  );
}

function SetAside({
  shop,
  bags,
  timeZone,
  today,
  done,
}: {
  readonly shop: string;
  readonly bags: Pulse["toSetAside"];
  readonly timeZone: string;
  readonly today: string;
  readonly done: () => Promise<void>;
}) {
  const router = useRouter();
  const { busy, wrong, run } = useCall();
  return (
    <Stack gap={4}>
      <Title>{bags.length === 1 ? "A ready bag was sold" : "Ready bags were sold"}</Title>
      <Lines label="Set these aside now">
        {bags.map((b) => (
          <Line
            key={b.number}
            title={b.name}
            sub={`${b.coffees}. ${b.keep ? w.keepSays(b.keep.until, b.keep.bags.length, today) : `Set it aside by ${w.dayAndTime(b.by, timeZone, today)}`}`}
            to={paths.shop(shop, `orders/${b.number}`)}
          >
            {b.keep ? (
              <SetAsideNow shop={shop} name={b.name} bags={b.keep.bags} done={done} />
            ) : (
              <Button
                small
                busy={busy}
                aria-label={`On the shelf, ${b.name}`}
                onClick={() =>
                  run(async () => {
                    await askApi(markReady, { params: { shop }, body: { numbers: [b.number] } });
                    await done();
                    router.refresh();
                  })
                }
              >
                On the shelf
              </Button>
            )}
          </Line>
        ))}
      </Lines>
      <Wrong>{wrong}</Wrong>
    </Stack>
  );
}

/** Somebody has said "It is me" on the tablet of the shop. */
function IsItYou({
  ask,
  done,
}: {
  readonly ask: NonNullable<Pulse["itsMe"]>;
  readonly done: () => Promise<void>;
}) {
  const { busy, wrong, run } = useCall();
  const answer = (isMe: boolean) =>
    run(async () => {
      await askApi(answerItsMe, { params: { id: ask.id }, body: { isMe } });
      await done();
    });
  return (
    <Note kind="look" title={`Is it you, at “${ask.device}”?`}>
      <span>
        Somebody there says that it is you. With your yes it shows what you may see, for{" "}
        {w.minutesLong(ITS_ME_MINUTES)}.
      </span>
      <div className="note__act">
        <Row gap={10} wrap>
          <Button small busy={busy} onClick={() => answer(true)}>
            Yes, it is me
          </Button>
          <Button look="second" small busy={busy} onClick={() => answer(false)}>
            No
          </Button>
        </Row>
      </div>
      <Wrong>{wrong}</Wrong>
    </Note>
  );
}
