import "server-only";
import { getWork, type Work } from "@eightblocks/contracts";
import { notFound } from "next/navigation";
import { cache } from "react";
import { paths } from "../paths";
import { askForPage } from "./api";

export interface ShopParams {
  readonly params: Promise<{ slug: string }>;
}

/** The shop of an address, for somebody of its team. Nobody else learns that this page exists. */
export const workFor = cache(
  (slug: string, page = ""): Promise<Work> =>
    askForPage(getWork, { params: { shop: slug } }, paths.shop(slug, page)),
);

/** A page for some of the team only. For the others there is nothing here. */
export function only(allowed: boolean): void {
  if (!allowed) notFound();
}
