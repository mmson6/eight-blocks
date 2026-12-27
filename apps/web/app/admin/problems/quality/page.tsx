import { getOurQuality } from "@eightblocks/contracts";
import { ButtonLink } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import { OursPage } from "../../../../src/frames/ours";
import { QualityPage, qualityTitle } from "../../../../src/ours/quality";
import { paths } from "../../../../src/paths";
import { askOurs, ourMenu } from "../../../../src/server/ours";

export const metadata: Metadata = { title: "Problems, the whole picture" };

/** Web 10.24 */
export default async function Page() {
  const [q, { answerHours }] = await Promise.all([
    askOurs(getOurQuality, {}, paths.admin("problems/quality")),
    ourMenu(),
  ]);
  return (
    <OursPage
      on="Problems"
      title={qualityTitle(q)}
      sub={w.days(q.from, q.until)}
      back="problems"
      actions={
        <>
          <ButtonLink look="second" small to={paths.admin("messages/answers")}>
            Answers we send
          </ButtonLink>
          <ButtonLink look="second" small to={paths.admin("problems/boxes")}>
            Lost boxes
          </ButtonLink>
        </>
      }
    >
      <QualityPage quality={q} answerHours={answerHours} />
    </OursPage>
  );
}
