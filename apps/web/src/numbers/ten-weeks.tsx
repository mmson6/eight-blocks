import type { AheadPage } from "@eightblocks/contracts";
import { Icon, KEEP, OUT, REST, Tips, tip } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import type { Opens } from "../frames/for-books";
import { paths } from "../paths";
import { MARK_ROW, type Placed, placed } from "./ahead-marks";
import { agendaWords, orderShort } from "./ahead-words";

// Ten weeks beside each other (Web 16.1): bags, green, the bank, and the days that are fixed.

function Lane({
  name,
  sub,
  weeks,
  children,
  height,
}: {
  readonly name: string;
  readonly sub: string;
  readonly weeks: number;
  readonly children: ReactNode;
  readonly height?: number;
}) {
  return (
    <div className="lanes__lane">
      <span className="lanes__name">
        {name}
        <small>{sub}</small>
      </span>
      <div className="lanes__place" style={height ? { height } : undefined}>
        {Array.from({ length: weeks }, (_, i) => (
          <span
            // biome-ignore lint/suspicious/noArrayIndexKey: one line for each week
            key={i}
            className="lanes__line"
            style={{ left: `${(i / weeks) * 100}%` }}
            aria-hidden="true"
          />
        ))}
        {children}
      </div>
    </div>
  );
}
const Marks = ({ marks, color }: { readonly marks: readonly Placed[]; readonly color: string }) =>
  marks.map((m) => (
    <Link
      key={m.key}
      href={m.to}
      className={`lanes__dot${m.before ? " lanes__dot--before" : ""}`}
      style={{
        top: m.row * MARK_ROW,
        ...(m.before ? { right: `${(1 - m.at) * 100}%` } : { left: `${m.at * 100}%` }),
      }}
    >
      <i style={{ background: color }} aria-hidden="true" />
      <span>
        <strong>{w.monthDay(m.on)}</strong> {m.text}
      </span>
    </Link>
  ));
const rowsOf = (marks: readonly Placed[]) => Math.max(1, ...marks.map((m) => m.row + 1)) * MARK_ROW;

export function TenWeeks({ p, shop }: { readonly p: AheadPage; readonly shop: string }) {
  const weeks = p.weeks.length;
  const days = weeks * 7;
  const most = Math.max(1, ...p.weeks.map((x) => x.bags ?? 0));
  const green = placed(
    p.orders.map((o) => ({
      key: `${o.by} ${o.lines.map((l) => l.lotId).join(" ")}`,
      on: o.by,
      text: orderShort(o.lines),
      to: paths.shop(shop, "ahead/green/order", { lot: o.lines[0]?.lotId }),
    })),
    p.from,
    days,
  );
  const fixed = placed(
    p.fixed.map((i) => ({
      key: `${i.on} ${i.name}`,
      on: i.on,
      text: `${i.name}${i.cents === null ? "" : `, ${w.whole(i.cents)}`}`,
      to: agendaWords(i, shop).to,
    })),
    p.from,
    days,
  );
  return (
    <Tips>
      <div className="lanes" style={{ "--weeks": weeks } as CSSProperties}>
        <div className="lanes__head">
          <span />
          <span className="lanes__weeks">
            {p.weeks.map((x, i) => (
              <span key={x.monday}>{i === 0 ? "This week" : w.monthDay(x.monday)}</span>
            ))}
          </span>
        </div>
        {p.needsWeeks ? null : (
          <Lane name="Bags to expect" sub="Without wholesale" weeks={weeks}>
            <div className="lanes__weeks">
              {p.weeks.map((x) => (
                <span
                  key={x.monday}
                  className="lanes__bar"
                  {...tip(
                    `Week of ${w.monthDay(x.monday)}`,
                    w.count(x.bags ?? 0, "bag"),
                    `${x.low} to ${x.high}`,
                  )}
                >
                  {x.bags}
                  <i
                    aria-hidden="true"
                    style={{
                      height: Math.round(((x.bags ?? 0) / most) * 62),
                      background: x.more ? KEEP : REST,
                    }}
                  />
                </span>
              ))}
            </div>
          </Lane>
        )}
        {green.length === 0 ? null : (
          <Lane name="Green to order" sub="By this day" weeks={weeks} height={rowsOf(green)}>
            <Marks marks={green} color={KEEP} />
          </Lane>
        )}
        {p.needsBalance ? null : (
          <Lane name="Lowest in the bank" sub="In each week" weeks={weeks}>
            <div className="lanes__weeks">
              {p.weeks.map((x) => {
                const tight = x.lowest !== null && x.lowest < p.floor;
                return (
                  <span key={x.monday} className={`lanes__sum${tight ? " t--warning" : ""}`}>
                    {x.lowest === null ? "" : w.whole(x.lowest)}
                    {tight ? <small>Tight</small> : null}
                  </span>
                );
              })}
            </div>
          </Lane>
        )}
        {fixed.length === 0 ? null : (
          <Lane name="Fixed days" sub="Rent and taxes" weeks={weeks} height={rowsOf(fixed)}>
            <Marks marks={fixed} color={OUT[1]} />
          </Lane>
        )}
      </div>
    </Tips>
  );
}

/** The same days as a list. On a phone it is all there is. */
export function Agenda({
  p,
  shop,
  today,
  opens,
}: {
  readonly p: AheadPage;
  readonly shop: string;
  readonly today: string;
  readonly opens: Opens;
}) {
  return (
    <ul className="agenda">
      {p.agenda.map((i) => {
        const words = agendaWords(i, shop);
        const line = (
          <>
            <strong>{i.on === today ? "Today" : w.monthDay(i.on)}</strong>
            <small className="agenda__kind">{words.kind}</small>
            <span className="agenda__what">
              <strong>{words.title}</strong>
              {words.text ? <small>{words.text}</small> : null}
            </span>
          </>
        );
        // What somebody has typed in is changed on its own page, and only by whoever leads the shop.
        const isLink = i.what !== "event" || opens === "all";
        return (
          <li key={`${i.on} ${i.what} ${i.name}`}>
            {isLink ? (
              <Link href={words.to}>
                {line}
                <Icon name="next" size={18} />
              </Link>
            ) : (
              <div>{line}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
