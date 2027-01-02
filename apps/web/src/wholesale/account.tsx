import type { BusinessAccountPage, Work } from "@eightblocks/contracts";
import { accountIsOver } from "@eightblocks/core/live";
import {
  Facts,
  Inline,
  Line,
  Lines,
  Muted,
  Note,
  SmallTitle,
  Split,
  Stack,
  State,
  Text,
} from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { billTone } from "../business/bill-tone";
import { addressLines } from "../business/invoice-paper";
import { paths } from "../paths";
import { AnswerAccount, ChangeAccount, CloseAccount, TypeOrder } from "./account-steps";

export function Account({
  work,
  account: a,
}: {
  readonly work: Work;
  readonly account: BusinessAccountPage;
}) {
  const { slug } = work;
  const { company: c } = a;
  const asked = a.orders.filter((o) => o.state.is === "asked");
  const { state } = a;
  const isOpen = state.is === "open";
  const later = a.rate.later;
  return (
    <Split
      width={360}
      gap={[32, 56]}
      side={
        <Stack gap={[28, 36]}>
          <Stack gap={12} as="section">
            <SmallTitle as="h2">Who they are</SmallTitle>
            <Facts
              rows={[
                [
                  "Where",
                  <span key="w">
                    {addressLines(c.address).map((l) => (
                      <span key={l} style={{ display: "block" }}>
                        {l}
                      </span>
                    ))}
                  </span>,
                ],
                a.miles !== null && ["From you", w.miles(a.miles)],
                [
                  "Email",
                  <Inline key="e" to={`mailto:${c.email}`}>
                    {c.email}
                  </Inline>,
                ],
                c.phone !== null && [
                  "Phone",
                  <Inline key="p" to={`tel:${c.phone.replace(/[^\d+]/g, "")}`}>
                    {w.phoneNumber(c.phone)}
                  </Inline>,
                ],
                c.deliverNote !== null && ["At the door", c.deliverNote],
                ["Grind", w.sentence(w.grind(c.grind))],
                ["Gets there", a.way === null ? "Too far for you" : w.GETS_THERE[a.way]],
              ]}
            />
            <Muted size={14}>
              {c.joined
                ? "They order here by themselves."
                : "Nobody of them has signed in yet. They get everything by email, and you type their orders in."}
            </Muted>
          </Stack>
          {isOpen ? <CloseAccount shop={slug} id={a.id} name={c.name} /> : null}
        </Stack>
      }
    >
      <Stack gap={[32, 44]}>
        {state.is === "asked" ? (
          <Note kind="look" title={`${c.name} wants to buy from you`} live={false}>
            {a.askedWords ? <span>“{a.askedWords}”</span> : null}
            {asked.map((o) => (
              <span key={o.number}>
                Their first order: {w.poundsList(o.lines)}
                {o.roastOn ? `, for the roast of ${w.day(o.roastOn, a.today)}` : ""}.
              </span>
            ))}
            <AnswerAccount
              shop={slug}
              id={a.id}
              name={c.name}
              isTheirs={a.broughtBy === "roastery"}
              hasOrder={asked.length > 0}
            />
          </Note>
        ) : accountIsOver(state) ? (
          <Note
            kind="info"
            icon="x"
            title={state.is === "declined" ? "You said no to them" : "This account is closed"}
            live={false}
          >
            <span>What is owed is still owed.</span>
            <CloseAccount shop={slug} id={a.id} name={c.name} again />
          </Note>
        ) : null}
        {isOpen ? (
          <Stack gap={12} as="section">
            <SmallTitle as="h2">What they take</SmallTitle>
            {a.regular.length === 0 ? (
              <Muted as="p">
                Nothing regular yet{a.usual.length > 0 ? "" : ". They order when they need something"}.
              </Muted>
            ) : (
              <Lines label="What they take" className="rows--lined">
                {a.regular.map((r) => (
                  <Line
                    key={r.lines.map((l) => l.rowId).join()}
                    title={w.startAmount({
                      bags: r.lines.reduce((n, l) => n + l.bags, 0),
                      everyWeeks: r.everyWeeks,
                    })}
                    sub={`${w.poundsList(r.lines)}${r.paused ? ". Paused" : ""}`}
                  />
                ))}
              </Lines>
            )}
            <TypeOrder shop={slug} id={a.id} name={c.name} list={a.list} today={a.today} />
          </Stack>
        ) : null}
        {a.orders.length > 0 ? (
          <Stack gap={10} as="section">
            <SmallTitle as="h2">Orders</SmallTitle>
            <Lines label="Orders" className="rows--lined">
              {a.orders.map((o) => (
                <Line
                  key={o.number}
                  to={paths.shop(slug, `wholesale/orders/${o.number}`)}
                  title={o.kind === "sample" ? w.SAMPLE_SAYS : w.poundsList(o.lines)}
                  sub={`${o.number}${o.kind === "order" ? "" : `, ${w.ORDER_KINDS[o.kind]?.toLowerCase()}`}`}
                >
                  <Text size={15}>{w.say(w.SHOP_ORDER, o.state, { ...o, today: a.today })}</Text>
                </Line>
              ))}
            </Lines>
          </Stack>
        ) : null}
        {a.bills.length > 0 ? (
          <Stack gap={10} as="section">
            <SmallTitle as="h2">Invoices</SmallTitle>
            <Lines label="Invoices" className="rows--lined">
              {a.bills.map((b) => {
                const tone = billTone(b.state);
                return (
                  <Line
                    key={b.number}
                    to={paths.shop(slug, `wholesale/invoices/${b.number}`)}
                    title={w.billName(b)}
                    sub={`${b.number}, due ${w.monthDay(b.dueOn, a.today)}`}
                    value={w.usd(b.totalCents)}
                  >
                    <State {...(tone ? { tone } : {})}>{w.billForShop(b)}</State>
                  </Line>
                );
              })}
            </Lines>
          </Stack>
        ) : null}
        {state.is === "open" ? (
          <ChangeAccount
            shop={slug}
            account={a}
            terms={state}
            rate={
              a.broughtBy === "roastery"
                ? "You brought them, so we take nothing, for good."
                : `They found you here. We take ${w.percentShort(a.rate.nowBps)} of their coffee${later ? `, and ${w.percentShort(later.bps)} from ${w.monthDayYear(later.from)} on` : ""}.`
            }
          />
        ) : null}
      </Stack>
    </Split>
  );
}
