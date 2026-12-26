import { appIcon } from "../src/server/our-mark";

/** For somebody who keeps us on the first screen of a phone. An owner looks at the orders several times a day. */
export const size = { width: 180, height: 180 };
export const contentType = "image/png";
export default () => appIcon(size.width);
