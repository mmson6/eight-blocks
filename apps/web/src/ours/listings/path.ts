import { paths } from "../../paths";

/** The page of one listing, for us. */
export const listingPath = (slug: string): string => paths.admin(`listings/${slug}`);
