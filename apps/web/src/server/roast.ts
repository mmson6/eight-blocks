import "server-only";
import { getRoast, type RoastPlan } from "@eightblocks/contracts";
import { notFound } from "next/navigation";
import { cache } from "react";
import { paths } from "../paths";
import { askForPage } from "./api";

export interface RoastParams {
  readonly params: Promise<{ slug: string; on: string }>;
}

/** The roast of an address: "2027-04-15". */
export const roastFor = cache((slug: string, on: string, page = ""): Promise<RoastPlan> => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(on)) notFound();
  return askForPage(
    getRoast,
    { params: { shop: slug, on } },
    paths.shop(slug, `roasts/${on}${page ? `/${page}` : ""}`),
  );
});
