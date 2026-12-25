/** What a coffee needs before customers can see it, and what we point out without stopping anyone. */
export type FlavorFamily = "fruity_bright" | "chocolate_nutty" | "bold_dark";

export interface CoffeeDraft {
  readonly name: string;
  readonly flavorFamily: FlavorFamily | null;
  readonly sizes: readonly {
    readonly grams: number;
    readonly priceCents: number;
    readonly onSale: boolean;
  }[];
  /** The roastery's roast days this coffee is part of. 0 is Sunday. */
  readonly roastWeekdays: readonly number[];
  readonly readyBags: number;
  readonly photos: number;
  /** Something was added to the beans, such as hazelnut flavor. Then the law wants a list of it. */
  readonly flavored: boolean;
  readonly ingredients: string;
  readonly saysOrganic: boolean;
  readonly hasOrganicCertificate: boolean;
  /** Everything the owner wrote for customers. */
  readonly words: string;
}

export type Missing = "name" | "taste" | "price" | "roast_day" | "ingredients" | "organic_certificate";
export type Warning = "no_photo" | "unusual_price" | "leads_elsewhere";

/** Empty means it can go on sale. */
export function missingToPublish(draft: CoffeeDraft): Missing[] {
  const missing: Missing[] = [];
  if (draft.name.trim() === "") missing.push("name");
  if (draft.flavorFamily === null) missing.push("taste");
  if (!draft.sizes.some((s) => s.onSale && s.priceCents > 0 && s.grams > 0)) missing.push("price");
  // No coffee is ever sold without a date: it needs a roast day, or bags that are already roasted.
  if (draft.roastWeekdays.length === 0 && draft.readyBags === 0) missing.push("roast_day");
  if (draft.flavored && draft.ingredients.trim() === "") missing.push("ingredients");
  if (draft.saysOrganic && !draft.hasOrganicCertificate) missing.push("organic_certificate");
  return missing;
}

const LEADS_ELSEWHERE =
  /https?:\/\/|www\.|\b[\w-]+\.(com|net|org|coffee|shop|store)\b|@[\w.]{3,}|\(?\d{3}\)?[ .-]\d{3}[ .-]\d{4}/i;

/** Things that are usually a slip. The owner can publish anyway. */
export function warningsFor(draft: CoffeeDraft, otherPricesPerGram: readonly number[]): Warning[] {
  const warnings: Warning[] = [];
  if (draft.photos === 0) warnings.push("no_photo");
  const sorted = [...otherPricesPerGram].sort((a, b) => a - b);
  const usual = sorted[Math.floor(sorted.length / 2)];
  if (
    usual !== undefined &&
    draft.sizes.some(
      (s) => s.onSale && (s.priceCents / s.grams < usual * 0.4 || s.priceCents / s.grams > usual * 2.5),
    )
  ) {
    warnings.push("unusual_price");
  }
  if (LEADS_ELSEWHERE.test(draft.words)) warnings.push("leads_elsewhere");
  return warnings;
}
