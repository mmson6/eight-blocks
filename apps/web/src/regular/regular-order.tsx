"use client";

import {
  type AnswerOf,
  keepTurn,
  type listCards,
  pauseRegular,
  payRegularWith,
  type RegularOrderPage,
  resumeRegular,
  skipTurn,
  stopRegular,
} from "@eightblocks/contracts";
import {
  Button,
  ButtonLink,
  Choices,
  Inline,
  Line,
  Lines,
  Muted,
  Note,
  P,
  Sheet,
  Stack,
  Text,
  ToolTitle,
} from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";
import type { CardSettings } from "../checkout/card-fields";
import { useNewCard } from "../checkout/new-card";
import { paths } from "../paths";

type Card = AnswerOf<typeof listCards>["cards"][number];
type Turn = RegularOrderPage["turns"][number];
export type LookAt = "skip" | "card" | "pause" | "stop";

const TOO_LATE = "Orders for this roast have closed, so this one is on its way to you. Load the page again.";
const nameOf = (c: { readonly brand: string; readonly last4: string }): string =>
  `${w.sentence(c.brand)} ending ${c.last4}`;

/** One regular order (Web 12.7): the next days, the card, and every way to change or end it. No call, no email. */
export function RegularOrder({
  order: o,
  title,
  cards,
  payment,
  look,
}: {
  readonly order: RegularOrderPage;
  readonly title: string;
  readonly cards: readonly Card[];
  readonly payment: CardSettings;
  /** What an email points at. */
  readonly look: LookAt | null;
}) {
  const router = useRouter();
  const { busy, wrong, run } = useCall();
  const [sheet, setSheet] = useState<LookAt | null>(look);
  const [pressed, setPressed] = useState("");
  const { today, timeZone: zone, id } = o;
  const shop = w.shortShop(o.coffee.shop.name);
  const next = w.comesNext(o);
  const toCoffee = paths.coffee(o.coffee.market, o.coffee.shop.slug, o.coffee.slug);
  const until = (t: Turn) => (t.changeUntil ? w.until(t.changeUntil, zone, today) : null);

  const close = () => {
    setSheet(null);
    // Going back, or loading it again, does not open it once more.
    if (look) router.replace(paths.regular(id), { scroll: false });
  };
  const act = (work: () => Promise<unknown>, what = "") => {
    setPressed(what);
    void run(
      async () => {
        await work();
        close();
        router.refresh();
      },
      (error) => (error.code === "too_late" ? TOO_LATE : null),
    );
  };
  const skip = (t: Turn) => act(() => askApi(skipTurn, { params: { id, day: t.day } }), t.day);

  return (
    <Stack gap={[24, 30]}>
      <Stack gap={6}>
        <ToolTitle>{title}</ToolTitle>
        <Muted as="p">
          <Inline to={toCoffee}>{o.coffee.name}</Inline>, {w.count(o.quantity, "bag")} of {o.size},{" "}
          {w.grind(o.grind)}, {o.coffee.shop.name}
        </Muted>
      </Stack>

      <HowItStands order={o} shop={shop}>
        {o.paused?.because === "customer" || w.isBack(o, shop) ? (
          <Button
            look="second"
            small
            busy={busy && pressed === "on"}
            onClick={() => act(() => askApi(resumeRegular, { params: { id } }), "on")}
          >
            Turn it on now
          </Button>
        ) : o.paused?.because === "card" ? (
          <Button look="second" small onClick={() => setSheet("card")}>
            Use another card
          </Button>
        ) : o.notNow === "gone" && o.state !== "stopped" ? (
          <ButtonLink look="second" small to={paths.regular(id, "change")}>
            Pick another coffee
          </ButtonLink>
        ) : o.notNow === "way_gone" && o.state !== "stopped" ? (
          <ButtonLink look="second" small to={paths.regular(id, "change")}>
            {w.wayIsOver(shop, o.get).button}
          </ButtonLink>
        ) : null}
      </HowItStands>

      {o.turns.length > 0 ? (
        <Lines label="The next ones">
          {o.turns.map((t) => (
            <Line
              key={t.day}
              title={w.day(t.on, today)}
              sub={
                t.state === "skipped" ? (
                  "Skipped"
                ) : w.isAwayOn(o, t) ? (
                  "They are away"
                ) : t.state === "card_failed" ? (
                  <span className="t--error">
                    {nameOf(o.card)} did not work. Use another one until {until(t)}
                  </span>
                ) : (
                  (w.onlyIf(o, t) ?? (until(t) ? `Change until ${until(t)}` : undefined))
                )
              }
            >
              {t.state === "skipped" ? (
                <Button
                  look="second"
                  small
                  busy={busy && pressed === t.day}
                  aria-label={`Undo, take ${w.day(t.on, today)} after all`}
                  onClick={() => act(() => askApi(keepTurn, { params: { id, day: t.day } }), t.day)}
                >
                  Undo
                </Button>
              ) : w.isAwayOn(o, t) ? null : (
                <Button
                  look="second"
                  small
                  busy={busy && pressed === t.day}
                  aria-label={`Skip ${w.day(t.on, today)}`}
                  onClick={() => skip(t)}
                >
                  Skip
                </Button>
              )}
            </Line>
          ))}
        </Lines>
      ) : null}

      {o.state === "stopped" ? null : (
        <Lines label="Paying and getting it">
          <Line
            title={nameOf(o.card)}
            sub={
              next?.changeUntil
                ? `Next charge: ${next.totalCents === null ? `${w.usd(o.eachCents)} plus tax` : w.usd(next.totalCents)}, ${until(next)}`
                : `${w.usd(o.eachCents)} plus tax each time`
            }
          >
            <Button look="second" small onClick={() => setSheet("card")}>
              Use another
            </Button>
          </Line>
          <Line
            title={
              o.get === "pickup"
                ? `Pick it up at ${o.coffee.shop.name}`
                : `To ${[o.address?.street, o.address?.unit].filter(Boolean).join(", ")}`
            }
            sub={w.eachTimeIs(o)}
          >
            <ButtonLink look="second" small to={paths.regular(id, "change")} label="Change how you get it">
              Change
            </ButtonLink>
          </Line>
        </Lines>
      )}
      {sheet === null ? <Wrong>{wrong}</Wrong> : null}

      {o.state === "stopped" ? (
        <div>
          <ButtonLink look="second" to={toCoffee}>
            See the coffee
          </ButtonLink>
        </div>
      ) : (
        <Stack gap={10}>
          <ButtonLink look="second" full to={paths.regular(id, "change")}>
            Change coffee, grind, or how often
          </ButtonLink>
          {o.state === "active" ? (
            <Button look="second" full onClick={() => setSheet("pause")}>
              Pause it
            </Button>
          ) : null}
          <Button look="danger" full onClick={() => setSheet("stop")}>
            Stop it
          </Button>
          <Muted as="p" size={15}>
            Stopping takes one more tap. No call, no email.
          </Muted>
        </Stack>
      )}
      {o.onItsWay ? (
        <Text as="p">
          An order of it is on its way to you: <Inline to={paths.order(o.onItsWay)}>{o.onItsWay}</Inline>
        </Text>
      ) : null}

      {sheet === "skip" && next ? (
        <Sheet title={`Skip ${w.day(next.on, today)}?`} onClose={close}>
          <P>
            Nothing is charged for this roast.{" "}
            {next.totalCents === null ? "" : `Your bank lets the ${w.usd(next.totalCents)} go. `}
            The one after it comes as planned.
          </P>
          <Wrong>{wrong}</Wrong>
          <Stack gap={10}>
            <Button full busy={busy} onClick={() => skip(next)}>
              Skip it
            </Button>
            <Button full look="second" onClick={close}>
              Keep it
            </Button>
          </Stack>
        </Sheet>
      ) : null}
      {sheet === "pause" && o.state === "active" ? (
        <PauseSheet
          order={o}
          busy={busy}
          wrong={wrong}
          onClose={close}
          onPause={(weeks) => act(() => askApi(pauseRegular, { params: { id }, body: { weeks } }))}
        />
      ) : null}
      {sheet === "stop" && o.state !== "stopped" ? (
        <Sheet title="Stop it for good?" onClose={close}>
          <P>
            Nothing more is charged after this.
            {next?.totalCents ? ` Your bank lets the ${w.usd(next.totalCents)} go.` : ""}
            {o.onItsWay ? ` Your order ${o.onItsWay} still comes.` : ""}
          </P>
          <Wrong>{wrong}</Wrong>
          <Stack gap={10}>
            <Button
              full
              look="danger"
              busy={busy}
              onClick={() => act(() => askApi(stopRegular, { params: { id } }))}
            >
              Stop it
            </Button>
            <Button full look="second" onClick={close}>
              Keep it
            </Button>
          </Stack>
        </Sheet>
      ) : null}
      {sheet === "card" && o.state !== "stopped" ? (
        <CardSheet
          order={o}
          cards={cards}
          payment={payment}
          failed={next?.state === "card_failed" || o.paused?.because === "card"}
          onClose={close}
        />
      ) : null}
    </Stack>
  );
}

/** Why nothing comes now, if nothing does. */
function HowItStands({
  order: o,
  shop,
  children,
}: {
  readonly order: RegularOrderPage;
  readonly shop: string;
  readonly children: React.ReactNode;
}) {
  const until = o.paused?.until ? w.day(o.paused.until, o.today) : null;
  const yours = w.stillComes(o);
  const back = w.isBack(o, shop);
  const way = w.wayIsOver(shop, o.get, yours);
  const says: readonly [string, string] | null =
    o.state === "stopped"
      ? ["It has stopped", w.stoppedSays(shop, o, "You can start it again on the page of the coffee.")]
      : o.paused?.because === "customer"
        ? until
          ? [`Paused until ${until}`, "Nothing is charged before that. We write to you when it goes on."]
          : ["Paused until you turn it on", "Nothing is charged before that."]
        : o.paused?.because === "card"
          ? [
              "It waits for a card that works",
              "No card worked three times in a row, so we do not try again until you pick one.",
            ]
          : back
            ? back
            : o.notNow === "gone"
              ? [
                  `${shop} does not have this coffee anymore`,
                  `${yours}Nothing is charged${yours ? " after that" : ""}. Pick another one, and it goes on.`,
                ]
              : o.notNow === "way_gone"
                ? [way.title, way.text]
                : o.notNow === "sold_out"
                  ? ["Sold out right now", w.soldOutSays(shop, yours)]
                  : o.notNow === "shop_away"
                    ? [w.awaySays(shop, o), "When they are back, it goes on by itself."]
                    : o.lastDay
                      ? w.sellsUntil(shop, o.lastDay, o.today)
                      : null;
  if (!says) return null;
  return (
    <Note kind="look" title={says[0]} live={false}>
      <span>{says[1]}</span>
      {children ? <div style={{ paddingTop: 8 }}>{children}</div> : null}
    </Note>
  );
}

function PauseSheet({
  order: o,
  busy,
  wrong,
  onClose,
  onPause,
}: {
  readonly order: RegularOrderPage;
  readonly busy: boolean;
  readonly wrong: string;
  readonly onClose: () => void;
  readonly onPause: (weeks: 4 | 8 | null) => void;
}) {
  const [pick, setPick] = useState("4");
  const names = { 4: "Four weeks", 8: "Eight weeks" } as const;
  return (
    <Sheet title="Pause it" onClose={onClose}>
      <Choices
        name="pause"
        legend="For how long"
        hideLegend
        value={pick}
        onChange={setPick}
        options={[
          ...o.pauses.map((p) => ({
            value: String(p.weeks),
            title: names[p.weeks],
            detail: `Goes on with the roast on ${w.day(p.until, o.today)}`,
          })),
          { value: "open", title: "Until I turn it on", detail: "Nothing happens before you say so" },
        ]}
      />
      <Wrong>{wrong}</Wrong>
      <Stack gap={10}>
        <Button
          full
          busy={busy}
          onClick={() => onPause(o.pauses.find((p) => String(p.weeks) === pick)?.weeks ?? null)}
        >
          Pause it
        </Button>
        <Muted size={14}>We write to you a few days before it goes on.</Muted>
      </Stack>
    </Sheet>
  );
}

const ANOTHER = "another";
/** "Use another": one of the cards they keep, or a new one. If its time has come, the bank is asked at once. */
function CardSheet({
  order: o,
  cards,
  payment,
  failed,
  onClose,
}: {
  readonly order: RegularOrderPage;
  readonly cards: readonly Card[];
  readonly payment: CardSettings;
  readonly failed: boolean;
  readonly onClose: () => void;
}) {
  const router = useRouter();
  const { busy, wrong, setWrong, run } = useCall();
  // The one they use stands there only when it said no: perhaps there is enough on it now.
  const kept = cards.filter((c) => failed || c.id !== o.card.id);
  const [pick, setPick] = useState(kept.find((c) => c.id !== o.card.id)?.id ?? ANOTHER);
  const fresh = useNewCard(payment);
  const save = () =>
    void run(
      async (key) => {
        let cardId = pick;
        if (pick === ANOTHER) {
          const made = await fresh.keep(key);
          if ("wrong" in made) return setWrong(made.wrong);
          cardId = made.id;
        }
        const { bank } = await askApi(payRegularWith, { params: { id: o.id }, body: { cardId } });
        router.refresh();
        if (bank === "card_failed") return setWrong("Your bank said no to this card, too. Try another one.");
        onClose();
      },
      (error) => (error.code === "too_late" ? TOO_LATE : null),
    );
  return (
    <Sheet title="Use another card" onClose={onClose}>
      {kept.length > 0 ? (
        <Choices
          name="card"
          legend="Card"
          hideLegend
          value={pick}
          onChange={setPick}
          options={[
            ...kept.map((c) => ({
              value: c.id,
              title: nameOf(c),
              ...(c.id === o.card.id ? { detail: "Try it once more" } : {}),
            })),
            { value: ANOTHER, title: "Another card" },
          ]}
        />
      ) : null}
      {pick === ANOTHER ? fresh.fields : null}
      <Wrong>{wrong}</Wrong>
      <Stack gap={10}>
        <Button full busy={busy} onClick={save}>
          Use this card
        </Button>
        <Muted size={14}>
          From now on we charge this card {w.everyWeeks(o.everyWeeks)}, when orders for the roast close.
          Stripe keeps it, we never see the full number.
        </Muted>
      </Stack>
    </Sheet>
  );
}
