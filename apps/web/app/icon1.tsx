import { appIcon } from "../src/server/our-mark";

/** For a browser that cannot draw icon.svg. */
export const size = { width: 96, height: 96 };
export const contentType = "image/png";
export default () => appIcon(size.width);
