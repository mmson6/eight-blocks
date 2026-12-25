import { expect, type Page, type SentMail } from "./test";

// An email is a page, too: what stands on its buttons has to lead somewhere, for the person who got it.

const plain = (html: string): string =>
  html
    .replace(/<[^>]+>/g, "")
    .replace(/&amp;/g, "&")
    .replace(/&nbsp;/g, " ")
    .trim();

/** Every link of an email by its words. */
export const linksOf = (mail: SentMail): { readonly words: string; readonly to: string }[] =>
  [...mail.html.matchAll(/<a [^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/g)].map((m) => ({
    words: plain(m[2] ?? ""),
    to: (m[1] ?? "").replace(/&amp;/g, "&"),
  }));

/** Opens what stands behind these words. */
export async function openLink(page: Page, mail: SentMail, words: string): Promise<void> {
  const link = linksOf(mail).find((l) => l.words === words);
  expect(link, `"${words}" in the email "${mail.subject}"`).toBeDefined();
  await page.goto(link?.to ?? "");
}

/** No link of this email leads to nothing. "Stop these emails" is only looked at: it stops on a button. */
export async function everyLinkLeads(page: Page, mail: SentMail): Promise<void> {
  for (const { words, to } of linksOf(mail)) {
    if (!/^https?:/.test(to)) continue;
    const answer = await page.request.get(to);
    expect(answer.status(), `"${words}" (${to}) in "${mail.subject}"`).toBeLessThan(400);
  }
}
