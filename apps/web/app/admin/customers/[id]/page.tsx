import { type Customer, getCustomer } from "@eightblocks/contracts";
import { REPORTS_COUNT_DAYS } from "@eightblocks/core/live";
import { ButtonLink, Facts, Inline, Muted, Note, Split, Stack, Table, Title } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import { OursPage } from "../../../../src/frames/ours";
import { CustomerSteps } from "../../../../src/ours/customer-steps";
import { FindCustomer } from "../../../../src/ours/customers";
import { PaymentStand, shopsOf } from "../../../../src/ours/payment-stand";
import { paths } from "../../../../src/paths";
import { type Words, word } from "../../../../src/server/order";
import { askOurs, ourMenu } from "../../../../src/server/ours";

export const metadata: Metadata = { title: "Customer" };

const SIGNS_IN = { code: "Email code", google: "Google", apple: "Apple", passkey: "Passkey" } as const;

/** Web 10.20 */
export default async function Page({
  params,
  searchParams,
}: {
  readonly params: Promise<{ readonly id: string }>;
  readonly searchParams: Words;
}) {
  const id = decodeURIComponent((await params).id);
  const write = await word(searchParams, "write");
  const c = await askOurs(getCustomer, { params: { id } }, paths.admin(`customers/${id}`));
  const { can } = await ourMenu();
  return (
    <OursPage
      on="Customers"
      title={c.name || c.email}
      sub={c.since ? `Customer since ${w.monthDayYear(c.since)}` : "Bought without an account"}
      actions={<FindCustomer q="" />}
      back="customers"
    >
      <Split width={320} gap={[28, 56]} side={<CustomerSteps customer={c} can={can} write={write ?? null} />}>
        <Stack gap={[28, 40]}>
          {c.stop ? (
            <Note kind="bad" title="Stopped: no new orders from this email" live={false}>
              {w.withDot(w.sentence(c.stop.because.trim()))} {c.stop.by},{" "}
              {w.latelyInText(c.stop.at, c.timeZone, c.today)}
            </Note>
          ) : null}
          <Known customer={c} />
          <Orders customer={c} />
        </Stack>
      </Split>
    </OursPage>
  );
}

function Known({ customer: c }: { readonly customer: Customer }) {
  const first = c.orders.at(-1);
  return (
    <Facts
      rows={[
        ["Email", c.emailFails ? `${c.email}, does not work` : c.email],
        c.hasAccount && ["Signs in with", c.signsInWith.map((s) => SIGNS_IN[s]).join(", ") || "Not yet"],
        [
          "Orders",
          c.ordersInAll === 0
            ? "None"
            : `${c.ordersInAll}, ${w.usd(c.spentCents)}${
                first && c.orders.length === c.ordersInAll
                  ? `, first on ${w.monthDay(w.dayAt(first.paidAt, c.timeZone), c.today)}`
                  : ""
              }`,
        ],
        c.regular.length > 0 && [
          "Regular orders",
          c.regular.map((r) => (
            <div key={r.id}>
              {w.count(r.quantity, "bag")} of {r.coffee}, {w.shortShop(r.shop)}, {w.everyWeeks(r.everyWeeks)}
              {r.paused ? ", paused" : ""}
            </div>
          )),
        ],
        c.points !== null && [
          "Points",
          `${w.points(c.points.now)}${c.points.coming > 0 ? `, and ${w.points(c.points.coming)} on the way` : ""}`,
        ],
        [
          `Reports, ${REPORTS_COUNT_DAYS} days`,
          c.reports.last90 === 0
            ? "None"
            : `${c.reports.last90}${c.reports.refunded > 0 ? `, ${c.reports.refunded} refunded` : ""}`,
        ],
        c.broughtBy.length > 0 && ["Brought by", broughtBy(c)],
        c.worksAt.length > 0 && [
          "Works at",
          c.worksAt.map((s, i) => (
            <span key={s.slug}>
              {i > 0 ? ", " : ""}
              <Inline to={paths.admin(`roasteries/${s.slug}`)}>{s.name}</Inline> ({s.role})
            </span>
          )),
        ],
      ]}
    />
  );
}

/** "Us at Blue Door and Cedar & Sons, their own link at North Branch" */
function broughtBy(c: Customer): string {
  const at = (by: "platform" | "roastery") =>
    w.list(c.broughtBy.filter((b) => b.by === by).map((b) => w.shortShop(b.shop)));
  const [us, link] = [at("platform"), at("roastery")];
  return w.sentence([us && `us at ${us}`, link && `their own link at ${link}`].filter(Boolean).join(", "));
}

const Orders = ({ customer: c }: { readonly customer: Customer }) => (
  <Stack gap={6} as="section">
    <Title>Orders</Title>
    {c.orders.length === 0 ? (
      <Muted as="p" size={16}>
        Nothing bought yet.
      </Muted>
    ) : (
      <Table
        caption="Their orders"
        columns={[
          { name: "Order", width: "20%" },
          { name: "Roasteries", width: "40%" },
          { name: "Paid", width: "18%", right: true },
          { name: "Status", width: "22%" },
        ]}
        rows={c.orders.map((p) => ({
          key: p.number,
          cells: [
            <Inline key="n" to={paths.admin(`orders/${p.number}`)}>
              {p.number}
            </Inline>,
            shopsOf(p),
            w.usd(p.paidCents),
            <PaymentStand key="s" state={p.state} />,
          ],
          phone: {
            title: `${p.number}, ${w.usd(p.paidCents)}`,
            sub: `${p.shops.map(w.shortShop).join(", ")}, ${w.PAYMENT_STATES[p.state].toLowerCase()}`,
            action: (
              <ButtonLink
                look="second"
                small
                to={paths.admin(`orders/${p.number}`)}
                label={`Open ${p.number}`}
              >
                Open
              </ButtonLink>
            ),
          },
        }))}
      />
    )}
    {c.ordersInAll > c.orders.length ? (
      <Muted>
        The last {c.orders.length} of {c.ordersInAll}.{" "}
        <Inline to={paths.admin("orders", { q: c.email })}>All of them</Inline>
      </Muted>
    ) : null}
  </Stack>
);
