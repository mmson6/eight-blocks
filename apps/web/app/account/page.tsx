import { getAccount, getTaste } from "@eightblocks/contracts";
import { ButtonLink, P, Rule, SmallTitle, Stack, Title } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import { CopyOfData, DetailsForm, WaysToSignIn } from "../../src/account/details";
import { AccountMenu, AccountPage } from "../../src/frames/account";
import { paths } from "../../src/paths";
import { askForPage } from "../../src/server/api";
import { YourTaste } from "../../src/taste/yours";

export const metadata: Metadata = { title: "Your account", robots: { index: false } };

const EMAILS = {
  roast_days: "roast days",
  new_coffee: "new coffee",
  openings: "openings near you",
  one_question: "one question",
} as const;

/** Details, and on a phone the menu of the account above them (Web 4.3). */
export default async function Page({
  searchParams,
}: {
  readonly searchParams: Promise<{ with?: string; error?: string }>;
}) {
  const q = await searchParams;
  const [a, taste] = await Promise.all([
    askForPage(getAccount, {}, paths.account),
    askForPage(getTaste, {}, paths.account),
  ]);
  const failed = q.error && (q.with === "apple" || q.with === "google") ? q.with : null;
  const emails = (Object.keys(EMAILS) as (keyof typeof EMAILS)[]).filter((t) => a.emails[t]);
  const title = a.name || "Your account";
  return (
    <AccountPage on="Details" here={paths.account} title="Details" menu={{ title, sub: a.email }}>
      <Stack gap={28}>
        <AccountMenu
          rows={[
            {
              title: "Orders",
              sub:
                a.ordersOnTheWay > 0
                  ? `${a.ordersOnTheWay} on the way`
                  : "What you bought, and buying it again",
              to: paths.orders,
              icon: "box",
            },
            {
              title: "Points",
              sub:
                a.points > 0
                  ? `${w.points(a.points)}, ${w.usd(a.pointsWorthCents)}`
                  : "You get some with every coffee",
              to: paths.points,
              icon: "star",
            },
            {
              title: "Coffee notes",
              sub: "What you have tried, and what you thought",
              to: paths.notes,
              icon: "edit",
            },
            {
              title: "Following",
              sub: a.following > 0 ? w.count(a.following, "roaster") : "Hear before a roaster roasts",
              to: paths.following,
              icon: "bean",
            },
            {
              title: "Addresses and cards",
              sub:
                a.addresses > 0
                  ? `${w.count(a.addresses, "address", "addresses")}, and your cards`
                  : "Where your boxes go",
              to: paths.addresses,
              icon: "card",
            },
            {
              title: "Emails",
              sub:
                emails.length > 0
                  ? w.sentence(emails.map((t) => EMAILS[t]).join(", "))
                  : "Only about your orders",
              to: paths.emails,
              icon: "mail",
            },
            {
              title: "Bring a friend",
              sub: "Both of you get points",
              to: paths.invite,
              icon: "gift",
            },
            { title: "Help", sub: "Pickup, refunds, freshness", to: paths.help, icon: "alert" },
          ]}
        />
        <div className="on-phone">
          <Title>Your details</Title>
        </div>
        <DetailsForm key={a.email} name={a.name} email={a.email} />
        <Rule />
        <WaysToSignIn
          email={a.email}
          ways={a.ways}
          here={a.here}
          others={a.others.map((o) => o.device)}
          failed={failed}
        />
        <Rule />
        <YourTaste taste={taste} />
        <Rule />
        <CopyOfData email={a.email} />
        <Rule />
        <Stack gap={12}>
          <SmallTitle>Delete your account</SmallTitle>
          <P size={16}>
            Removes your name, addresses, and cards. Order amounts stay in our books without your name, as tax
            law requires.
          </P>
          <div>
            <ButtonLink look="danger" small to={paths.leaving}>
              Delete my account
            </ButtonLink>
          </div>
        </Stack>
      </Stack>
    </AccountPage>
  );
}
