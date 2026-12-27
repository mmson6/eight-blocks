import { listShopProblems, lookAtBatch } from "@eightblocks/contracts";
import { ButtonLink } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import type { Metadata } from "next";
import { ShopPage } from "../../../../src/frames/shop";
import { paths } from "../../../../src/paths";
import { askForPage } from "../../../../src/server/api";
import { type Words, word } from "../../../../src/server/order";
import { type ShopParams, workFor } from "../../../../src/server/work";
import { ProblemsPage, problemsTitle } from "../../../../src/work/problems";

export const metadata: Metadata = { title: "Problems" };

/** Everything that went wrong (Web 14.1). `?add=1` opens the sheet for one of their own (14.6). */
export default async function Page({ params, searchParams }: ShopParams & { readonly searchParams: Words }) {
  const { slug } = await params;
  const here = paths.shop(slug, "problems");
  const [work, page, batches, add] = await Promise.all([
    workFor(slug, "problems"),
    askForPage(listShopProblems, { params: { shop: slug } }, here),
    askForPage(lookAtBatch, { params: { shop: slug }, query: {} }, here),
    word(searchParams, "add"),
  ]);
  const all = page.problems.length;
  const answered = all - page.questions.length;
  return (
    <ShopPage
      work={work}
      on="Problems"
      title={problemsTitle(page)}
      sub={
        all === 0
          ? undefined
          : page.questions.length > 0 && all > 1
            ? `The customer already has an answer in ${w.numberWord(answered)} of ${w.numberWord(all)}`
            : "Every customer has an answer already"
      }
      actions={
        <ButtonLink look="second" small to={paths.shop(slug, "problems/pattern")}>
          See the pattern
        </ButtonLink>
      }
    >
      <ProblemsPage work={work} page={page} adding={add === "1"} coffees={batches.roasts} />
    </ShopPage>
  );
}
