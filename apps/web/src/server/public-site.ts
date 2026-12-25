import "server-only";

/** Our address, without a slash at the end. */
export const SITE = (process.env.WEB_URL ?? "http://localhost:3000").replace(/\/+$/, "");

/** Only one website is for everybody. A test site must never stand in a search result. */
export const isPublicSite = (): boolean => process.env.PUBLIC_SITE === "yes";
