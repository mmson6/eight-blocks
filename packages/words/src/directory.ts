import { count, daysLong, monthName, sentence, usd } from "./base";

// The desk behind the directory (Web 10.9 to 10.12): what a listing needs, how somebody proved that it is theirs, and the
// email that one of us sends to a roastery from their own inbox.

export const LISTING_NEEDS: Readonly<Record<string, string>> = {
  claim: "Claim to check",
  remove: "Wants to be removed",
  change: "A change to check",
  wrong: "Something is wrong",
  draft: "Not public yet",
  old: "Look at it again",
  no_hours: "Hours missing",
  orders: "Takes orders",
  theirs: "Confirmed by roastery",
  public: "Public info",
  down: "Taken down",
};
const CHECKED_BY: Readonly<Record<string, string>> = {
  auto: "from their website",
  desk: "by us",
  roastery: "by them",
};
/** "Apr 2, by us" */
export const checkedWhen = (
  c: { readonly on: string; readonly by: string } | null,
  shortDay: (on: string) => string,
): string => (c ? `${shortDay(c.on)}, ${CHECKED_BY[c.by] ?? c.by}` : "Not yet");

export interface ClaimLike {
  readonly person: string;
  readonly says: "owner" | "works_there";
  readonly method: string | null;
  readonly ownerSaid: "nothing" | "no" | null;
  /** "1234", what we wait for in a message. */
  readonly word: string | null;
  readonly license: { readonly number: string | null } | null;
  /** "Fri, Apr 16, 8:00 am" */
  readonly visit: string | null;
  readonly isOurs: boolean;
  /** The owner of the page has so many days to say no. */
  readonly ownerDays: number;
}
/** "Morgan Lee says this is theirs" */
export const claimTitle = (c: ClaimLike): string =>
  `${c.person || "Somebody"} says ${c.says === "owner" ? "this is theirs" : "that they work here"}`;
/** What they have shown so far, and what is left for one of us. */
export function claimSays(c: ClaimLike): string {
  const owner =
    c.ownerSaid === "no"
      ? "The owner of the page does not know them. "
      : c.ownerSaid === "nothing"
        ? "The owner of the page did not answer. "
        : "";
  if (!c.isOurs) {
    return c.ownerSaid === "nothing"
      ? `We asked the owner of the page, who has ${daysLong(c.ownerDays)} to answer.`
      : `${owner}They have not proved it yet. There is nothing to do for us.`;
  }
  const digits = c.word?.replace(/\D/g, "") ?? "";
  const ways: Readonly<Record<string, string>> = {
    license: `They sent a license${c.license?.number ? `, number ${c.license.number}` : ""}. Its name and address have to match the page.`,
    instagram: `They write “${digits}” to us from the Instagram of the shop. Look in our messages there.`,
    in_person: `They want us to come by${c.visit ? ` on ${c.visit}` : ""}. Say yes when you stood in the shop with them.`,
    email_code: "They typed the code that went to the email on the website.",
    email_link: "They pressed the button in the email to the address on the website.",
    phone_code: "They typed the code that we read out on the phone of the shop.",
    website_word: "Our word stood on their website.",
  };
  return `${owner}${ways[c.method ?? ""] ?? "A person decides."}`;
}

export const CONTACTED: Readonly<Record<string, string>> = {
  email: "Email",
  call: "Call",
  visit: "Visit",
  instagram: "Instagram",
};
/** "“Later”, Mar 9" or "Visit, Mar 24" */
export const contactedWhen = (
  c: { readonly how: string; readonly on: string; readonly note: string | null } | null,
  shortDay: (on: string) => string,
): string => (c ? `${CONTACTED[c.how] ?? c.how}, ${shortDay(c.on)}` : "Never");

export interface LeadLike {
  readonly name: string;
  readonly market: { readonly name: string };
  /** The last whole month: "2027-03-01". */
  readonly month: string;
  readonly inMonth: { readonly viewed: number; readonly website: number; readonly asked: number };
  readonly me: string;
  readonly postalAddress: string;
}
/** The first version of an email that one of us copies, changes and sends (Web 10.12). */
export function salesEmail(l: LeadLike): { readonly subject: string; readonly body: string } {
  const { viewed, website, asked } = l.inMonth;
  const month = monthName(l.month);
  const people = (n: number) => count(n, "person", "people");
  const seen =
    viewed > 0
      ? `In ${month}, ${people(viewed)} looked at your page${website > 0 ? ` and ${website} went on to your website` : ""}. `
      : "You have a page there already, with the facts that everybody can read anyway. ";
  const wait =
    asked > 0
      ? `${sentence(people(asked))} asked to be told when they can order from you here.`
      : "Nobody can order from you there yet.";
  return {
    subject:
      viewed > 0
        ? `${people(viewed)} looked at your page last month`
        : asked > 0
          ? `${people(asked)} would like to order from you`
          : `${l.name} on Eight Blocks`,
    body: [
      "Hi,",
      `I run Eight Blocks, a site for buying coffee from the roasters of ${l.market.name}. ${seen}${wait}`,
      "Your own customers would cost you nothing. Can I stop by next week and show you the roast plan?",
      `${l.me.split(" ")[0]}\n${l.postalAddress}\nNot for you? Answer “no”, and I will not write again.`,
    ].join("\n\n"),
  };
}
/** What is good to know before a call. */
export const leadFacts = (o: {
  readonly last30: { readonly viewed: number; readonly website: number; readonly asked: number };
  readonly lastContact: string;
  readonly bag: { readonly ownCents: number; readonly repeatCents: number; readonly firstCents: number };
  readonly priceCents: number;
}): readonly (readonly [string, string])[] => {
  const left = `Left of ${usd(o.priceCents).replace(".00", "")}`;
  return [
    ["Views, 30 days", String(o.last30.viewed)],
    ["Went to their site", String(o.last30.website)],
    ["Asked to be told", String(o.last30.asked)],
    ["Last contact", o.lastContact],
    [`${left}, their customer`, usd(o.bag.ownCents)],
    [`${left}, buys again`, usd(o.bag.repeatCents)],
    [`${left}, first order`, usd(o.bag.firstCents)],
  ];
};

/** What one line of a file would do. */
export const FILE_ROW: Readonly<Record<string, string>> = {
  new: "New",
  known: "We have it",
  taken_down: "Asked not to be here",
  twice: "Twice in this file",
};
export const pageChangeTitle = (field: "name" | "address" | "phone", isLive: boolean): string => {
  const thing = field === "phone" ? "phone number" : field;
  return isLive ? `A new ${thing}, and everybody sees it already` : `A new ${thing} waits for us`;
};
/** What to do before saying yes to a change (docs/OWNERS.md). */
/** Under a new name, address or phone that waits for our look. */
export const WHY_IT_WAITS = {
  first_week: "In the first week we check it before it shows, so nobody can take your page over.",
  somebody_else: "Somebody else says that this roastery is theirs. Until that is settled, we check it first.",
  new_town: "We look up the sales tax of its town first.",
  our_look: "We look at it within one working day.",
} as const;

export const CHANGE_HOW: Readonly<Record<"name" | "address" | "phone", string>> = {
  name: "Compare it with the license and their website.",
  address: "A new address needs the license of the new place, and the sales tax of its town.",
  phone: "Call the new number once.",
};
