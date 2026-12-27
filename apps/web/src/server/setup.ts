import "server-only";
import { getRoastDays } from "@eightblocks/contracts";
import { cache } from "react";
import { paths } from "../paths";
import { askForPage } from "./api";

/** When the shop roasts, and its days off. */
export const daysOf = cache((slug: string, page = "days") =>
  askForPage(getRoastDays, { params: { shop: slug } }, paths.shop(slug, page)),
);
