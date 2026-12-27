import "server-only";
import { type AnswerOf, getClaim } from "@eightblocks/contracts";
import { cache } from "react";
import { paths } from "../paths";
import { askForPage } from "./api";

export type ClaimPage = AnswerOf<typeof getClaim>;
export interface ClaimParams {
  readonly params: Promise<{ slug: string }>;
}

/** The page somebody may claim, and where their own claim stands. */
export const claimOf = cache(
  (slug: string): Promise<ClaimPage> =>
    askForPage(getClaim, { params: { listing: slug } }, paths.claim(slug)),
);

/**
 * Where this claim stands, as a page. Every page of a claim asks this first, so a link from an old email or the back
 * button never shows a step that is over. "" is the choice of a way.
 */
export function pageOfClaim(c: ClaimPage): "" | "wait" | "done" {
  if (c.shop) return "done";
  const step = c.mine?.step;
  if (step === "person_checks" || step === "wait_for_owner" || step === "refused") return "wait";
  return "";
}
