import { getRegularCosts } from "@eightblocks/contracts";
import {
  ButtonLink,
  Halves,
  Icon,
  Inline,
  Line,
  Lines,
  Muted,
  P,
  Row,
  Stack,
  Table,
  TextLink,
  Title,
} from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import { ShopPage } from "../../../../../src/frames/shop";
import { WorthALook } from "../../../../../src/numbers/worth-a-look";
import { paths } from "../../../../../src/paths";
import { askForPage } from "../../../../../src/server/api";
import { leads, only, type ShopParams, seesMoney, workFor } from "../../../../../src/server/work";

export const metadata: Metadata = { title: "Regular costs" };

/** Rent, wages, and everything that comes back by itself (Web 17.4). */
export default async function Page({ params }: ShopParams) {
  const { slug } = await params;
  const work = await workFor(slug, "costs/regular");
  only(seesMoney(work));
  const p = await askForPage(getRegularCosts, { params: { shop: slug } }, paths.shop(slug, "costs/regular"));
  const changes = leads(work);
  const edit = (page: string, id: string, name: string) =>
    changes ? (
      <ButtonLink key="edit" look="second" small to={paths.shop(slug, page, { id })} label={`Edit ${name}`}>
        Edit
      </ButtonLink>
    ) : null;
  const next = (on: string | null) =>
    on === null ? "" : on.slice(0, 4) === work.today.slice(0, 4) ? w.monthDay(on) : w.monthDayYear(on);
  const isEmpty = p.rows.length === 0 && p.lasting.length === 0 && p.later.length === 0;
  /** "From May 1 $2,700.00", with a way to it. */
  const after = (t: (typeof p.rows)[number]["followedBy"]) => {
    if (!t) return null;
    const words = `From ${next(t.from)} ${w.usd(t.cents)}`;
    return changes ? (
      <Inline to={paths.shop(slug, "costs/regular/edit", { id: t.id })}>{words}</Inline>
    ) : (
      words
    );
  };
  return (
    <ShopPage
      work={work}
      on="Costs"
      tab="costs/regular"
      title={p.title}
      sub="Rent, wages, and everything that comes back by itself"
      actions={
        changes ? (
          <ButtonLink small to={paths.shop(slug, "costs/regular/edit")}>
            <Icon name="plus" size={18} />
            Add a regular cost
          </ButtonLink>
        ) : null
      }
    >
      <Stack gap={[40, 60]}>
        {isEmpty ? (
          <Stack gap={20}>
            <P style={{ maxWidth: 640 }}>
              Type the rent, the wages, and the bills that come back. From them we know what the shop costs
              before the first bag is sold, and how many bags pay for it.
            </P>
            {changes ? (
              <Row>
                <ButtonLink to={paths.shop(slug, "review/start/shop")}>Type them all at once</ButtonLink>
              </Row>
            ) : null}
          </Stack>
        ) : (
          <Table
            caption="Regular costs"
            columns={[
              { name: "What", width: "26%" },
              { name: "Amount", right: true },
              { name: "How often" },
              { name: "Next" },
              { name: "In a week", right: true },
              { name: <span className="sr-only">Edit</span>, right: true },
            ]}
            rows={[
              ...p.rows.map((r) => {
                const amount = r.bills > 0 ? `About ${w.whole(r.cents)}` : w.usd(r.cents);
                return {
                  key: r.id,
                  cells: [
                    <Stack key="name" gap={0}>
                      <span>{r.name}</span>
                      {r.bills > 0 ? <Muted size={14}>Average of {w.count(r.bills, "bill")}</Muted> : null}
                      {r.followedBy ? <Muted size={14}>{after(r.followedBy)}</Muted> : null}
                    </Stack>,
                    amount,
                    w.every(r.every),
                    next(r.nextOn),
                    w.dollars(r.week),
                    edit("costs/regular/edit", r.id, r.name),
                  ],
                  phone: {
                    title: r.name,
                    sub: (
                      <>
                        {amount} {w.every(r.every).toLowerCase()}
                        {r.followedBy ? (
                          <>. {after(r.followedBy)}</>
                        ) : r.nextOn ? (
                          `, next ${next(r.nextOn)}`
                        ) : (
                          ""
                        )}
                      </>
                    ),
                    value: w.dollars(r.week),
                    under: "a week",
                    action: edit("costs/regular/edit", r.id, r.name),
                  },
                };
              }),
              ...p.lasting.map((l) => ({
                key: l.id,
                cells: [
                  l.name,
                  w.usd(l.cents),
                  `Over ${w.count(l.years, "year")}`,
                  `Since ${w.monthDayYear(l.since)}`,
                  w.dollars(l.week),
                  edit("costs/add", l.id, l.name),
                ],
                phone: {
                  title: l.name,
                  sub: `${w.usd(l.cents)} over ${w.count(l.years, "year")}`,
                  value: w.dollars(l.week),
                  under: "a week",
                  action: edit("costs/add", l.id, l.name),
                },
              })),
            ]}
            foot={["Together", "", "", "", w.whole(p.weekCents), ""]}
          />
        )}
        {p.later.length > 0 ? (
          <Stack gap={12} as="section">
            <Title>Begins later</Title>
            <Lines label="Begins later">
              {p.later.map((r) => (
                <Line
                  key={r.id}
                  title={r.name}
                  sub={`${w.every(r.every)}, from ${next(r.from)}`}
                  value={w.usd(r.cents)}
                >
                  {edit("costs/regular/edit", r.id, r.name)}
                </Line>
              ))}
            </Lines>
          </Stack>
        ) : null}
        {p.own.length > 0 ? (
          <Stack gap={12} as="section">
            <Title>Leaves the bank, and is no cost</Title>
            <Lines label="Leaves the bank, and is no cost">
              {p.own.map((r) => (
                <Line
                  key={r.id}
                  title={r.name}
                  sub={
                    <>
                      {w.every(r.every)}
                      {r.followedBy ? (
                        <>. {after(r.followedBy)}</>
                      ) : r.nextOn ? (
                        `, next ${next(r.nextOn)}`
                      ) : (
                        ""
                      )}
                    </>
                  }
                  value={w.usd(r.cents)}
                >
                  {edit("costs/regular/edit", r.id, r.name)}
                </Line>
              ))}
            </Lines>
          </Stack>
        ) : null}
        <Halves>
          <Stack gap={12}>
            <Title>Before the first bag is sold</Title>
            <P>
              These costs run every day, open or closed. Spread over the year they come to a fixed amount for
              each week. That is why a bill that comes once a year does not make its month look bad.
            </P>
            <Row>
              <TextLink to={paths.shop(slug, "review/bags")}>How many bags pay for it?</TextLink>
            </Row>
          </Stack>
          <Stack gap={12}>
            <Title>Your own pay is not in here</Title>
            <P>
              What you take out for yourselves is not a cost of the shop. It comes out of what you kept. In
              the cash plan it counts, because the money does leave the bank.
            </P>
          </Stack>
        </Halves>
        <WorthALook shop={slug} look={p.look} mayAnswer={changes} />
      </Stack>
    </ShopPage>
  );
}
