import links from "../../../../app-links.json";
import ours from "../../../../name.json";

// The phones ask the website which addresses belong to our app (docs/MOBILE.md). They read it when somebody installs the app, and again
// every few days. Until the app exists nothing stands there.

/** The same as in apps/mobile/app.config.ts. */
const APP_ID = `${ours.address.split(".").reverse().join(".")}.app`;
const TEST_ID = `${APP_ID}.test`;

const listOf = (words: string | undefined): readonly string[] =>
  (words ?? "")
    .split(",")
    .map((w) => w.trim())
    .filter(Boolean);

/** For iPhones. `team`: the ten letters of our account at Apple. */
export function forApple(team: string | undefined): object | null {
  if (!team) return null;
  const apps = [`${team}.${APP_ID}`, `${team}.${TEST_ID}`];
  return {
    applinks: {
      details: [
        {
          appIDs: apps,
          components: [
            ...links.never.map((path) => ({ "/": path, exclude: true })),
            ...links.exact.map((path) => ({ "/": path })),
            ...links.start.map((path) => ({ "/": `${path}*` })),
            ...links.city.flatMap((what) => [{ "/": `/*/${what}` }, { "/": `/*/${what}/*` }]),
          ],
        },
      ],
    },
    webcredentials: { apps },
  };
}

/** For Android phones. `prints`: the SHA-256 of the keys that sign the app, from Google Play, with commas between them. */
export function forAndroid(prints: string | undefined): readonly object[] | null {
  const keys = listOf(prints);
  if (keys.length === 0) return null;
  return [APP_ID, TEST_ID].map((id) => ({
    relation: ["delegate_permission/common.handle_all_urls", "delegate_permission/common.get_login_creds"],
    target: { namespace: "android_app", package_name: id, sha256_cert_fingerprints: keys },
  }));
}

export const answer = (what: object | null): Response =>
  what
    ? Response.json(what, { headers: { "cache-control": "public, max-age=3600" } })
    : new Response(null, { status: 404 });
