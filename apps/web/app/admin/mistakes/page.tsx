import { listMistakes } from "@eightblocks/contracts";
import type { Metadata } from "next";
import { OursPage } from "../../../src/frames/ours";
import { MistakeList } from "../../../src/ours/mistakes";
import { paths } from "../../../src/paths";
import { askOurs } from "../../../src/server/ours";

export const metadata: Metadata = { title: "What broke" };

/** What our own programs could not do (Web 10.30). */
export default async function Page() {
  const page = await askOurs(listMistakes, {}, paths.admin("mistakes"));
  return (
    <OursPage
      on="Overview"
      title="What broke"
      sub="Our own mistakes of the last 30 days. Whoever met one read “This did not load”, or pressed a button and nothing happened."
      back=""
    >
      <MistakeList page={page} />
    </OursPage>
  );
}
