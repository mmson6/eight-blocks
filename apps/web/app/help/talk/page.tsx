import { listTalks } from "@hereabouts/contracts";
import type { Metadata } from "next";
import { SitePage } from "../../../src/frames/site";
import { Talks } from "../../../src/help/talks";
import { paths } from "../../../src/paths";
import { askForPage } from "../../../src/server/api";

export const metadata: Metadata = { title: "Talking with us", robots: { index: false } };

/** Everything somebody has asked us, the newest first. The email with an answer leads here. */
export default async function TalksPage() {
  const { talks } = await askForPage(listTalks, {}, paths.talk);
  return (
    <SitePage back={paths.help} max={620}>
      <Talks first={talks} />
    </SitePage>
  );
}
