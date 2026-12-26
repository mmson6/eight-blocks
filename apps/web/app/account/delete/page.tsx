import { lookAtLeaving } from "@hereabouts/contracts";
import { ButtonLink, Inline, P, Stack, ToolTitle } from "@hereabouts/ui";
import * as w from "@hereabouts/words";
import type { Metadata } from "next";
import { LeaveForm } from "../../../src/account/leave-form";
import { SitePage } from "../../../src/frames/site";
import { paths } from "../../../src/paths";
import { askForPage } from "../../../src/server/api";

export const metadata: Metadata = { title: "Delete your account", robots: { index: false } };

/** What goes today, and what an open order still needs (Web 4.7). */
export default async function Page() {
  const { onTheWay, owns, endsFor } = await askForPage(lookAtLeaving, {}, paths.leaving);
  const [shop] = owns;
  if (shop) {
    return (
      <SitePage back={paths.account} max={620}>
        <Stack gap={[20, 28]}>
          <ToolTitle>{shop.name} needs an owner</ToolTitle>
          <P>
            You are the only owner of {w.list(owns.map((s) => s.name))}. Hand it to somebody else, or stop
            selling here. Then you can delete your account.
          </P>
          <Stack gap={10}>
            <ButtonLink full to={paths.shop(shop.slug, "team")}>
              Hand it over
            </ButtonLink>
            <ButtonLink full look="second" to={paths.shop(shop.slug, "leave")}>
              Stop selling here
            </ButtonLink>
            <ButtonLink full look="second" to={paths.account}>
              Keep my account
            </ButtonLink>
          </Stack>
        </Stack>
      </SitePage>
    );
  }
  return (
    <SitePage back={paths.account} max={620}>
      <Stack gap={[20, 28]}>
        <ToolTitle>Delete your account?</ToolTitle>
        <P>
          {onTheWay > 0
            ? `You have ${w.count(onTheWay, "order")} on the way. ${onTheWay === 1 ? "It still arrives" : "They still arrive"}. We keep your name, email, and address for ${onTheWay === 1 ? "it until 14 days after" : "them until 14 days after the last one"}. Everything else goes today.`
            : "Your name, email, addresses, cards, notes, and the roasters you follow go today. Only the amounts of your orders stay in our books, without your name, because tax law wants them."}
        </P>
        {endsFor.length > 0 ? (
          <P>
            Nobody else orders for {w.list(endsFor.map((c) => c.name))}. Its regular orders end today, and an
            invoice that is open is still due. If it should go on,{" "}
            <Inline to={paths.business(endsFor[0]?.slug ?? "", "details")}>invite a colleague first</Inline>.
          </P>
        ) : null}
        <LeaveForm />
      </Stack>
    </SitePage>
  );
}
