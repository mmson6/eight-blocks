import { getBank } from "@eightblocks/contracts";
import { isNotOpenYet } from "@eightblocks/core/live";
import { Amount, Muted, Panel, Stack, Text } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import { SetupPage } from "../../../../../src/frames/setup";
import { paths } from "../../../../../src/paths";
import { askForPage } from "../../../../../src/server/api";
import { only, type ShopParams, workFor } from "../../../../../src/server/work";
import { BankForm } from "../../../../../src/setup/bank-form";

export const metadata: Metadata = { title: "Connect a bank account" };

/** Web 6.8. Only an owner says where the money goes. */
export default async function Page({ params }: ShopParams) {
  const { slug } = await params;
  const work = await workFor(slug, "open/bank");
  only(work.can.owner);
  const bank = await askForPage(getBank, { params: { shop: slug } }, paths.shop(slug, "open/bank"));
  const back = isNotOpenYet(work.state) ? "open" : "payouts";
  const day = (on: string) => w.day(on, work.today);
  return (
    <SetupPage
      work={work}
      title="Where should we send your money?"
      sub="Stripe runs our payouts. They ask who owns the business and where to send money. We never see your bank or tax numbers."
      back={back}
    >
      <Stack gap={24}>
        {!bank.ready && bank.waitingCents > 0 ? (
          <Panel>
            <div className="row row--between row--wrap" style={{ gap: 12 }}>
              <Stack>
                <Muted>Waiting for you</Muted>
                <Amount size={34}>{w.usd(bank.waitingCents)}</Amount>
              </Stack>
              <Text size={15} style={{ maxWidth: 260 }}>
                Connect by {day(bank.next.by)} and it arrives {day(bank.next.arrives)}.
              </Text>
            </div>
          </Panel>
        ) : null}
        <BankForm shop={slug} bank={bank} back={back} />
        {bank.ready ? null : (
          <Muted as="p" style={{ maxWidth: 560 }}>
            {bank.pausesOn
              ? `If no bank is here by ${day(bank.pausesOn)}, ${w.span(bank.days)} after your first order, new orders pause.`
              : `You can open without a bank. It has to be here ${w.span(bank.days)} after your first order, or new orders pause.`}{" "}
            The money stays yours, and paid orders go on.
          </Muted>
        )}
      </Stack>
    </SetupPage>
  );
}
