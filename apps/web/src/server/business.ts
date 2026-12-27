import "server-only";
import { type CompanyPage, getCompany } from "@eightblocks/contracts";
import { cache } from "react";
import { paths } from "../paths";
import { askForPage } from "./api";

export interface CompanyParams {
  readonly params: Promise<{ company: string }>;
}

/** The business of an address, for somebody who orders for it. Nobody else learns that this page exists. */
export const companyFor = cache(
  (company: string, page = "order"): Promise<CompanyPage> =>
    askForPage(getCompany, { params: { company } }, paths.business(company, page)),
);
