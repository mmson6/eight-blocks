/** The website of a roastery, as everybody can read it (Web 6.17: "Put one word on your website"). */
export interface WebPages {
  /** The words on their front page. Null: it does not answer. */
  words(url: string): Promise<string | null>;
}
