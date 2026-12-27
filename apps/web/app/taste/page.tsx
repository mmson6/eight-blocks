import { getTaste } from "@eightblocks/contracts";
import type { Metadata } from "next";
import { SitePage } from "../../src/frames/site";
import { paths } from "../../src/paths";
import { ask } from "../../src/server/api";
import { openCity } from "../../src/server/visitor";
import { answersInAddress, readAnswers } from "../../src/taste/answers";
import { Quiz } from "../../src/taste/quiz";

export const metadata: Metadata = {
  title: "Find a coffee you like",
  description: "Three questions, and three coffees from local roasters that fit.",
  alternates: { canonical: "/taste" },
};

/** Three short questions (Web 12.3). Whoever answered before sees the old answers. */
export default async function Page({
  searchParams,
}: {
  readonly searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const q = await searchParams;
  const { me, market } = await openCity();
  const step = q.q === "2" ? 2 : q.q === "3" ? 3 : 1;
  const answers = step === 1 && me ? (await ask(getTaste, {})).answers : readAnswers(q);
  const back =
    step === 1
      ? paths.coffees(market.slug)
      : paths.taste({ ...answersInAddress(answers), q: String(step - 1) });
  return (
    <SitePage on="Coffee" back={back} max={560}>
      <Quiz
        key={step}
        step={step}
        answers={answers}
        signedIn={me !== null}
        coffees={paths.coffees(market.slug)}
      />
    </SitePage>
  );
}
