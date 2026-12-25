import { paths } from "../../paths";

/** The page of one shop, for us. */
export const shopPath = (slug: string): string => paths.admin(`roasteries/${slug}`);
