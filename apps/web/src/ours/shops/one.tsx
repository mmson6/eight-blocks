import type { OurShopPage } from "@eightblocks/contracts";
import { RECEIPT_DAYS } from "@eightblocks/core/live";
import {
  ButtonLink,
  Facts,
  Inline,
  Muted,
  Note,
  Panel,
  SmallTitle,
  Split,
  Stack,
  Text,
  Title,
} from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { paths } from "../../paths";
import { ShopDevices } from "./devices";
import { standsInList } from "./list";
import { AnswerOpening } from "./opening";
import { Papers } from "./papers";
import { shopPath } from "./path";
import { PlanForm } from "./plan";
import { IfItGoesWrong, LetGoOn } from "./steps";

/** Web 10.8 */
export function ShopPage({
  page: p,
  mayAll,
}: {
  readonly page: OurShopPage;
  /** Fees and an end are for whoever may do everything. */
  readonly mayAll: boolean;
}) {
  return (
    <Split width={340} gap={[32, 40]} side={<Side page={p} mayAll={mayAll} />}>
      <Stack gap={[24, 28]}>
        <WhatNow page={p} />
        <Papers page={p} />
        <ShopFacts page={p} />
        {p.state.is === "setting_up" && p.devices.length === 0 ? null : (
          <ShopDevices slug={p.slug} devices={p.devices} now={p.now} timeZone={p.timeZone} today={p.today} />
        )}
        {p.opening && p.opening.answer === null ? <AnswerOpening page={p} /> : null}
        <History page={p} />
      </Stack>
    </Split>
  );
}

export const shopSub = (p: OurShopPage): string =>
  [
    p.held ? w.HELD_WHY[p.held.because] : standsInList(p.inList)[0],
    p.month.orders > 0 ? `${w.count(p.month.orders, "order")} in 30 days` : null,
    p.month.onTimeBps === null ? null : `${w.onTime(p.month.onTimeBps)} on time`,
    p.month.problems > 0 ? w.count(p.month.problems, "problem") : null,
  ]
    .filter(Boolean)
    .join(", ");

/** What is going on with this shop right now, the most urgent first. */
function WhatNow({ page: p }: { readonly page: OurShopPage }) {
  const day = (on: string) => w.day(on, p.today);
  const at = (moment: string) => w.latelyInText(moment, p.timeZone, p.today);
  return (
    <>
      {p.opening && p.opening.answer === null ? (
        <Note kind="look" title="Ready for you to check" live={false}>
          {p.opening.by ?? "The owner"} finished set-up {at(p.opening.sentAt)}. They want to open{" "}
          {day(p.opening.on)}.
        </Note>
      ) : null}
      {p.opening?.answer === "yes" && p.state.is === "setting_up" ? (
        <Note kind="calm" title={`Opens ${day(p.opening.on)}`} live={false}>
          We said yes. The clock opens it in the morning.
        </Note>
      ) : null}
      {p.opening?.answer === "change" && p.state.is === "setting_up" ? (
        <Note kind="info" title="Something has to change first" live={false}>
          We told them: “{p.opening.whatToChange}”
        </Note>
      ) : null}
      {p.held ? (
        <Note kind="bad" title={`No new orders: ${lower(w.HELD_WHY[p.held.because])}`} live={false}>
          <Stack gap={12}>
            <Text>
              {p.held.because === "us"
                ? `“${p.held.note}” ${p.held.by ?? ""}, ${p.held.at ? at(p.held.at) : ""}. The owner has read it.`
                : "The rule stopped them, and it opens them again as soon as the reason is gone. The owner knows what to do."}
            </Text>
            {p.held.because === "us" && !p.notice?.byUs ? <LetGoOn page={p} /> : null}
          </Stack>
        </Note>
      ) : null}
      {p.notice ? (
        <Note
          kind="look"
          title={`${p.notice.byUs ? "We gave notice" : "They gave notice"} on ${day(p.notice.givenOn)}`}
          live={false}
        >
          Last day for new orders: {day(p.notice.lastOrderOn)}. Last payout: {day(p.notice.lastPayoutOn)}.
          {p.notice.because ? ` “${p.notice.because}”` : ""}
        </Note>
      ) : null}
      {p.state.is === "paused" && p.state.since ? (
        <Note kind="info" title={`They paused their orders ${at(p.state.since)}`} live={false}>
          {p.state.until ? `Until ${day(p.state.until)}. ` : "Without a last day. "}
          {p.state.note ? `Customers read: “${p.state.note}”` : ""}
        </Note>
      ) : null}
      {p.state.is === "closed" && p.state.on ? (
        <Note kind="info" title={`Left ${day(p.state.on)}`} live={false}>
          The page shows public facts again. Statements stay open for its owner.
        </Note>
      ) : null}
      {p.lookUntil ? (
        <Note kind="info" title="They let us look at their numbers" live={false}>
          Until {w.dayAndTime(p.lookUntil, p.timeZone, p.today)}.{" "}
          <Inline to={`${shopPath(p.slug)}/numbers`}>Look</Inline>
        </Note>
      ) : null}
    </>
  );
}
const lower = (text: string): string => text.charAt(0).toLowerCase() + text.slice(1);

/** Everything that somebody of us looks at once before a shop opens, and can look up later. */
function ShopFacts({ page: p }: { readonly page: OurShopPage }) {
  const { business: b, tax, coffees: c, agreement: a, bank } = p;
  const day = (on: string) => (on === p.today ? "today" : w.monthDay(on));
  const none = "Not yet";
  const coffees =
    c.published === 0
      ? none
      : `${c.published} on their page${
          c.withoutTaste + c.withoutPrice === 0
            ? ", all with a taste and a price"
            : `, ${[
                c.withoutTaste > 0 ? `${c.withoutTaste} without a taste` : null,
                c.withoutPrice > 0 ? `${c.withoutPrice} without a price` : null,
              ]
                .filter(Boolean)
                .join(", ")}`
        }${c.drafts > 0 ? `. ${w.count(c.drafts, "draft")}` : ""}`;
  const ways = [
    p.ways.pickup ? "Pickup" : null,
    p.ways.ships ? `Shipping in ${w.list(p.ways.shipsTo.map(w.stateName))}` : null,
  ].filter(Boolean);
  const town =
    tax.coffeeBps === null
      ? "Nobody has looked it up"
      : `Coffee ${w.taxPercent(tax.coffeeBps)}${tax.otherBps === null ? "" : `, everything else ${w.taxPercent(tax.otherBps)}`}${
          tax.checkedOn ? `. Looked up ${day(tax.checkedOn)}` : ""
        }`;
  return (
    <Stack gap={12} as="section">
      <Title>What we know</Title>
      <Facts
        rows={[
          ["Business", b.legalName ? [b.legalName, b.legalAddress].filter(Boolean).join(", ") : none],
          b.address !== null && ["Shop", b.address],
          ["Phone", b.phone ? w.phoneNumber(b.phone) : none],
          ["Coffees", coffees],
          [
            "Roast days",
            p.roastDays.length === 0 ? (
              none
            ) : (
              <span key="d">
                {p.roastDays.map((d) => (
                  <span key={d.weekday} style={{ display: "block" }}>
                    {w.roastDayInWords(d)}
                  </span>
                ))}
              </span>
            ),
          ],
          ["Pickup and shipping", ways.length === 0 ? none : ways.join(". ")],
          ["Page", `${w.count(p.page.photos, "photo")}${p.page.story ? ", with a story" : ", no story yet"}`],
          b.needsTaxAccount && [`${w.stateName(b.region)} tax account`, b.taxAccount ?? none],
          [
            `Sales tax in ${tax.town ?? "its town"}`,
            <span key="t">
              {town}. <Inline to={paths.admin("cities")}>Change it</Inline>
            </span>,
          ],
          [
            "Agreement",
            a
              ? `Signed ${day(a.on)} by ${a.name}, ${a.title}${a.isNewest ? "" : ". There is a newer version"}`
              : none,
          ],
          [
            "Bank",
            bank.connected
              ? `Connected${bank.last4 ? `, ending in ${bank.last4}` : ""}`
              : `${bank.begun ? "Begun, not finished" : "Not connected"}. ${
                  bank.firstOrderOn
                    ? `First order ${day(bank.firstOrderOn)}, so until ${w.monthDay(w.plusDays(bank.firstOrderOn, bank.days))}`
                    : `They have until ${bank.days} days after the first order`
                }`,
          ],
          [
            "Is it still right?",
            p.details
              ? p.details.answeredOn
                ? `Answered ${w.monthDayYear(p.details.answeredOn)}`
                : `Asked ${w.monthDayYear(p.details.askedOn)}, no answer yet`
              : "We ask every January",
          ],
        ]}
      />
    </Stack>
  );
}

const ROLES = { owner: "Owner", manager: "Manager", staff: "Staff", accountant: "Accountant" } as const;

const Side = ({ page: p, mayAll }: { readonly page: OurShopPage; readonly mayAll: boolean }) => (
  <Stack gap={16}>
    <PlanForm key={JSON.stringify([p.plan, p.given])} page={p} mayAll={mayAll} />
    <Panel>
      <Stack gap={6}>
        <SmallTitle as="h2">People</SmallTitle>
        {p.team.length === 0 ? <Muted size={14}>Nobody is on its team.</Muted> : null}
        {p.team.map((m) => (
          <Text key={m.id} size={15}>
            <Inline to={paths.admin(`customers/${m.id}`)}>{m.name || m.email}</Inline>, {lower(ROLES[m.role])}
            <br />
            <Muted size={14}>{m.email}</Muted>
          </Text>
        ))}
      </Stack>
    </Panel>
    <Panel>
      <Stack gap={8}>
        <SmallTitle as="h2">Which license is right?</SmallTitle>
        <Facts
          rows={[
            ...p.hints.map((h): [string, string] => [h.place, h.paper]),
            ["Elsewhere", "Ask the town or the county"],
          ]}
        />
        <Muted size={14}>
          One for wholesale alone is not enough: people at home buy here. If the new paper is late, the
          receipt for the renewal carries the old one {RECEIPT_DAYS} days further.
        </Muted>
      </Stack>
    </Panel>
    <IfItGoesWrong page={p} mayAll={mayAll} />
    <Stack gap={10}>
      {p.isListed ? (
        <ButtonLink look="second" full to={paths.roaster(p.market.slug, p.slug)}>
          See their page
        </ButtonLink>
      ) : null}
      <ButtonLink look="second" full to={paths.admin("orders", { shop: p.slug })}>
        Their orders
      </ButtonLink>
      <ButtonLink look="second" full to={paths.admin(`listings/${p.slug}`)}>
        Their listing
      </ButtonLink>
    </Stack>
  </Stack>
);

const History = ({ page: p }: { readonly page: OurShopPage }) =>
  p.history.length === 0 ? null : (
    <Stack gap={12} as="section">
      <Title>What we did</Title>
      <Facts
        rows={p.history.map((h) => [
          `${w.lately(h.at, p.timeZone, p.today)}, ${w.firstName(h.by)}`,
          `${w.sentence(w.didWhat(h))}${h.because ? `: “${h.because}”` : ""}`,
        ])}
      />
    </Stack>
  );
