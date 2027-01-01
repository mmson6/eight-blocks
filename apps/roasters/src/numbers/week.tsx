import { type AnswerOf, getWeek, type NumbersStep } from "@eightblocks/contracts";
import { useAsk } from "@eightblocks/phone/api/query";
import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { Icon } from "@eightblocks/phone/kit/icon";
import { Loaded } from "@eightblocks/phone/kit/loaded";
import { Press } from "@eightblocks/phone/kit/press";
import { Round } from "@eightblocks/phone/kit/round";
import { CARD_ROUND, Card, Row, Rows } from "@eightblocks/phone/kit/rows";
import { T } from "@eightblocks/phone/kit/text";
import { useLook } from "@eightblocks/phone/look/look";
import { byOs } from "@eightblocks/phone/look/os";
import * as w from "@eightblocks/words";
import { useState } from "react";
import { Share, View } from "react-native";
import { Pane } from "../kit/pane";
import { Dot, Hint, Num, PartsBar, Tile } from "../kit/parts";
import { useScale, useShape } from "../kit/shape";
import { paths } from "../paths";
import { useShop } from "../shop/shop";
import { useTablet } from "../shop/tablet";
import { Bars, REST, whole } from "./parts";

export type WeekPageAnswer = NonNullable<AnswerOf<typeof getWeek>["page"]>;

/** A week as the Monday review tells it (6.2). `of`: its Monday. */
export function WeekPage({ of: asked = "" }: { readonly of?: string }) {
  const { shop, work, can } = useShop();
  const isShops = useTablet() !== null;
  const [monday, setMonday] = useState(asked);
  const of = useAsk(
    getWeek,
    { params: { shop }, query: monday ? { week: monday } : {} },
    { keep: true, fresh: 60 },
  );
  const page = of.data?.page ?? null;
  const isTwo = useShape() === "wide";
  const steps = page ? <Steps page={page} week={monday} /> : null;
  /** To whoever does the books, or to somebody at home. A tablet of the shop has no mail of theirs. */
  const send =
    page && !isShops ? (
      <Button
        kind="soft"
        icon={byOs("share", "shareAndroid")}
        narrow={isTwo}
        onPress={() =>
          void Share.share({ message: asMessage(page, work.name, work.today) }).catch(() => undefined)
        }
      >
        Send it
      </Button>
    ) : null;
  return (
    <Pane
      home={paths.numbers}
      gap={16}
      wide
      onRefresh={() => of.refetch()}
      {...(page && isTwo
        ? {
            aside: (
              <>
                {steps}
                {send}
              </>
            ),
          }
        : {})}
      head={
        page ? (
          <Box row spread="between" gap={10} style={{ minHeight: 44 }}>
            <T k="body" tone="soft">
              {w.daysInFull(page.from, page.until)}
            </T>
            <Turn older={page.older} newer={page.newer} onTurn={setMonday} what="week" />
          </Box>
        ) : undefined
      }
    >
      <Loaded of={of} needs="The review">
        {(answer) =>
          answer.page ? (
            <>
              <Review page={answer.page} steps={isTwo ? null : steps} />
              {isTwo ? null : send}
            </>
          ) : (
            <Rows inset={62}>
              <Row
                title="There is no review yet."
                sub={
                  can.manager
                    ? "Three rough numbers are enough for the first one"
                    : "It begins when somebody has typed three rough numbers"
                }
                picture={<Tile icon="chart" />}
                {...(can.manager ? { to: paths.web("/review/start") } : {})}
              />
            </Rows>
          )
        }
      </Loaded>
    </Pane>
  );
}

/** One earlier, one later. */
export function Turn({
  older,
  newer,
  onTurn,
  what,
}: {
  readonly older: string | null;
  readonly newer: string | null;
  readonly onTurn: (to: string) => void;
  readonly what: string;
}) {
  if (!older && !newer) return null;
  return (
    // At the right edge, also in a line of its own.
    <Box row gap={8} style={{ marginLeft: "auto" }}>
      <Round
        icon="back"
        label={`The ${what} before`}
        ground="fill"
        off={!older}
        onPress={() => older && onTurn(older)}
      />
      <Round
        icon="next"
        label={`The ${what} after`}
        ground="fill"
        off={!newer}
        onPress={() => newer && onTurn(newer)}
      />
    </Box>
  );
}

export function Review({
  page: p,
  steps,
}: {
  readonly page: WeekPageAnswer;
  readonly steps: React.ReactNode;
}) {
  const isPhone = useShape() === "phone";
  const { can } = useShop();
  const scale = useScale();
  const size = isPhone ? 34 : 60 * scale;
  const bars = p.bars.slice(-12);
  const names = p.missing.map((m) => w.placeSales(m.place));
  return (
    <>
      <T k="hero" style={{ fontSize: size, lineHeight: size * 1.08, letterSpacing: -size * 0.03 }}>
        {p.title}
      </T>
      {p.changed ? (
        <T k="body" tone="soft">
          {w.keptBefore(p.changed)}
        </T>
      ) : null}
      {p.missing.length > 0 ? (
        <Rows inset={62}>
          <Row
            title={`${w.sentence(w.list(names))} ${names.length === 1 && p.missing[0]?.place === "wholesale" ? "is" : "are"} missing`}
            sub="So the real number is higher"
            picture={<Tile icon="warning" shade="amber" />}
            {...(can.manager ? { to: paths.missing(p.missing[0]?.place, p.from) } : {})}
          />
        </Rows>
      ) : null}
      {bars.length > 1 ? (
        <Card>
          <Bars
            height={isPhone ? 104 : 150 * scale}
            says={`What you kept in the last ${bars.length} weeks: ${w.list(bars.slice(-3).map((b) => `${w.daysInFull(b.from, b.until)} ${whole(b.kept)}`))}`}
            bars={bars.map((b, i) => ({
              key: b.from,
              value: b.kept,
              isNow: b.from === p.from,
              name: !isPhone && i % 4 === 0 ? w.monthDay(b.from) : "",
            }))}
          />
        </Card>
      ) : null}
      {steps}
      <Went page={p} />
    </>
  );
}

/** The review in words, for a message or an email. */
function asMessage(p: WeekPageAnswer, shop: string, today: string): string {
  const dollarsOf = (what: string) => p.went.find((x) => x.what === what)?.dollars ?? 0;
  const lines = PARTS.map(([, name, , whats]) => [name, whats.reduce((n, what) => n + dollarsOf(what), 0)]);
  return [
    `${shop}, ${w.daysInFull(p.from, p.until)}`,
    `${p.title}.`,
    ...(p.sales > 0 ? ["", `Sold: ${whole(p.sales)}`] : []),
    ...lines.filter(([, n]) => Number(n) > 0).map(([name, n]) => `${name}: ${w.dollars(Number(n))}`),
    ...(p.steps.length > 0
      ? ["", "To do:", ...p.steps.map((s, i) => `${i + 1}. ${w.stepWords(s, today).title}`)]
      : []),
  ].join("\n");
}

const PARTS = [
  ["beans", "Beans and bags", "#9C5834", ["beans", "packaging"]],
  ["shop", "The shop: rent, wages", "#7B8894", ["shop"]],
  ["fees", "Cards, fees, postage", "#B5871F", ["fees", "postage"]],
  ["once", "Paid once", "#A83E57", ["one_offs"]],
  ["free", "Coffee nobody paid for", REST, ["not_sold"]],
] as const;
/** Of what was sold: where it went, and what stayed. */
function Went({ page: p }: { readonly page: WeekPageAnswer }) {
  const { c } = useLook();
  const dollarsOf = (what: string) => p.went.find((x) => x.what === what)?.dollars ?? 0;
  const parts = PARTS.map(([key, name, color, whats]) => ({
    key,
    name,
    color,
    n: whats.reduce((n, what) => n + dollarsOf(what), 0),
  })).filter((x) => x.n > 0);
  const kept = dollarsOf("kept");
  return (
    <Rows title={p.sales > 0 ? `Where the ${whole(p.sales)} went` : "What it cost"}>
      <Box px={16} pt={16} pb={10}>
        <PartsBar
          parts={[
            ...parts.map((x) => ({ key: x.key, part: x.n, color: x.color })),
            { key: "kept", part: Math.max(0, kept), color: c.blue },
          ]}
        />
      </Box>
      {parts.map((x) => (
        <Row key={x.key} title={x.name} end={w.dollars(x.n)} picture={<Dot color={x.color} size={12} />} />
      ))}
      <Row
        strong
        title={kept < 0 ? "What the week cost you" : p.complete ? "Kept" : "Kept, at least"}
        end={w.dollars(Math.abs(kept))}
        picture={<Dot color={c.blue} size={12} />}
      />
    </Rows>
  );
}

/** What to do about it. Each opens as one page of its own. `week`: null for somebody who may read it and open nothing. */
export function Steps({ page: p, week }: { readonly page: WeekPageAnswer; readonly week: string | null }) {
  const { c } = useLook();
  const { work } = useShop();
  const isPhone = useShape() === "phone";
  if (p.steps.length === 0)
    return p.answered.length > 0 ? (
      <Hint icon="check" shade="green">
        Nothing more for this week.
      </Hint>
    ) : null;
  const title = `${p.steps.length === 1 ? "One thing" : `${w.sentence(w.numberWord(p.steps.length))} things`} for this week`;
  const line = (s: NumbersStep, i: number) => {
    const says = w.stepWords(s, work.today);
    return {
      key: `${s.kind} ${s.about}`,
      n: String(i + 1),
      title: says.title,
      sub: subOf(s, says.text),
      to: week === null ? undefined : paths.thing(i, week || undefined),
    };
  };
  const all = p.steps.map(line);
  if (isPhone)
    return (
      <Rows title={title} inset={54}>
        {all.map((x) => (
          <Row key={x.key} title={x.title} sub={x.sub} picture={<Num size={30}>{x.n}</Num>} to={x.to} />
        ))}
      </Rows>
    );
  return (
    <Box gap={10}>
      <T k="h2">{title}</T>
      {all.map((x) => {
        const look = {
          flexDirection: "row",
          alignItems: "center",
          gap: 18,
          backgroundColor: c.card,
          borderRadius: CARD_ROUND,
          paddingVertical: 18,
          paddingHorizontal: 22,
        } as const;
        const inside = (
          <>
            <Num size={50}>{x.n}</Num>
            <Box flex gap={2}>
              <T k="card">{x.title}</T>
              <T k="small" tone="soft">
                {x.sub}
              </T>
            </Box>
            {x.to ? <Icon name="next" size={20} color={c.soft} stroke={2.2} /> : null}
          </>
        );
        return x.to ? (
          <Press key={x.key} to={x.to} feel="card" round={CARD_ROUND} style={look}>
            {inside}
          </Press>
        ) : (
          <View key={x.key} style={look}>
            {inside}
          </View>
        );
      })}
    </Box>
  );
}
/** "About $27 more a week", or the first sentence of why. */
function subOf(s: NumbersStep, text: string): string {
  if (s.worthCents && s.worthCents > 0) return `About ${whole(s.worthCents)} more a week`;
  return text.split(/(?<=\.)\s/)[0] ?? text;
}
