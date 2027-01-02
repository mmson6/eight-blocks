import links from "../../../../app-links.json";
import ours from "../../../../name.json";

// The phones ask the website which addresses belong to our apps (docs/MOBILE.md). They read it when somebody installs one, and again every few
// days. Until the apps exist nothing stands there. Links to customers open one app, links to the team of a shop the other one.

const REVERSED = ours.address.split(".").reverse().join(".");
/** The same as in apps/mobile/app.config.ts and apps/roasters/app.config.ts. */
const APPS = { customers: `${REVERSED}.app`, roasters: `${REVERSED}.roasters` } as const;
const both = (id: string): readonly string[] => [id, `${id}.test`];

const listOf = (words: string | undefined): readonly string[] =>
  (words ?? "")
    .split(",")
    .map((w) => w.trim())
    .filter(Boolean);

/** For iPhones. `team`: the ten letters of our account at Apple. */
export function forApple(team: string | undefined): object | null {
  if (!team) return null;
  const idsOf = (id: string) => both(id).map((x) => `${team}.${x}`);
  return {
    applinks: {
      details: [
        {
          appIDs: idsOf(APPS.customers),
          components: [
            ...links.never.map((path) => ({ "/": path, exclude: true })),
            ...links.exact.map((path) => ({ "/": path })),
            ...links.start.map((path) => ({ "/": `${path}*` })),
            ...links.city.flatMap((what) => [{ "/": `/*/${what}` }, { "/": `/*/${what}/*` }]),
          ],
        },
        { appIDs: idsOf(APPS.roasters), components: links.roasters.map((path) => ({ "/": `${path}*` })) },
      ],
    },
    webcredentials: { apps: [...idsOf(APPS.customers), ...idsOf(APPS.roasters)] },
  };
}

/** For Android phones: the SHA-256 of the keys that sign each app, from Google Play, with commas between them. */
export function forAndroid(prints: {
  readonly customers: string | undefined;
  readonly roasters: string | undefined;
}): readonly object[] | null {
  const all = (["customers", "roasters"] as const).flatMap((app) => {
    const keys = listOf(prints[app]);
    if (keys.length === 0) return [];
    return both(APPS[app]).map((id) => ({
      relation: ["delegate_permission/common.handle_all_urls", "delegate_permission/common.get_login_creds"],
      target: { namespace: "android_app", package_name: id, sha256_cert_fingerprints: keys },
    }));
  });
  return all.length > 0 ? all : null;
}

export const answer = (what: object | null): Response =>
  what
    ? Response.json(what, { headers: { "cache-control": "public, max-age=3600" } })
    : new Response(null, { status: 404 });
