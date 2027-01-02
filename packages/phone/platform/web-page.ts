import { openBrowserAsync } from "expo-web-browser";
import { webPage } from "../api/site";

/** A page that only the website has, over the app and with a way back. A link would lead an Android phone straight into the app again. */
export const openOnTheWebsite = (path: string): void => {
  openBrowserAsync(webPage(path)).catch(() => undefined);
};
