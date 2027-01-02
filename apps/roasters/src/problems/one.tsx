import {
  type AnswerOf,
  agreeWithProblem,
  answerShopQuestion,
  fromShelf,
  getShopProblem,
} from "@eightblocks/contracts";
import { givenFrom, SECOND_LOOK_DAYS } from "@eightblocks/core/live";
import { ask } from "@eightblocks/phone/api/ask";
import { useAsk } from "@eightblocks/phone/api/query";
import { usePress } from "@eightblocks/phone/api/use-press";
import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { Thumb } from "@eightblocks/phone/kit/coffee";
import { Field, Fields, Wrong } from "@eightblocks/phone/kit/field";
import { Loaded } from "@eightblocks/phone/kit/loaded";
import { Card, Row, Rows } from "@eightblocks/phone/kit/rows";
import { say } from "@eightblocks/phone/kit/say";
import { T } from "@eightblocks/phone/kit/text";
import { fieldOf } from "@eightblocks/phone/look/colors";
import { feel } from "@eightblocks/phone/platform/feel";
import { useTyped } from "@eightblocks/phone/platform/typed";
import * as w from "@eightblocks/words";
import { useState } from "react";
import { useLeave } from "../kit/beside";
import { Pane } from "../kit/pane";
import { Badge, Hint, Tile } from "../kit/parts";
import { useScale, useShape } from "../kit/shape";
import { paths } from "../paths";
import { renewWork } from "../shop/renew";
import { useShop } from "../shop/shop";
import { Pictures } from "./pictures";
import { asksAbout, costLine } from "./says";

export type Problem = AnswerOf<typeof getShopProblem>;
type Question = NonNullable<Problem["question"]>;

/** One report: a question that waits for the shop (7.2), or what was done about it (7.3). */
export function OneProblem({ id }: { readonly id: string }) {
  const { shop } = useShop();
  const of = useAsk(getShopProblem, { params: { shop, id } }, { keep: true, fresh: 15 });
  const p = of.data;
  if (!p)
    return (
      <Pane home={paths.problems}>
        <Loaded of={of} needs="This problem">
          {() => null}
        </Loaded>
      </Pane>
    );
  return p.question && p.state.is === "asks_shop" ? (
    <Asks problem={p} question={p.question} until={p.state.answerBy} />
  ) : (
    <Solved problem={p} />
  );
}
/** "1 of 2 bags, 12 oz, whole bean". They say how many only about one coffee. */
const kindOfBag = (i: Problem["items"][number], p: Problem): string =>
  [w.bagsMeant(p.coffee === null ? i.quantity : p.bags, i.quantity), i.size, w.grind(i.grind)]
    .filter(Boolean)
    .join(", ");

/** Only whoever stands at the shelf knows it, and only until an hour that is named (7.2). */
function Asks({
  problem: p,
  question: q,
  until,
}: {
  readonly problem: Problem;
  readonly question: Question;
  readonly until: string;
}) {
  const { shop, work } = useShop();
  const isPhone = useShape() === "phone";
  const scale = useScale();
  const leave = useLeave(paths.problems);
  const { busy, wrong, run } = usePress();
  const [note, setNote, wasSent] = useTyped(`problem/${p.id}`, "");
  const [isTelling, setIsTelling] = useState(note !== "");
  const first = w.firstName(p.name);
  const given = q.handedOver;
  const [item] = p.items;
  const send = (answer: "mixed_up" | "still_here" | "was_here") =>
    run(
      async () => {
        await ask(answerShopQuestion, {
          params: { shop, id: p.id },
          body: { answer, note: answer === "was_here" ? note.trim() : null },
        });
        wasSent();
        await renewWork();
        feel.done();
        say(
          answer === "still_here"
            ? `Thank you. We tell ${first} that it is at your counter.`
            : answer === "mixed_up"
              ? `Thank you. ${first} gets a new bag.`
              : `Thank you. One of us asks ${first} again.`,
        );
        leave();
      },
      (error) => (error.code === "too_late" ? "Somebody has answered it already." : null),
    );
  const when = given ? w.dayAndTime(given.at, work.timeZone, work.today) : "";
  const newBag = `${first} gets a new bag${q.nextRoast ? ` from the ${w.monthDay(q.nextRoast)} roast` : ""}, and you pay for it`;
  return (
    <Pane
      home={paths.problems}
      tall
      gap={16}
      {...(isPhone ? {} : { field: fieldOf(item?.look.color ?? "straw") })}
      head={
        <Box gap={12}>
          <Badge icon="clock" shade="amber">
            {`Answer by ${w.deadline(until, work.timeZone, work.today)}`}
          </Badge>
          <T
            k={isPhone ? "h1" : "hero"}
            style={
              isPhone
                ? {}
                : { fontSize: 58 * scale, lineHeight: 62 * scale, letterSpacing: -0.03 * 58 * scale }
            }
          >
            {asksAbout(p.kind, first)}
          </T>
        </Box>
      }
      footer={
        isTelling ? (
          <>
            <Wrong>{wrong}</Wrong>
            <Button large busy={busy} off={note.trim().length < 3} onPress={() => void send("was_here")}>
              Send it
            </Button>
            <Button kind="soft" onPress={() => setIsTelling(false)}>
              Go back
            </Button>
          </>
        ) : (
          <>
            <Wrong>{wrong}</Wrong>
            <Button large busy={busy} onPress={() => void send("still_here")}>
              Yes, it is here
            </Button>
            <Button kind="soft" off={busy} onPress={() => void send("mixed_up")}>
              {isPhone ? "No, somebody else has it" : "Somebody else has it"}
            </Button>
            <Button kind="soft" off={busy} onPress={() => setIsTelling(true)}>
              {isPhone ? `${first} has it. I remember` : `${first} has it`}
            </Button>
          </>
        )
      }
      under={
        <T k="small" tone="soft" center={isPhone}>
          {isTelling
            ? `One of us reads it, and asks ${first} once more.`
            : `If somebody else has it, ${newBag}. Without an answer it is the same.`}
        </T>
      }
    >
      <T k="body" tone="soft">
        {given
          ? `Your screen says that it was handed over on ${when}${given.by ? ` by ${given.by}` : ""}. ${first} says that was somebody else.`
          : `${first} was at your counter, and nobody could find it.`}
      </T>
      {p.note ? <T k="body">{`“${p.note}”`}</T> : null}
      <Card>
        <Box gap={12}>
          {p.items.map((i) => (
            <Box key={i.item} row gap={14}>
              <Thumb look={i.look} />
              <Box flex gap={1}>
                <T k="h2">{p.name}</T>
                <T k="rowSub" tone="soft">
                  {`${p.number}. ${w.shortCoffee(i.name)}, ${kindOfBag(i, p)}`}
                </T>
              </Box>
            </Box>
          ))}
        </Box>
      </Card>
      {q.sameName.length > 0 ? (
        <Rows inset={62}>
          {q.sameName.map((s) => (
            <Row
              key={`${s.name} ${s.at}`}
              title={`${s.name} picked up at ${w.time(s.at, work.timeZone)}`}
              sub={s.isSame ? "The same first name, on that day" : "Almost the same name, on that day"}
              picture={<Tile icon="people" />}
            />
          ))}
        </Rows>
      ) : null}
      {isTelling ? (
        <Fields>
          <Field
            name={`What do you remember about ${first}?`}
            value={note}
            onChange={setNote}
            named
            tall={96}
            maxLength={1000}
            autoFocus
          />
        </Fields>
      ) : null}
    </Pane>
  );
}

/** What was said, what we did, and what it costs (7.3). */
function Solved({ problem: p }: { readonly problem: Problem }) {
  const { shop, work, can } = useShop();
  const leave = useLeave(paths.problems);
  const { busy, wrong, run } = usePress();
  const isPhone = useShape() === "phone";
  const { state } = p;
  const agree = () =>
    run(async () => {
      await ask(agreeWithProblem, { params: { shop, id: p.id } });
      await renewWork();
      feel.done();
      leave();
    });
  const send = () =>
    run(
      async () => {
        if (!p.newBag) return;
        await ask(fromShelf, { params: { shop, number: p.newBag.number } });
        await renewWork();
        feel.done();
        say(`Good. ${p.newBag.number} waits for no roast anymore.`);
      },
      (error) => (error.code === "too_late" ? "It is in a roast already, or on its way." : null),
    );
  const pictures = p.photos.length > 0;
  const facts = <Facts problem={p} />;
  return (
    <Pane
      title={`${w.problemKind(p.kind)}.`}
      sub={`${p.name}, ${w.dayAndTime(p.at, work.timeZone, work.today)}`}
      home={paths.problems}
      gap={14}
      wide={!isPhone && pictures}
      footer={
        p.mayAnswer ? (
          <>
            <Wrong>{wrong}</Wrong>
            <Button large busy={busy} onPress={() => void agree()}>
              That is right
            </Button>
            {can.manager && p.disagreeBy ? (
              <Button kind="soft" to={paths.disagree(p.id)}>
                I disagree
              </Button>
            ) : null}
          </>
        ) : can.staff ? (
          <Button kind="soft" to={paths.order(p.number)}>
            Open the order
          </Button>
        ) : undefined
      }
    >
      {state.is === "settled" ? (
        <Hint icon={state.shopWasRight ? "check" : "info"} shade={state.shopWasRight ? "green" : "gray"}>
          {`${state.shopWasRight ? "You were right." : "We looked again."} ${
            p.settledText ??
            (state.shopWasRight
              ? "The money goes back with your next payout."
              : "Our first decision stays. The reasons stand in the email.")
          }`}
        </Hint>
      ) : state.is === "disagreed" ? (
        <Hint icon="undo">
          {`${p.disagreedNote ? w.withDot(`You disagreed: “${p.disagreedNote}”`) : "You disagreed."} A person reads both sides again within ${w.numberWord(SECOND_LOOK_DAYS)} working days, and writes to you.`}
        </Hint>
      ) : p.silentUntil ? (
        <Hint icon="clock" shade="amber">
          {`Nobody answered until ${w.dayAndTime(p.silentUntil, work.timeZone, work.today)}, so we believed ${w.firstName(p.name)}.`}
        </Hint>
      ) : null}
      {p.note ? <T k="body">{`“${p.note}”`}</T> : null}
      {pictures && !isPhone ? (
        <Box row at="start" gap={18}>
          <Box flex>
            <Pictures urls={p.photos} from={w.firstName(p.name)} height={300} />
          </Box>
          <Box flex gap={12}>
            {facts}
          </Box>
        </Box>
      ) : (
        <>
          <Pictures urls={p.photos} from={w.firstName(p.name)} height={180} />
          {facts}
        </>
      )}
      {p.newBag?.mayTakeFromShelf ? (
        <Button kind="soft" busy={busy} onPress={() => void send()}>
          I have one on the shelf
        </Button>
      ) : null}
    </Pane>
  );
}

function Facts({ problem: p }: { readonly problem: Problem }) {
  const { work } = useShop();
  const first = w.firstName(p.name);
  const { state } = p;
  const given = givenFrom(state);
  const cost = costLine(p, work.today);
  return (
    <Rows inset={62}>
      {p.items.map((i) => (
        <Row
          key={i.item}
          title={w.shortCoffee(i.name)}
          sub={`${p.number}. ${w.sentence(kindOfBag(i, p))}`}
          picture={<Thumb look={i.look} size={34} />}
        />
      ))}
      {given === "new_bag" && p.newBag ? (
        <Row
          title={`${first} gets a new bag`}
          sub={
            p.newBag.roastOn
              ? `It is in the ${w.monthDay(p.newBag.roastOn)} roast, as ${p.newBag.number}`
              : `It is ${p.newBag.number}`
          }
          picture={<Tile icon="check" />}
          to={paths.order(p.newBag.number)}
        />
      ) : given === "refund" ? (
        <Row
          title={p.refundCents ? `${first} got ${w.usd(p.refundCents)} back` : `${first} got the money back`}
          picture={<Tile icon="check" />}
        />
      ) : state.is === "with_us" || state.is === "we_call" ? (
        <Row
          title="One of us looks at it"
          sub="We write to you when there is something to do"
          picture={<Tile icon="clock" />}
        />
      ) : state.is === "they_choose" ? (
        <Row title={w.problemAtShop(state)} sub={w.THEY_CHOOSE} picture={<Tile icon="clock" />} />
      ) : null}
      {cost ? <Row title={cost.title} sub={cost.sub} picture={<Tile icon="dollar" />} /> : null}
      {p.agreedAt ? (
        <Row
          title="You agreed"
          sub={w.dayAndTime(p.agreedAt, work.timeZone, work.today)}
          picture={<Tile icon="check" shade="green" />}
        />
      ) : null}
    </Rows>
  );
}
