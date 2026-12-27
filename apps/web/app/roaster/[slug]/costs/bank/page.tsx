import { getBankPage } from "@eightblocks/contracts";
import { ButtonLink, Muted, P, Panel, Row, SmallTitle, Split, Stack } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import { ShopPage } from "../../../../../src/frames/shop";
import { BankPayments } from "../../../../../src/numbers/bank-payments";
import { paths } from "../../../../../src/paths";
import { askForPage } from "../../../../../src/server/api";
import { leads, only, type ShopParams, seesMoney, workFor } from "../../../../../src/server/work";

export const metadata: Metadata = { title: "What was this for?" };

/** Payments that left the bank, until somebody has said what they were for (Web 17.9). */
export default async function Page({ params }: ShopParams) {
  const { slug } = await params;
  const work = await workFor(slug, "costs/bank");
  only(seesMoney(work));
  const p = await askForPage(getBankPage, { params: { shop: slug } }, paths.shop(slug, "costs/bank"));
  const changes = leads(work);
  const count = p.payments.length;
  return (
    <ShopPage
      work={work}
      on="Costs"
      back="costs"
      title={
        p.accounts.length === 0
          ? "Your bank is not connected"
          : count === 0
            ? "Every payment has its word"
            : "What was this for?"
      }
      sub={
        count > 0
          ? `${w.sentence(w.count(count, "payment"))} left your bank, and we do not know what ${count === 1 ? "it was" : "they were"} for`
          : undefined
      }
    >
      <Split
        width={340}
        gap={[32, 56]}
        side={
          p.accounts.length > 0 ? (
            <Stack gap={16}>
              <Panel>
                <Stack gap={8}>
                  <SmallTitle>
                    {p.accounts.length === 1
                      ? "The account"
                      : `${w.sentence(w.numberWord(p.accounts.length))} accounts`}
                  </SmallTitle>
                  {p.accounts.map((a) => (
                    <Muted key={a.id}>
                      {a.name}
                      {a.lastAt
                        ? `. Read ${w.when(w.dayAt(a.lastAt, work.timeZone), work.today)}, ${w.time(a.lastAt, work.timeZone)}`
                        : ""}
                    </Muted>
                  ))}
                  {p.balance ? (
                    <Muted>
                      In {p.accounts.length === 1 ? "it" : "them"} on {w.monthDay(p.balance.on)}:{" "}
                      {w.usd(p.balance.cents)}
                    </Muted>
                  ) : null}
                </Stack>
              </Panel>
              <Panel>
                <Stack gap={8}>
                  <SmallTitle>What is not a cost</SmallTitle>
                  <Muted>
                    The bill of your credit card, and money you move to another account. What you bought with
                    the card is the cost. Connect the card too, and each purchase shows up here.
                  </Muted>
                </Stack>
              </Panel>
            </Stack>
          ) : null
        }
      >
        {p.accounts.length === 0 ? (
          <Stack gap={20}>
            <P>
              Connect it, and what you pay shows up among your costs by itself. We can look at the account,
              and never move money.
            </P>
            <Row>
              <ButtonLink to={paths.shop(slug, "review/sources")}>Where your numbers come from</ButtonLink>
            </Row>
          </Stack>
        ) : count === 0 ? (
          <Stack gap={20}>
            <P>New payments come in every hour. Those of a payee you know already need nothing from you.</P>
            <Row>
              <ButtonLink to={paths.shop(slug, "costs")}>Where the money went</ButtonLink>
            </Row>
          </Stack>
        ) : (
          <BankPayments shop={slug} payments={p.payments} changes={changes} today={work.today} />
        )}
      </Split>
    </ShopPage>
  );
}
