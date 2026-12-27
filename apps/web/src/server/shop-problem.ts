import "server-only";
import { type AnswerOf, getShopProblem } from "@eightblocks/contracts";
import { cache } from "react";
import { paths } from "../paths";
import { askForPage } from "./api";

export interface ProblemParams {
  readonly params: Promise<{ slug: string; id: string }>;
}
export const problemFor = cache(
  (slug: string, id: string, page = ""): Promise<AnswerOf<typeof getShopProblem>> =>
    askForPage(
      getShopProblem,
      { params: { shop: slug, id } },
      paths.shop(slug, `problems/${id}${page ? `/${page}` : ""}`),
    ),
);
