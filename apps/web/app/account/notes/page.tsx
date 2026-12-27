import { listNotes } from "@eightblocks/contracts";
import { ButtonLink, Muted, P, Stack } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import { AccountPage } from "../../../src/frames/account";
import { Notes } from "../../../src/friends/notes";
import { paths } from "../../../src/paths";
import { askForPage } from "../../../src/server/api";
import { visitor } from "../../../src/server/visitor";

export const metadata: Metadata = { title: "My coffee notes", robots: { index: false } };

/** Web 12.8 */
export default async function Page() {
  const [{ market }, page] = await Promise.all([visitor(), askForPage(listNotes, {}, paths.notes)]);
  const { coffees } = page;
  return (
    <AccountPage
      on="Coffee notes"
      here={paths.notes}
      title="What I have tried"
      sub={
        coffees.length > 0
          ? w.triedSay({ coffees: coffees.length, shops: page.shops, shopsHere: page.shopsHere })
          : "Nothing yet. What you buy stands here once you have it, and you can write down what you think of it."
      }
    >
      {coffees.length > 0 ? (
        <Stack gap={24}>
          <Notes coffees={coffees} />
          <Muted as="p" size={14}>
            Only you see your notes. A roaster sees how many people would buy a coffee again, and only from
            five on. Never who.
          </Muted>
        </Stack>
      ) : (
        <P>
          <ButtonLink to={paths.coffees(market.slug)}>See coffee near you</ButtonLink>
        </P>
      )}
    </AccountPage>
  );
}
