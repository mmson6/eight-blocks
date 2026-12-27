import type { WebPages } from "@eightblocks/core";
import { fetchPublic } from "./public-web";

const LARGEST_PAGE = 5 * 1024 * 1024;

/** What a visitor could read, and what stands in the tags: a word in a comment or a meta tag counts too. */
export const wordsIn = (html: string): string => html.replace(/\s+/g, " ");

/** The front page of a roastery's own website, for the word that proves it is theirs (Web 6.17). */
export function makeWebPages(): WebPages {
  return {
    async words(url) {
      const address = `https://${url.trim().replace(/^https?:\/\//i, "")}`;
      try {
        const answer = await fetchPublic(address, LARGEST_PAGE, "text/html");
        if (answer.status !== 200) return null;
        return wordsIn(new TextDecoder().decode(answer.bytes));
      } catch {
        return null;
      }
    },
  };
}
