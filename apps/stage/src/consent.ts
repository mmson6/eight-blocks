/** Only what a test can have typed. */
const safe = (text: string): string => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/**
 * The page of another company on which the owner lets us read (Web 18.6). The real ones stand at Shopify and Square. Their
 * answer comes back in the address, signed with the word "fake".
 */
export function consentPage(query: URLSearchParams): string {
  const [system = "", store = "", state = "", back = ""] = ["system", "store", "state", "back"].map(
    (k) => query.get(k) ?? "",
  );
  const answer = (more: Readonly<Record<string, string>>) =>
    safe(`${back}?${new URLSearchParams({ ...more, shop: store, state, hmac: "fake", timestamp: "1" })}`);
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>Not the real ${safe(system)}</title></head><body style="font:18px/1.5 system-ui;margin:0"><main style="padding:40px 20px;max-width:560px;margin:auto">
<h1 style="font-size:28px">This is not the real ${safe(system)}</h1>
<p>Eight Blocks wants to read the orders of <strong>${safe(store)}</strong>. It cannot change anything.</p>
<p style="display:flex;gap:24px"><a style="padding:12px 0" href="${answer({ code: "ok" })}">Allow</a>
<a style="padding:12px 0" href="${answer({ error: "access_denied" })}">Cancel</a></p></main></body></html>`;
}
