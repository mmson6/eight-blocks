import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import { ShopPage } from "../../../../../src/frames/shop";
import { type Words, word } from "../../../../../src/server/order";
import { type ProblemParams, problemFor } from "../../../../../src/server/shop-problem";
import { workFor } from "../../../../../src/server/work";
import { ProblemPage, QuestionPage } from "../../../../../src/work/one-problem";
import { kindWords } from "../../../../../src/work/problem-words";

export const metadata: Metadata = { title: "A problem with an order" };

/** One report (Web 7.13), or the question that waits for the shop (14.2). */
export default async function Page({
  params,
  searchParams,
}: ProblemParams & { readonly searchParams: Words }) {
  const { slug, id } = await params;
  const answer = await word(searchParams, "answer");
  const [work, problem] = await Promise.all([
    workFor(slug, `problems/${id}${answer ? `?answer=${encodeURIComponent(answer)}` : ""}`),
    problemFor(slug, id),
  ]);
  const first = w.firstName(problem.name);
  const asks = problem.question !== null && problem.question.answer === null;
  return (
    <ShopPage
      work={work}
      on="Problems"
      back="problems"
      title={
        asks
          ? problem.kind === "given_to_someone_else"
            ? `Who picked up ${first}’s bag?`
            : `Is ${first}’s bag on your shelf?`
          : kindWords(problem.kind)
      }
      sub={
        asks
          ? problem.kind === "given_to_someone_else"
            ? `You marked it handed over. ${first} says: that was not me.`
            : `${first} stands at your counter, or did a moment ago.`
          : undefined
      }
    >
      {asks ? (
        <QuestionPage work={work} problem={problem} answer={answer} />
      ) : (
        <ProblemPage work={work} problem={problem} />
      )}
    </ShopPage>
  );
}
