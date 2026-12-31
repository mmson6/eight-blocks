import {
  getRegularChoices,
  keepTurn,
  type RegularOrderPage,
  resumeRegular,
  skipTurn,
  stopRegular,
} from "@eightblocks/contracts";
import { ask } from "@eightblocks/phone/api/ask";
import { useAsk } from "@eightblocks/phone/api/query";
import { usePress } from "@eightblocks/phone/api/use-press";
import { Button } from "@eightblocks/phone/kit/button";
import { Thumb } from "@eightblocks/phone/kit/coffee";
import { Wrong } from "@eightblocks/phone/kit/field";
import { Loaded, TroubleCard } from "@eightblocks/phone/kit/loaded";
import { Page } from "@eightblocks/phone/kit/page";
import { Card, Row, Rows } from "@eightblocks/phone/kit/rows";
import { say } from "@eightblocks/phone/kit/say";
import { T } from "@eightblocks/phone/kit/text";
import { askUser } from "@eightblocks/phone/platform/dialog";
import { feel } from "@eightblocks/phone/platform/feel";
import * as w from "@eightblocks/words";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { cardName } from "../me/cards";
import { paths } from "../paths";
import { lateSays, renewRegulars, useRegular } from "./use-regular";
import { coffeeSays, howItStands, nextTurn, regularSays, turnSays } from "./words";

type Turn = RegularOrderPage["turns"][number];

/** One regular order (App 7.5 to 7.12): its next roasts, and every way to change or end it. No call, no email. */
export function RegularScreen() {
  const { id = "" } = useLocalSearchParams<{ id: string }>();
  const page = useRegular(id);
  const o = page.data;
  return (
    <Page
      title={o ? w.shortCoffee(o.coffee.name) : undefined}
      sub={o ? regularSays(o) : undefined}
      home={paths.regulars}
      onRefresh={page.refetch}
    >
      <Loaded
        of={page}
        gone={<TroubleCard trouble="gone" title="This regular order is not here." again={() => undefined} />}
      >
        {(order) => <Regular order={order} />}
      </Loaded>
    </Page>
  );
}

function Regular({ order: o }: { readonly order: RegularOrderPage }) {
  const router = useRouter();
  const { busy, wrong, run } = usePress();
  const [pressed, setPressed] = useState("");
  const { id, today } = o;
  const name = w.shortCoffee(o.coffee.name);
  const card = cardName(o.card);
  const stands = howItStands(o);
  const next = nextTurn(o);
  const failed = next?.state === "card_failed" ? next : null;

  const act = async (what: string, work: () => Promise<unknown>, says?: string): Promise<boolean> => {
    setPressed(what);
    const isDone = await run(async () => {
      await work();
      await renewRegulars();
    }, lateSays);
    if (!isDone) return false;
    feel.done();
    if (says) say(says);
    return true;
  };
  const skip = (t: Turn) =>
    void act(
      t.day,
      () => ask(skipTurn, { params: { id, day: t.day } }),
      `${w.longDay(t.on).split(", ")[1]} is skipped`,
    );
  const keep = (t: Turn) =>
    void act(
      t.day,
      () => ask(keepTurn, { params: { id, day: t.day } }),
      `${w.longDay(t.on).split(", ")[1]} comes after all`,
    );
  const resume = () =>
    void act("resume", () => ask(resumeRegular, { params: { id } }), "It goes on with the next roast");
  const stop = () =>
    askUser({
      title: `Stop ${name}?`,
      text: [
        "No more charges. You can start again any time.",
        next?.totalCents ? `Your bank lets the ${w.usd(next.totalCents)} go.` : null,
        o.onItsWay ? `Your order ${o.onItsWay} still comes.` : null,
      ]
        .filter(Boolean)
        .join(" "),
      buttons: [
        { name: "Keep it", kind: "cancel" },
        {
          name: "Stop",
          kind: "danger",
          run: () =>
            void act("stop", () => ask(stopRegular, { params: { id } }), "Stopped. No more charges").then(
              (isDone) => isDone && router.replace(paths.regularStopped),
            ),
        },
      ],
    });

  return (
    <>
      {stands ? (
        <Card gap={12}>
          <T k="h3">{stands.title}</T>
          <T tone="soft">{stands.text}</T>
          {stands.does === "resume" ? (
            <Button kind="soft" onPress={resume} busy={busy && pressed === "resume"}>
              Turn it on now
            </Button>
          ) : stands.does === "card" ? (
            <Button to={paths.regularCard(id)}>Use another card</Button>
          ) : stands.does === "way" ? (
            <Button to={paths.regularChange(id)}>{w.wayIsOver("", o.get).button}</Button>
          ) : null}
        </Card>
      ) : null}
      {stands?.does === "coffee" ? <Others id={id} not={o.coffee.id} /> : null}
      {failed ? (
        <Card gap={12}>
          <T k="h3">The card did not work.</T>
          <T tone="soft">
            {`Your bank said no to ${w.usd(failed.totalCents ?? o.eachCents)}. Your coffee keeps its place in ${w.weekdayName(failed.on)}’s roast until ${failed.changeUntil ? w.until(failed.changeUntil, o.timeZone, today) : "then"}.`}
          </T>
          <Button to={paths.regularCard(id)}>Use another card</Button>
          <Button kind="soft" onPress={() => skip(failed)} busy={busy && pressed === failed.day}>
            Skip this one
          </Button>
        </Card>
      ) : null}
      <Wrong>{wrong}</Wrong>
      <Rows title="Next roasts">
        {o.turns.map((t) => {
          const isSkipped = t.state === "skipped";
          // Nobody has to skip what does not come.
          const isAway = !isSkipped && w.isAwayOn(o, t);
          const day = w.day(t.on, today);
          return (
            <Row
              key={t.day}
              title={day}
              sub={turnSays(o, t)}
              {...(t.state === "card_failed" ? { subTone: "danger" as const } : {})}
              hasWords
              control={
                isAway ? null : (
                  <Button
                    small
                    narrow
                    kind="soft"
                    label={isSkipped ? `Undo, take ${day} after all` : `Skip ${day}`}
                    busy={busy && pressed === t.day}
                    onPress={() => (isSkipped ? keep(t) : skip(t))}
                  >
                    {isSkipped ? "Undo" : "Skip"}
                  </Button>
                )
              }
            />
          );
        })}
      </Rows>
      {o.state === "stopped" ? (
        <Button kind="soft" to={paths.coffee(o.coffee.shop.slug, o.coffee.slug)}>
          See the coffee
        </Button>
      ) : (
        <>
          <Rows note={`${w.usd(o.eachCents)} plus tax each time: ${w.eachTimeIs(o)}.`}>
            <Row icon="pen" title="Change coffee, grind, or how often" to={paths.regularChange(id)} />
            {o.state === "active" ? (
              <Row icon="pause" sign="yellow" title="Pause" to={paths.regularPause(id)} />
            ) : null}
            <Row icon="card" sign="steel" title={card} to={paths.regularCard(id)} />
            <Row
              icon={o.get === "pickup" ? "shop" : "pin"}
              sign={o.get === "pickup" ? "blue" : "brown"}
              title={
                o.get === "pickup"
                  ? `Pick up at ${w.shortShop(o.coffee.shop.name)}`
                  : [o.address?.street, o.address?.unit].filter(Boolean).join(", ") || "Where it goes"
              }
              to={paths.regularChange(id)}
            />
          </Rows>
          <Rows>
            <Row title="Stop" tone="danger" onPress={stop} />
          </Rows>
        </>
      )}
      {o.onItsWay ? (
        <Rows>
          <Row
            icon="box"
            sign="gray"
            title="One is on its way"
            sub={o.onItsWay}
            to={paths.order(o.onItsWay)}
          />
        </Rows>
      ) : null}
    </>
  );
}

/** What could take the place of a coffee that is over (App 7.10). One press opens the change with it. */
function Others({ id, not }: { readonly id: string; readonly not: string }) {
  const choices = useAsk(getRegularChoices, { params: { id } }, { fresh: 60 });
  const others = (choices.data?.coffees ?? []).filter((c) => c.id !== not);
  if (others.length === 0) return null;
  return (
    <Rows title="Pick another one">
      {others.slice(0, 3).map((c) => (
        <Row
          key={c.id}
          picture={<Thumb look={c.look} size={44} />}
          title={w.shortCoffee(c.name)}
          sub={coffeeSays(c)}
          to={paths.regularChange(id, c.id)}
        />
      ))}
      {others.length > 3 ? <Row title="See all" to={paths.regularChange(id)} /> : null}
    </Rows>
  );
}
