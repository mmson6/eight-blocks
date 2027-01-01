import { listCompanies, lookAtCompanyInvite } from "@eightblocks/contracts";
import { ButtonLink, P, Stack, ToolTitle } from "@eightblocks/ui";
import type { Metadata } from "next";
import { JoinCompany } from "../../../../src/business/join";
import { BarePage } from "../../../../src/frames/site";
import { paths } from "../../../../src/paths";
import { ask, askForPage } from "../../../../src/server/api";
import { visitor } from "../../../../src/server/visitor";

export const metadata: Metadata = { title: "Order for a business", robots: { index: false } };

/** Behind the link of an email: a colleague, or a roaster who typed the business in. */
export default async function Page({ params }: { readonly params: Promise<{ token: string }> }) {
  const { token } = await params;
  const here = `/business/join/${token}`;
  const invite = await askForPage(lookAtCompanyInvite, { params: { token } }, here);
  const { me } = await visitor();
  const { company, shop, person } = invite;
  const known = me && shop ? (await ask(listCompanies, {})).companies : [];
  if (invite.state.is === "accepted") {
    return (
      <BarePage max={560}>
        <Stack gap={[18, 24]}>
          <ToolTitle>This link was used</ToolTitle>
          <P>
            It worked once, for whoever opened it first. If that was you, go on. If not, ask{" "}
            {person ?? "somebody"} at {company} for a new one.
          </P>
          <ButtonLink full to={me ? paths.business(invite.slug, "order") : paths.signIn(paths.business())}>
            {me ? `Open ${company}` : "Sign in"}
          </ButtonLink>
        </Stack>
      </BarePage>
    );
  }
  return (
    <BarePage max={560}>
      <Stack gap={[18, 24]}>
        <ToolTitle>Order coffee for {company}</ToolTitle>
        <P>
          {shop
            ? `${shop} takes your orders here now: your prices, your regular orders, and every invoice in one place. You pay ${shop} the way you do today.`
            : `${person ?? "A colleague"} asks you to order for ${company}, too. You see its orders and invoices, and can change them.`}
        </P>
        {me ? (
          <JoinCompany token={token} company={company} email={me.email} known={known} />
        ) : (
          <ButtonLink full to={paths.signIn(here)}>
            Sign in to go on
          </ButtonLink>
        )}
      </Stack>
    </BarePage>
  );
}
