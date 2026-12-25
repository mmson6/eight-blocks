import { listAnswers } from "@hereabouts/contracts";
import type { Metadata } from "next";
import { OursPage } from "../../../../src/frames/ours";
import { Answers } from "../../../../src/ours/answers";
import { paths } from "../../../../src/paths";
import { askOurs } from "../../../../src/server/ours";

export const metadata: Metadata = { title: "Answers, ready to send" };

/** Web 10.26 */
export default async function Page() {
  const { answers } = await askOurs(listAnswers, {}, paths.admin("messages/answers"));
  return (
    <OursPage on="Messages" title="Answers, ready to send" back="messages">
      <Answers answers={answers} />
    </OursPage>
  );
}
