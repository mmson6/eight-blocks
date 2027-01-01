import { listShopNotes, type RoastBrief, type Today, type Work } from "@eightblocks/contracts";
import { useAsk } from "@eightblocks/phone/api/query";
import { Box } from "@eightblocks/phone/kit/box";
import { useGo } from "@eightblocks/phone/kit/go";
import { Icon, type IconName } from "@eightblocks/phone/kit/icon";
import { Press } from "@eightblocks/phone/kit/press";
import { CARD_ROUND, Row, Rows } from "@eightblocks/phone/kit/rows";
import { T } from "@eightblocks/phone/kit/text";
import { useLook } from "@eightblocks/phone/look/look";
import * as w from "@eightblocks/words";
import { Num, type Shade, Tile } from "../kit/parts";
import { toOurs } from "../links";
import { paths } from "../paths";
import { serverNow } from "../shop/pulse";
import { useShop } from "../shop/shop";
import type { DayRow } from "./matters";

/** What else waits, a line for each. */
export function DayRows({ rows }: { readonly rows: readonly DayRow[] }) {
  if (rows.length === 0) return null;
  return (
    <Rows inset={62}>
      {rows.map((r) => (
        <Row
          key={r.key}
          title={r.title}
          sub={r.sub}
          to={r.to}
          strong
          picture={<Tile icon={r.icon} shade={r.shade ?? "gray"} />}
        />
      ))}
    </Rows>
  );
}

/** The roast after this one, and until when people can order for it. */
export function NextRoast({ next }: { readonly next: RoastBrief }) {
  const { c, large } = useLook();
  const { work } = useShop();
  const isSoon = w.dayAt(next.orderBy, work.timeZone) === work.today;
  const closes =
    next.state.is === "open"
      ? `Orders close ${isSoon ? `today at ${w.time(next.orderBy, work.timeZone)}` : w.deadline(next.orderBy, work.timeZone, work.today)}`
      : "Nobody can order for it anymore";
  const soFar = next.bags === 1 ? "bag so far" : "bags so far";
  return (
    <Press
      feel="card"
      round={CARD_ROUND}
      to={paths.roastDay(next.on)}
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 14,
        backgroundColor: c.card,
        paddingLeft: 20,
        paddingRight: 16,
        paddingVertical: 15,
      }}
    >
      <Box flex gap={1}>
        <T k="small" tone="soft">
          Next roast
        </T>
        <T k="h3" w={600}>
          {w.longDay(next.on)}
        </T>
        <T k="small" tone="soft">
          {closes}
        </T>
        {large ? (
          <Box row at="baseline" gap={8} pt={4}>
            <Num size={44}>{String(next.bags)}</Num>
            <T w={500}>{soFar}</T>
          </Box>
        ) : null}
      </Box>
      {large ? null : (
        <>
          <Num size={56}>{String(next.bags)}</Num>
          <T w={500} style={{ width: 46 }}>
            {soFar}
          </T>
        </>
      )}
      <Icon name="next" size={20} color={c.faint} stroke={2.2} />
    </Press>
  );
}

type Soon = Today["soon"][number];
const SOON: Readonly<
  Record<Soon["what"], readonly [title: (on: string) => string, sub: string, page: string]>
> = {
  license: [
    (on) => `Your food license ends ${on}`,
    "Send the new one, or the receipt for its renewal",
    "/open/business",
  ],
  agreement: [
    (on) => `A new agreement counts from ${on}`,
    "Read it and sign it before that day",
    "/open/agreement",
  ],
  details: [
    (on) => `Is everything still right? Look until ${on}`,
    "One tap if nothing has changed",
    "/check",
  ],
  bank: [
    (on) => `Your money waits for a bank account until ${on}`,
    "Without one, no new orders after that day",
    "/open/bank",
  ],
  fee: [(on) => `Your fees go up ${on}`, "What you pay then, beside what you pay today", "/open/agreement"],
  goal: [
    (on) => `Under one of the four goals since ${on}`,
    "See which one it is, and the orders behind it",
    "/scorecard",
  ],
};
/** What would stop new orders, or cost more, with its day. Only for whoever leads the shop. */
export function soonRows(
  soon: Today["soon"],
  { today, leaving }: Pick<Work, "today" | "leaving">,
): readonly DayRow[] {
  const last: readonly DayRow[] =
    leaving && !leaving.isOver
      ? [
          {
            key: "leaving",
            icon: "calendar",
            title: `The last day for new orders is ${leaving.lastOrderOn === today ? "today" : w.longDay(leaving.lastOrderOn)}`,
            sub: "What is paid until then goes on as always",
            to: paths.web("/leave"),
          },
        ]
      : [];
  return [...last, ...soon.map(soonRow(today))];
}
const soonRow =
  (today: string) =>
  (s: Today["soon"][number]): DayRow => {
    const [title, sub, page] = SOON[s.what];
    return {
      key: `soon ${s.what}`,
      icon: s.weLook ? "check" : "warning",
      shade: s.weLook ? "gray" : "amber",
      title: title(w.when(s.on, today)),
      sub: s.weLook ? "Your new papers are here, and we look at them" : sub,
      to: paths.web(page),
    };
  };

const NEWS: Readonly<Record<string, IconName>> = {
  week: "chart",
  payout: "dollar",
  money: "dollar",
  wrote_back: "talk",
  our_answer: "talk",
};
const RECENT = 4 * 86_400_000;
/** On a quiet day there is time for the rest: the week, the money, an answer. */
export function News() {
  const { shop } = useShop();
  const go = useGo();
  const { data } = useAsk(listShopNotes, { params: { shop } }, { keep: true, fresh: 60 });
  const some = (data?.notes ?? [])
    .filter((n) => NEWS[n.kind] && !n.isOver && serverNow() - Date.parse(n.at) < RECENT)
    .slice(0, 3);
  if (some.length === 0) return null;
  return (
    <Rows inset={62}>
      {some.map((n) => (
        <Row
          key={n.id}
          strong
          title={n.title}
          sub={n.body}
          picture={<Tile icon={NEWS[n.kind] ?? "bell"} shade={"gray" satisfies Shade} />}
          onPress={() => go(toOurs(n.opens, shop))}
        />
      ))}
    </Rows>
  );
}
