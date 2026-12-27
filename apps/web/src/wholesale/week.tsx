import type { WholesaleWeek, Work } from "@eightblocks/contracts";
import { ButtonLink, Muted, Row, Stack, Text, TextLink } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import Link from "next/link";
import { paths } from "../paths";
import { leads } from "../server/work";
import { plusDays } from "../work/line-words";
import { Asks } from "./asks";

type Order = WholesaleWeek["orders"][number];
const gramsOf = (orders: readonly Order[]): number =>
  orders.reduce((n, o) => n + o.lines.reduce((m, l) => m + l.bags * l.grams, 0), 0);

/** A card in a day: who gets it, how much of what, and whether it has left. */
function Card({ shop, order: o }: { readonly shop: string; readonly order: Order }) {
  const what = o.lines.map((l) => `${w.inPounds(l.bags)} ${l.name}`).join(", ");
  return (
    <li>
      <Link href={paths.shop(shop, `wholesale/orders/${o.number}`)} className="week-card">
        <strong>{o.company.name}</strong>
        <span>{o.kind === "sample" ? `Free sample: ${o.lines[0]?.name}` : what}</span>
        {o.kind === "event" ? <span>For an event</span> : null}
        {o.status === "out" ? <span className="week-card__out">Went out</span> : null}
      </Link>
    </li>
  );
}

export function Week({ work, week: p }: { readonly work: Work; readonly week: WholesaleWeek }) {
  const { slug } = work;
  const to = (page: string, query = {}) => paths.shop(slug, page, query);
  const all = Array.from({ length: 7 }, (_, n) => plusDays(p.monday, n));
  // The weekend only when something is roasted on it.
  const days = all.filter((on, n) => n < 5 || p.orders.some((o) => o.roastOn === on));
  const roasts = days.flatMap((on) => {
    const grams = gramsOf(p.orders.filter((o) => o.roastOn === on));
    return grams > 0 ? [{ on, grams }] : [];
  });
  return (
    <Stack gap={[24, 32]}>
      {leads(work) ? <Asks shop={slug} asks={p.asks} today={p.today} /> : null}
      <Stack gap={12}>
        <Row between gap={16}>
          <TextLink to={to("wholesale/week", { from: plusDays(p.monday, -7) })}>Week before</TextLink>
          <TextLink to={to("wholesale/week", { from: plusDays(p.monday, 7) })}>Next week</TextLink>
        </Row>
        <ol className="week-days" style={{ "--n": days.length } as React.CSSProperties}>
          {days.map((on) => {
            const mine = p.orders.filter((o) => o.roastOn === on);
            return (
              <li key={on} aria-current={on === p.today ? "date" : undefined}>
                <h2>
                  {w.weekdayShort(new Date(`${on}T00:00:00Z`).getUTCDay())} {w.dayNumber(on)}
                </h2>
                {mine.length === 0 ? (
                  <Muted size={14}>Nothing</Muted>
                ) : (
                  <ul>
                    {mine.map((o) => (
                      <Card key={o.number} shop={slug} order={o} />
                    ))}
                  </ul>
                )}
              </li>
            );
          })}
        </ol>
      </Stack>
      {roasts.length === 0 ? (
        <Muted as="p" size={16}>
          No café or office is in the roasts of this week.
        </Muted>
      ) : (
        <Stack gap={12}>
          {roasts.map((r) => (
            <Row key={r.on} between wrap gap={12}>
              <Text strong>
                {w.weekdayLong(new Date(`${r.on}T00:00:00Z`).getUTCDay())}’s roast has {w.pounds(r.grams)} for
                cafés and offices in it
              </Text>
              <ButtonLink
                look="second"
                small
                to={to(`roasts/${r.on}`)}
                label={`Open roast plan, ${w.day(r.on, p.today)}`}
              >
                Open roast plan
              </ButtonLink>
            </Row>
          ))}
        </Stack>
      )}
    </Stack>
  );
}
