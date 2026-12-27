import { getOurMoney } from "@eightblocks/contracts";
import { ButtonLink, Muted, Note, Row, Stack, Text, TextLink, Tiles, Title } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import { OursPage } from "../../../src/frames/ours";
import { BooksDiffer } from "../../../src/ours/money/differ";
import { MoneyFile } from "../../../src/ours/money/file";
import { Entries, FindEntries } from "../../../src/ours/money/table";
import { paths } from "../../../src/paths";
import { askOurs, ourMenu } from "../../../src/server/ours";

export const metadata: Metadata = { title: "Money" };

interface Asked {
  readonly searchParams: Promise<{ readonly before?: string; readonly number?: string }>;
}

/** Web 10.15 */
export default async function Page({ searchParams }: Asked) {
  const { before, number } = await searchParams;
  const only = number?.trim().slice(0, 20) || undefined;
  const query = { ...(before ? { before } : {}), ...(only ? { number: only } : {}) };
  const here = paths.admin("money");
  const [p, { can }] = await Promise.all([askOurs(getOurMoney, { query }, here), ourMenu()]);
  const month = w.monthName(`${p.ours.month}-01`);
  const taxOwner =
    p.tax.usCents === 0
      ? "The shops file it"
      : p.tax.shopsCents === 0
        ? "We file it"
        : "The shops file some, we the rest";
  return (
    <OursPage
      on="Money"
      title="Money"
      {...(p.months.length > 0 ? { actions: <MoneyFile months={p.months} /> } : {})}
    >
      <Stack gap={[24, 28]}>
        <Tiles
          tiles={[
            { name: "Held for roasteries", value: w.usd(p.heldCents), sub: "Until picked up or shipped" },
            {
              name: `Going out ${w.day(p.goingOut.day, p.today)}`,
              value: w.usd(p.goingOut.cents),
              sub: p.payouts.on ? w.count(p.goingOut.shops, "roastery", "roasteries") : "Stopped",
            },
            {
              name: "Sales tax, set aside",
              value: w.usd(p.tax.shopsCents + p.tax.usCents),
              sub: taxOwner,
            },
            { name: `Ours, ${month} so far`, value: w.usd(p.ours.cents), sub: "After discounts and refunds" },
          ]}
        />
        <BooksDiffer page={p} mayAll={can === "everything"} />
        <Stack gap={14} as="section">
          <Title>{only ? `Everything about ${only.toUpperCase()}` : "Every movement"}</Title>
          <FindEntries first={only ?? ""} />
          {p.entries.length === 0 ? (
            <Text>{only ? "Nothing in the books has this number." : "No money has moved yet."}</Text>
          ) : (
            <Entries page={p} />
          )}
          <Row gap={10} wrap>
            {before || only ? (
              <ButtonLink
                look="second"
                small
                to={before && only ? paths.admin("money", { number: only }) : here}
              >
                {before ? "Newest" : "All of them"}
              </ButtonLink>
            ) : null}
            {p.next ? (
              <ButtonLink
                look="second"
                small
                to={paths.admin("money", { before: p.next, ...(only ? { number: only } : {}) })}
              >
                Older
              </ButtonLink>
            ) : null}
          </Row>
        </Stack>
        {p.states.map((s) => (
          <Note
            key={s.region}
            live={false}
            kind={!s.weFile && s.soldCents >= s.lineCents * 0.8 ? "look" : "calm"}
            title={`Sold through us in ${w.stateName(s.region)} in the last 12 months: ${w.price(s.soldCents)} of ${w.price(s.lineCents)}`}
          >
            <span>
              {s.weFile
                ? "We send the sales tax of this state ourselves, at the rate of the town the coffee goes to."
                : `Until ${w.price(s.lineCents)} the shops file the sales tax, and we send them what we set aside before it is due. From there on we have to file it ourselves, at the rate of the town the coffee goes to. We hear about it from ${w.price(s.lineCents * 0.8)} on, because registering takes time.`}{" "}
              <TextLink to={paths.admin("cities")}>Who files, city by city</TextLink>
            </span>
          </Note>
        ))}
        <Muted size={14}>
          An entry never changes. What was wrong is put right by another entry, so both stay here.
        </Muted>
      </Stack>
    </OursPage>
  );
}
