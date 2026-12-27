import "server-only";
import { type AnswerOf, getImport } from "@eightblocks/contracts";
import { notFound } from "next/navigation";
import { cache } from "react";
import { paths } from "../paths";
import { askForPage } from "./api";

export interface ImportParams {
  readonly params: Promise<{ slug: string; job: string }>;
}

/** What was found in a store or a file. */
export const importFor = cache((slug: string, job: string): Promise<AnswerOf<typeof getImport>> => {
  if (!/^[0-9a-f-]{36}$/i.test(job)) notFound();
  return askForPage(
    getImport,
    { params: { shop: slug, id: job } },
    paths.shop(slug, `coffees/import/${job}`),
  );
});
