import { lookAtLeaving } from "@eightblocks/contracts";
import { FORGET_AFTER_DAYS } from "@eightblocks/core/live";
import { ButtonLink, Inline, P, Stack, ToolTitle } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import { LeaveForm } from "../../../src/account/leave-form";
import { SitePage } from "../../../src/frames/site";
import { paths } from "../../../src/paths";
import { askForPage } from "../../../src/server/api";

export const metadata: Metadata = { title: "Delete your account", robots: { index: false } };

/** What goes today, and what an open order still needs (Web 4.7). */
export default async function Page() {
  const { onTheWay, notFinished, owns, endsFor } = await askForPage(lookAtLeaving, {}, paths.leaving);
  const [shop] = owns;
  if (shop) {
    return (
      <SitePage back={paths.account} max={620}>
        <Stack gap={[20, 28]}>
          <ToolTitle>{shop.name} needs an owner</ToolTitle>
          <P>
            You are the only owner of {w.list(owns.map((s) => s.name))}. Hand{" "}
            {owns.length === 1 ? "it" : "them"} to somebody else, or stop selling here. Then you can delete
            your account.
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
          {onTheWay + notFinished > 0
            ? `${whatWaits(onTheWay, notFinished)} We keep your name, email, and address for ${onTheWay + notFinished === 1 ? `it until ${FORGET_AFTER_DAYS} days after` : `them until ${FORGET_AFTER_DAYS} days after the last one`}. Everything else goes today.`
            : "Your name, email, addresses, cards, notes, and the roasters you follow go today. Only the amounts of your orders stay in our books, without your name, because tax law wants them."}
        </P>
        {endsFor.length > 0 ? (
          <P>
            Nobody else orders for {w.list(endsFor.map((c) => c.name))}.{" "}
            {endsFor.length === 1 ? "Its" : "Their"} regular orders end today, and an invoice that is open is
            still due. If {endsFor.length === 1 ? "it" : "that"} should go on,{" "}
            <Inline to={paths.business(endsFor[0]?.slug ?? "", "details")}>invite a colleague first</Inline>.
          </P>
        ) : null}
        <LeaveForm />
      </Stack>
    </SitePage>
  );
}

/** Coffee that is on its way still arrives, and so do our answer to a report and money that goes back. */
function whatWaits(onTheWay: number, notFinished: number): string {
  if (notFinished === 0)
    return `You have ${w.count(onTheWay, "order")} on the way. ${onTheWay === 1 ? "It still arrives" : "They still arrive"}.`;
  return `You have ${w.count(onTheWay + notFinished, "order")} that ${onTheWay + notFinished === 1 ? "is" : "are"} not finished. Your coffee, our answers, and money that goes back to you still arrive.`;
}
