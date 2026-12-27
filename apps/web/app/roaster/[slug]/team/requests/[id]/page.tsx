import { getAccessRequest } from "@eightblocks/contracts";
import { Facts, Lined, Muted, SmallTitle, Split, Stack, Text } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import { ShopPage } from "../../../../../../src/frames/shop";
import { paths } from "../../../../../../src/paths";
import { askForPage } from "../../../../../../src/server/api";
import { only, workFor } from "../../../../../../src/server/work";
import { RequestForm } from "../../../../../../src/team/request-form";

export const metadata: Metadata = { title: "Someone asks for your page" };

const ANSWERED = {
  staff: "You said yes, as staff.",
  owner: "You said yes, as an owner.",
  unknown_person: "You said that you do not know this person.",
} as const;

/** Web 6.22 */
export default async function Page({ params }: { readonly params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await params;
  const here = `team/requests/${id}`;
  const work = await workFor(slug, here);
  only(work.role === "owner");
  const r = await askForPage(getAccessRequest, { params: { shop: slug, id } }, paths.shop(slug, here));
  const owner = r.says === "owner";
  const on = w.dayAt(r.askedAt, work.timeZone);
  const over = r.answer === null && r.answerBy <= work.now;
  return (
    <ShopPage
      work={work}
      on="Team"
      back="team"
      title={owner ? `${r.name} says this is their shop` : `${r.name} asks to join`}
      sub={`Someone asked for access to ${work.name}`}
    >
      <Split
        width={340}
        gap={[32, 56]}
        side={
          <Stack gap={16}>
            <Lined className="lined--stack">
              <SmallTitle as="h2">Nothing has changed</SmallTitle>
              <Muted as="p">
                Your page, your orders, and your bank account are exactly as they were. Nobody gets in without
                your yes.
              </Muted>
            </Lined>
            <Lined className="lined--stack">
              <SmallTitle as="h2">If you do not answer</SmallTitle>
              <Muted as="p">
                “I work there” ends{" "}
                {over ? "after that" : `on ${w.day(w.dayAt(r.answerBy, work.timeZone), work.today)}`}, without
                access. If someone says they own the business, a person here compares the license before
                anything happens, and calls you first.
              </Muted>
            </Lined>
          </Stack>
        }
      >
        <Stack gap={[24, 32]}>
          <Facts
            rows={[
              ["Says", owner ? "“I am the owner”" : "“I work there”"],
              [
                "Email",
                <span key="mail" className="t--break">
                  {r.email}
                </span>,
              ],
              ["Asked", `${w.sentence(w.when(on, work.today))}, ${w.time(r.askedAt, work.timeZone)}`],
              r.answer === null &&
                !over && ["Answer by", w.dayAndTime(r.answerBy, work.timeZone, work.today)],
            ]}
          />
          {r.answer ? (
            <Text as="p">{ANSWERED[r.answer]}</Text>
          ) : over ? (
            <Text as="p">The time to answer is over. Nobody got in.</Text>
          ) : (
            <RequestForm shop={slug} id={id} />
          )}
        </Stack>
      </Split>
    </ShopPage>
  );
}
