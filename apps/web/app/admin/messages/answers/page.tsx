import { listAnswers } from "@eightblocks/contracts";
import type { Metadata } from "next";
import { OursPage } from "../../../../src/frames/ours";
import { Answers } from "../../../../src/ours/answers";
import { paths } from "../../../../src/paths";
import { askOurs, ourMenu } from "../../../../src/server/ours";

export const metadata: Metadata = { title: "Answers, ready to send" };

/** Web 10.26 */
export default async function Page() {
  const [{ answers }, { answerHours }] = await Promise.all([
    askOurs(listAnswers, {}, paths.admin("messages/answers")),
    ourMenu(),
  ]);
  return (
    <OursPage on="Messages" title="Answers, ready to send" back="messages">
      <Answers answers={answers} answerHours={answerHours} />
    </OursPage>
  );
}
