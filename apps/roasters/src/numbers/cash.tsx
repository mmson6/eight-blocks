import { type AnswerOf, getCash, getWeekSoFar, setBalance } from "@eightblocks/contracts";
import { ask } from "@eightblocks/phone/api/ask";
import { renew, useAsk } from "@eightblocks/phone/api/query";
import { usePress } from "@eightblocks/phone/api/use-press";
import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { Field, Fields, Wrong } from "@eightblocks/phone/kit/field";
import { Loaded } from "@eightblocks/phone/kit/loaded";
import { Card, Row, Rows } from "@eightblocks/phone/kit/rows";
import { say } from "@eightblocks/phone/kit/say";
import { T } from "@eightblocks/phone/kit/text";
import { feel } from "@eightblocks/phone/platform/feel";
import { useTyped } from "@eightblocks/phone/platform/typed";
import * as w from "@eightblocks/words";
import { useState } from "react";
import { Pane } from "../kit/pane";
import { Tile } from "../kit/parts";
import { useScale, useShape } from "../kit/shape";
import { paths } from "../paths";
import { useShop } from "../shop/shop";
import { Bars, whole } from "./parts";
import { weeksOf } from "./spans";

/** "Rent" in the middle of a line: "rent". A name in capitals stays. */
const inLine = (word: string) => (/^[A-Z][a-z]/.test(word) ? w.goesOn(word) : word);
type Ready = Extract<AnswerOf<typeof getCash>, { readonly ready: true }>;

/** Will the money be enough? The bank, week by week, and what helps most (6.12). */
export function AheadPage() {
  const { shop, leads } = useShop();
  const of = useAsk(getCash, { params: { shop } }, { keep: true, fresh: 60 });
  const isTwo = useShape() === "wide";
  const page = of.data?.ready ? of.data : null;
  const helps = page ? <Helps page={page} /> : null;
  return (
    <Pane
      title="Plan ahead"
      home={paths.numbers}
      gap={14}
      wide
      onRefresh={() => of.refetch()}
      {...(isTwo && helps ? { aside: helps } : {})}
    >
      <Loaded of={of} needs="The plan">
        {(p) =>
          p.ready ? (
            <>
              <Plan page={p} />
              {isTwo ? null : helps}
            </>
          ) : !leads ? (
            <T k="body" tone="soft">
              Nobody has said yet what is in the bank. With that one number the next ten weeks stand here.
            </T>
          ) : (
            <Box gap={12} style={{ maxWidth: 560 }}>
              <T k="h2">What is in the bank this morning?</T>
              <T tone="soft">
                With that one number we look ten weeks ahead: rent, wages, green coffee, and what comes in.
              </T>
              <Balance now={null} />
            </Box>
          )
        }
      </Loaded>
    </Pane>
  );
}

function Plan({ page: p }: { readonly page: Ready }) {
  const { work } = useShop();
  const isPhone = useShape() === "phone";
  const scale = useScale();
  const { lowest, because, days } = p.now;
  const weeks = weeksOf(days);
  const size = isPhone ? 32 : 54 * scale;
  return (
    <>
      <T k="hero" style={{ fontSize: size, lineHeight: size * 1.1, letterSpacing: -size * 0.03 }}>
        {`Lowest on ${w.dateName(lowest.on)}: ${whole(lowest.balance)}.`}
      </T>
      <T k="body" tone="soft">
        {`${because.length > 0 ? `${w.sentence(w.list(because.map(inLine)))} ${because.length === 1 ? "leaves" : "leave"} the bank right before. ` : ""}${
          p.floor > 0 ? `Your limit is ${whole(p.floor)}.` : ""
        }`.trim()}
      </T>
      <Card>
        <Bars
          height={isPhone ? 130 : 210 * scale}
          says={`The lowest day of each week, from ${w.monthDay(days[0]?.on ?? work.today)} to ${w.monthDay(p.until)}. The lowest of all is ${whole(lowest.balance)} on ${w.dateName(lowest.on)}.`}
          {...(p.floor > 0 ? { floor: p.floor } : {})}
          bars={weeks.map((x, i) => ({
            key: x.on,
            value: x.balance,
            isBad: x.on === lowest.on,
            name: x.on === lowest.on ? w.monthDay(x.on) : i === 0 ? "Now" : "",
          }))}
        />
      </Card>
    </>
  );
}

function Helps({ page: p }: { readonly page: Ready }) {
  const { work, leads } = useShop();
  const [isOpen, setIsOpen] = useState(false);
  const { easier } = p;
  return (
    <>
      {easier ? (
        <Rows title="What helps most" inset={62}>
          <Row
            title={`Pay ${easier.what}${easier.supplier ? ` from ${easier.supplier}` : ""} on ${w.dateName(easier.paidOn)}`}
            sub={`Lowest is then ${whole(easier.plan.lowest.balance)}`}
            picture={<Tile icon="clock" shade="blue" />}
            to={paths.web("/ahead/cash")}
          />
        </Rows>
      ) : null}
      <Rows inset={62}>
        <Row
          title="In the bank"
          sub={`${p.isOld ? "That is a while ago: " : "As of "}${w.onDay(p.balance.on, work.today)}`}
          end={whole(p.balance.cents)}
          picture={<Tile icon="dollar" {...(p.isOld ? { shade: "amber" as const } : {})} />}
          {...(leads ? { onPress: () => setIsOpen(!isOpen) } : {})}
        />
      </Rows>
      {isOpen ? <Balance now={p.balance.cents} onDone={() => setIsOpen(false)} /> : null}
      {p.now.items.length > 0 ? (
        <Rows title="What comes" inset={16}>
          {p.now.items.slice(0, 8).map((x) => (
            <Row
              key={`${x.on} ${x.label} ${x.cents}`}
              title={x.label}
              sub={`${w.day(x.on, work.today)}${x.sure ? "" : ", as far as we can tell"}`}
              end={`${x.cents < 0 ? "−" : "+"}${whole(Math.abs(x.cents))}`}
            />
          ))}
        </Rows>
      ) : null}
      <Rows inset={62}>
        <Row
          title="Every day, and what if"
          sub="On the website"
          picture={<Tile icon="globe" />}
          to={paths.web("/ahead")}
        />
      </Rows>
    </>
  );
}

/** What is in the bank this morning. */
function Balance({ now, onDone }: { readonly now: number | null; readonly onDone?: () => void }) {
  const { shop } = useShop();
  const { busy, wrong, run } = usePress();
  const [text, setText, wasSent] = useTyped("balance", now === null ? "" : w.centsInField(now));
  const cents = w.centsTyped(text);
  const save = () =>
    run(async () => {
      if (cents === null) return;
      await ask(setBalance, { params: { shop }, body: { cents } });
      wasSent();
      await renew(getCash, getWeekSoFar);
      feel.done();
      say("Thank you. The plan counts from there.");
      onDone?.();
    });
  return (
    <Box gap={10}>
      <Fields>
        <Field
          name="In the bank"
          value={text}
          onChange={setText}
          keyboardType="decimal-pad"
          placeholder="4215.00"
          maxLength={10}
        />
      </Fields>
      <Wrong>{wrong}</Wrong>
      <Button busy={busy} off={cents === null} onPress={() => void save()}>
        Save
      </Button>
    </Box>
  );
}
