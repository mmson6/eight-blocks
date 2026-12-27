import { getDetailsCheck } from "@eightblocks/contracts";
import { ButtonLink, Lined, Lines, Muted, Note, SmallTitle, Split, Stack, Text } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import { ShopPage } from "../../../../src/frames/shop";
import { paths } from "../../../../src/paths";
import { askForPage } from "../../../../src/server/api";
import { leads, only, type ShopParams, workFor } from "../../../../src/server/work";
import { StillRight } from "../../../../src/team/still-right";

export const metadata: Metadata = { title: "Is this still right?" };

const Beside = ({ title, children }: { readonly title: string; readonly children: ReactNode }) => (
  <Lined className="lined--stack">
    <SmallTitle as="h2">{title}</SmallTitle>
    <Muted as="p">{children}</Muted>
  </Lined>
);

/** Once a year, because the law wants it from every marketplace (Web 9.9). */
export default async function Page({ params }: ShopParams) {
  const { slug } = await params;
  const work = await workFor(slug, "check");
  only(leads(work));
  const d = await askForPage(getDetailsCheck, { params: { shop: slug } }, paths.shop(slug, "check"));
  const owner = work.role === "owner";
  const { today } = work;
  const lines: readonly (readonly [
    name: string,
    value: string | null,
    page: string,
    ownersOnly?: boolean,
  ])[] = [
    ["Legal name", d.legalName, "open/business"],
    ["Address", d.address, "pickup"],
    ["Phone", d.phone && w.phoneNumber(d.phone), "page"],
    ["Email", d.email, "team"],
    ["Bank", d.bankLast4 && `Account ending ${d.bankLast4}`, "open/bank", true],
    [
      "Food license",
      d.license &&
        (d.license.until ? `Valid until ${w.monthDayYear(d.license.until)}` : "No end on the paper"),
      "open/business",
    ],
  ];
  return (
    <ShopPage
      work={work}
      on={owner ? "Team" : "Alerts"}
      back="team"
      title="Is this still right?"
      sub={`Once a year. Today is ${w.dayWithYear(today)}`}
    >
      <Split
        width={340}
        gap={[32, 56]}
        side={
          <Stack gap={16}>
            {d.open ? (
              <Beside title={`Please answer by ${w.day(d.open.answerBy, today)}`}>
                Then we ask once more. Without an answer by {w.day(d.open.holdsFrom, today)} new orders wait
                until we have it. What is paid goes on.
              </Beside>
            ) : null}
            <Beside title="Something changed?">
              A new address needs the new license. Your tax number and your bank are with Stripe. We never see
              the numbers.
            </Beside>
            <Beside title="Why we ask">
              The law wants it from every marketplace, once a year, for shops with 200 orders and $5,000 here.
              We ask everybody, so nobody has to count.
            </Beside>
          </Stack>
        }
      >
        <Stack gap={[24, 32]}>
          {d.answered && !d.open ? (
            <Note kind="calm" title={`${d.answered.by} said yes on ${w.day(d.answered.on, today)}`}>
              <span>We ask again next January.</span>
            </Note>
          ) : (
            <Text as="p" size={17}>
              Your tax form for {d.year - (d.open ? 1 : 0)} is made with these lines.
            </Text>
          )}
          <Lines label="What we have about the business" className="rows--lined">
            {lines.map(([name, value, page, ownersOnly]) => (
              <li key={name}>
                <span className="rows__words">
                  <Muted size={14}>{name}</Muted>
                  <Text strong className="t--break" {...(value ? {} : { tone: "warning" as const })}>
                    {value ?? "Missing"}
                  </Text>
                </span>
                {ownersOnly && !owner ? null : (
                  <ButtonLink look="second" small to={paths.shop(slug, page)} label={`Change: ${name}`}>
                    Change
                  </ButtonLink>
                )}
              </li>
            ))}
          </Lines>
          {d.open ? (
            owner ? (
              <StillRight shop={slug} />
            ) : (
              <Muted as="p">Only an owner can say yes to it.</Muted>
            )
          ) : null}
        </Stack>
      </Split>
    </ShopPage>
  );
}
