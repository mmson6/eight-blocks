import { listTalks } from "@eightblocks/contracts";
import type { Metadata } from "next";
import { SitePage } from "../../../src/frames/site";
import { Talks } from "../../../src/help/talks";
import { paths } from "../../../src/paths";
import { askForPage } from "../../../src/server/api";
import { visitor } from "../../../src/server/visitor";

export const metadata: Metadata = { title: "Talking with us", robots: { index: false } };

/** Everything somebody has asked us, the newest first. The email with an answer leads here. */
export default async function TalksPage() {
  const [{ talks }, { market }] = await Promise.all([askForPage(listTalks, {}, paths.talk), visitor()]);
  return (
    <SitePage back={paths.help} max={620}>
      <Talks first={talks} answerHours={market.promises.answerHours} />
    </SitePage>
  );
}
