import { emailLogo } from "../../src/server/our-mark";

/** Mail programs draw no SVG (packages/emails/src/render.ts). */
export const dynamic = "force-static";
export const GET = () => emailLogo();
