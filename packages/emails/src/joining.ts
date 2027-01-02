import { CLAIM_CODE_MINUTES, INVITE_DAYS, NOTICE_DAYS, RECEIPT_DAYS } from "@eightblocks/core/live";
import * as w from "@eightblocks/words";
import type { Block, Mail } from "./render";

// From a page to a shop, its team and its money (Web 5.13, 5.19 to 5.21, 5.26, 5.33, 5.34, 5.40, 5.43, 5.54, 5.55, 5.65,
// 5.74, 5.75, 5.77, 5.80). An amount is only ever in an email to an owner or a manager.

type Role = "owner" | "manager" | "staff" | "accountant";

const threes = (code: string): string => code.replace(/(\d{3})(?=\d)/g, "$1 ");

/** 5.19. Only to an address that was public before. */
export const claimCode = (d: { readonly shop: string; readonly code: string }): Mail => ({
  subject: `${threes(d.code)} is your code for ${d.shop}`,
  blocks: [
    { title: `Claim ${d.shop}` },
    { code: threes(d.code) },
    {
      text: `Type this code on the page you have open. It works for ${CLAIM_CODE_MINUTES} minutes. If you did not ask for it, ignore this email and nothing changes.`,
    },
  ],
});

/** 5.55 */
export const pageIsYours = (d: {
  readonly shop: string;
  readonly seen: number;
  readonly month: string;
  readonly asked: number;
  readonly pageUrl: string;
  readonly setupUrl: string;
  readonly wrongUrl: string;
}): Mail => {
  const people = d.seen > 0 ? `${w.count(d.seen, "person", "people")} looked at it in ${d.month}` : "";
  const asked = d.asked > 0 ? `${w.count(d.asked, "person", "people")} asked if they can order there` : "";
  return {
    subject: `${d.shop} is yours now`,
    blocks: [
      { title: "It is yours." },
      {
        text: `You can change hours, photos, and your story right away.${
          people || asked ? ` ${w.sentence([people, asked].filter(Boolean).join(", and "))}.` : ""
        }`,
      },
      { button: "Open my page", to: d.pageUrl },
      { button: "Take orders too", to: d.setupUrl, quiet: true },
      { small: `Was this not you? [Tell us](${d.wrongUrl}) and we lock the page.` },
    ],
  };
};

/** 5.54 */
export const someoneAsks = (d: {
  readonly name: string;
  readonly email: string;
  readonly shop: string;
  readonly says: "owner" | "works_there";
  readonly answerBy: string;
  readonly url: string;
}): Mail => ({
  subject:
    d.says === "works_there" ? `${d.name} asks to join ${d.shop}` : `${d.name} says that ${d.shop} is theirs`,
  blocks: [
    { title: `Do you know ${w.firstName(d.name)}?` },
    {
      text: `${d.name} (${d.email}) ${
        d.says === "works_there"
          ? `asked to join, as somebody who works at ${d.shop}`
          : `says that they own ${d.shop}`
      }. Nothing has changed. Please answer by ${d.answerBy}.`,
    },
    { button: "Look and answer", to: d.url },
    {
      small:
        d.says === "works_there"
          ? "If you do nothing, nobody gets in."
          : "If you do nothing, one of us compares the license before anything happens, and calls you first.",
    },
  ],
});

const AS: Readonly<Record<Role, string>> = {
  owner: "as an owner",
  manager: "as a manager",
  staff: "as staff",
  accountant: "as your accountant",
};
/** To the owner, with the look of 5.54: the link of an invite has ended, and they still want to come in. */
export const inviteWanted = (d: {
  readonly email: string;
  readonly role: Role;
  readonly shop: string;
  /** "Apr 22" */
  readonly endedOn: string;
  readonly url: string;
}): Mail => ({
  subject: `${d.email} asks for a new invite`,
  blocks: [
    { title: "Send it once more?" },
    {
      text: `You had invited ${d.email} to ${d.shop} ${AS[d.role]}. The link ended on ${d.endedOn}, and they would still like to come in. Under “Invited” one press sends a new one.`,
    },
    { button: "Open your team", to: d.url },
    { small: "If you do nothing, nobody gets in." },
  ],
});

/** With the look of 5.42. Without a reason, except our own about a paper. */
export const claimRefused = (d: {
  readonly shop: string;
  readonly says: "owner" | "works_there";
  readonly note: string | null;
  readonly url: string;
}): Mail => ({
  subject: `About ${d.shop}`,
  blocks: [
    { title: d.note ? "We could not confirm it." : "Not this time." },
    {
      text:
        d.note ??
        (d.says === "works_there"
          ? `We asked ${d.shop}, and nobody said yes. If you work there, ask the owner to invite you: they find it under “Team”.`
          : `We could not confirm that ${d.shop} is yours, so nothing has changed there.`),
    },
    { button: d.note ? "Try again" : "Look at the page", to: d.url, quiet: d.note === null },
  ],
});

/** Somebody has the page and did not say yes. With the look of 5.42. */
export const claimNeedsLicense = (d: { readonly shop: string; readonly url: string }): Mail => ({
  subject: `About ${d.shop}`,
  blocks: [
    { title: "One of us has to look." },
    {
      text: `Somebody has the page of ${d.shop} already, and they did not say yes. Send us your food license. The name and the address on it settle whose page it is.`,
    },
    { button: "Send the license", to: d.url },
    { text: "Only we see the paper. Nothing changes on the page until we have compared it." },
  ],
});

const SEES: Readonly<Record<Role, string>> = {
  owner: "everything, payouts too",
  manager: "coffees, prices, roast days, the page, numbers, and payouts",
  staff: "Today, the roast plan, and orders",
  accountant: "numbers, costs, receipts, and tax",
};
const NOT: Readonly<Record<Role, string>> = {
  owner: "",
  manager: " You will not see the team or change the bank.",
  staff: " You will not see payouts or bank details.",
  accountant: " You will not see customers.",
};

/** 5.21, and 5.65 for an accountant */
export function teamInvite(d: {
  readonly shop: string;
  readonly by: string;
  readonly role: Role;
  readonly url: string;
}): Mail {
  if (d.role === "accountant") {
    return {
      subject: `${d.shop} shares its books with you`,
      blocks: [
        { title: "You can look, and nothing breaks." },
        {
          text: `${d.by} gave you access to the numbers, costs, receipts, and tax sheets of ${d.shop}. You see everything you need for the return, and no customer data.`,
        },
        { button: "Open the books", to: d.url },
        {
          small: `You sign in with this email address. No password, no cost. The button works for ${INVITE_DAYS} days.`,
        },
      ],
    };
  }
  return {
    subject: `${w.firstName(d.by)} invited you to ${d.shop}`,
    blocks: [
      { title: `Join ${d.shop}` },
      { text: `${d.by} wants you on the team. You will see ${SEES[d.role]}.${NOT[d.role]}` },
      { button: "Accept", to: d.url },
      { small: `The invite works for ${INVITE_DAYS} days.` },
    ],
  };
}

/** 5.74. To the owners. */
export const joinedTheTeam = (d: {
  readonly name: string;
  readonly role: Role;
  readonly shop: string;
  readonly url: string;
}): Mail => {
  const first = w.firstName(d.name);
  const rest: Readonly<Record<Role, string>> = {
    owner: `${first} can do everything you can.`,
    manager: `${first} sees ${SEES.manager}. The team, the bank, and leaving stay with you.`,
    staff: `${first} sees ${SEES.staff}. Prices, costs, and payouts stay with you.`,
    accountant: `${first} sees ${SEES.accountant}, and changes nothing. Customers stay with you.`,
  };
  return {
    subject: `${first} can now open ${d.shop}`,
    blocks: [
      { title: `${first} is in.` },
      { text: rest[d.role] },
      { button: `Change what ${first} sees`, to: d.url, quiet: true },
    ],
  };
};

/** 5.75. To the present owner: nothing happens without this yes. */
export const handOverAsked = (d: {
  readonly shop: string;
  readonly to: string;
  readonly url: string;
}): Mail => ({
  subject: `Confirm: ${d.shop} gets a new owner`,
  blocks: [
    { title: "Is this right?" },
    {
      text: `You asked to hand ${d.shop} over to ${d.to}. They sign the agreement and connect another bank account. What you earned until that day still goes to you.`,
    },
    { button: "Look and confirm", to: d.url },
    {
      small:
        "If you did not ask for this, open it and press “Stop this”. Nothing changes until both of you say yes.",
    },
  ],
});

/** With the look of 5.21: the new owner of a roastery. */
export const newOwnerInvite = (d: {
  readonly shop: string;
  readonly by: string;
  readonly url: string;
}): Mail => ({
  subject: `${d.by} hands ${d.shop} over to you`,
  blocks: [
    { title: `${d.shop} is about to be yours` },
    {
      text: `${d.by} said yes. When you accept, the page, the coffees, and the orders that are still open are yours. If a customer gets money back for an older order, it comes off your payout. Then you sign the agreement and connect your own bank. New orders wait until you have signed.`,
    },
    { button: "Accept", to: d.url },
    { small: `The button works for ${INVITE_DAYS} days. You sign in with this email address.` },
  ],
});

/** To both, when it is done. */
export const handedOver = (d: {
  readonly shop: string;
  readonly newOwner: string;
  readonly mine: boolean;
  /** Nobody handed it over: the shop had left, and the new owner has shown us the license. */
  readonly byLicense: boolean;
  readonly url: string | null;
}): Mail => ({
  subject: d.mine ? `${d.shop} is yours` : `${d.shop} belongs to ${d.newOwner} now`,
  blocks: d.mine
    ? [
        { title: "Three things first." },
        {
          text: "Type your legal name and your account at the state’s tax office. Then sign the agreement, so new orders can come in. And connect your bank, so the money finds you.",
        },
        { button: "Sign the agreement", to: d.url ?? "" },
        {
          small:
            "The tablets of the shop stay signed in, so the counter goes on as it was. Under Team you can sign out one that you did not get.",
        },
      ]
    : [
        { title: "It is done." },
        {
          text: d.byLicense
            ? `${d.newOwner} has shown us the food license of ${d.shop}, so the page is theirs now. What you earned here stays yours. If this is wrong, answer this email.`
            : `${d.newOwner} has accepted. What you earned until today, and the sales tax on it, is on its way to your bank. We write to you when it leaves. Thank you for roasting with us.`,
        },
      ],
});

/** 5.56. We typed the shop in at their counter. The button is only for this inbox. */
export const shopIsPrepared = (d: {
  readonly shop: string;
  /** "Kim" */
  readonly name: string;
  /** "Five coffees, five photos and Monday as your roast day." */
  readonly typed: string;
  /** What one of us wrote to them. */
  readonly message: string | null;
  readonly by: string;
  readonly days: number;
  readonly url: string;
  readonly noUrl: string;
}): Mail => ({
  subject: `Your page is ready to check, ${d.name}`,
  blocks: [
    { title: `Hi ${d.name}, it is all typed.` },
    ...(d.message ? [{ text: d.message }] : []),
    {
      text: `${d.typed ? `${d.typed} ` : ""}Nothing is public. Look through it, change what is wrong, and sign when you like it. Ten minutes.`,
    },
    { button: "Check my page", to: d.url },
    { small: `The button is only for you. It works for ${d.days} days. ${d.by}` },
  ],
  why: `We typed this after our visit to ${d.shop}. If you do not want it, nothing happens, and we delete it after ${d.days} days.`,
  foot: `[Delete it now](${d.noUrl})`,
});

/** 5.43 */
export const fixBeforeOpening = (d: {
  readonly things: readonly string[];
  readonly text: string | null;
  readonly url: string;
}): Mail => {
  const one = d.things.length <= 1;
  return {
    subject: one
      ? "One thing before you open"
      : `${w.sentence(w.numberWord(d.things.length))} things before you open`,
    blocks: [
      { title: one ? "One thing to fix." : `${w.sentence(w.numberWord(d.things.length))} things to fix.` },
      ...(d.text ? [{ text: d.text }] : []),
      ...d.things.map((t) => ({ text: t })),
      { text: "Then send it to us again, and we open your page the same day." },
      { button: "Fix it", to: d.url },
    ],
  };
};

/** 5.20: our look is done, and this is the day. */
export const openingIsSet = (d: {
  readonly shop: string;
  readonly on: string;
  readonly url: string;
}): Mail => ({
  subject: `${d.shop} opens on ${d.on}`,
  blocks: [
    { title: `You open on ${d.on}.` },
    {
      text: "We looked at everything, and it is right. On that day at 8:00 am customers can order. You do not have to do anything.",
    },
    { button: "Look at my page", to: d.url },
  ],
});

/** 5.20: the shop is open. */
export const shopIsOpen = (d: {
  readonly firstRoast: string | null;
  readonly told: number;
  readonly partnerUntil: string | null;
  readonly firstPercent: string;
  readonly laterPercent: string;
  readonly url: string;
  readonly linksUrl: string;
}): Mail => ({
  subject: "You are open on Eight Blocks",
  blocks: [
    { title: "You are open." },
    {
      text: `Customers can order now.${d.firstRoast ? ` Your first roast closes ${d.firstRoast}.` : ""}${
        d.told > 0 ? ` We just told the ${d.told === 1 ? "one person" : `${d.told} people`} who asked.` : ""
      }`,
    },
    ...(d.partnerUntil
      ? [
          {
            text: `You are an early partner until ${d.partnerUntil}: a first order we bring costs ${d.firstPercent}, not ${d.laterPercent}. We write ${NOTICE_DAYS} days before that ends.`,
          },
        ]
      : []),
    { button: "Open my page", to: d.url },
    { button: "Print the counter card", to: d.linksUrl, quiet: true },
    ...theAppForShops(),
  ],
});

/** One of three places in which a shop hears of the app. The others are its pages Team and Today. */
const theAppForShops = (): Mail["blocks"] => {
  const links = w.storeLinks("roasters");
  if (links.length === 0) return [];
  return [
    {
      text: "There is an app for whoever works in your shop. On a tablet at the counter it rings when a customer says “I am here”.",
    },
    ...links.map((l) => ({ button: l.name, to: l.to, quiet: true })),
  ];
};

/** 5.26 */
export const licenseEnds = (d: {
  readonly on: string;
  readonly nextDay: string;
  readonly url: string;
}): Mail => ({
  subject: `Your food license runs out on ${d.on}`,
  blocks: [
    { title: `Your license runs out on ${d.on}.` },
    {
      text: `Send us the new one before then. If it has not come yet, the receipt for the renewal is enough for ${RECEIPT_DAYS} more days. Without either we pause new orders on ${d.nextDay}. Orders you already have are not affected.`,
    },
    { button: "Send the new license", to: d.url },
  ],
});

/** We could not read the paper, or it is not the right one (Web 6.11, 10.8). With the look of 5.43. */
export const licenseRefused = (d: { readonly note: string; readonly url: string }): Mail => ({
  subject: "We need another look at your license",
  blocks: [
    { title: "We could not use this one." },
    { text: d.note },
    { text: "Send a new photo, or the PDF, and we check it the same day." },
    { button: "Send the license", to: d.url },
  ],
});

/** 5.33, with the words for each reason. */
export function ordersHeld(d: {
  readonly because: "license_ran_out" | "agreement_missing" | "details_unconfirmed" | "bank_missing";
  readonly licenseEnded: string | null;
  readonly url: string;
}): Mail {
  const [subject, text, button] = {
    license_ran_out: [
      "New orders are paused, your license ran out",
      `Your food license ran out${d.licenseEnded ? ` on ${d.licenseEnded}` : ""}, and we do not have a new one yet. Your page stays up. Send it, or the receipt for its renewal, and orders open again the same day. The ones you already have go on.`,
      "Send the license",
    ],
    agreement_missing: [
      "New orders are paused until you sign",
      "The new agreement counts from today, and nobody has signed it for your shop. Read it, sign it, and orders open again at once. The ones you already have go on.",
      "Read and sign",
    ],
    details_unconfirmed: [
      "New orders are paused until you answer",
      "We asked twice if your name, address, and bank are still right, and have no answer. The law wants it once a year. One tap, and orders open again at once. The ones you already have go on.",
      "Look at the lines",
    ],
    bank_missing: [
      "New orders are paused until your bank is connected",
      "Two weeks have passed since your first order, and there is no bank to send your money to. The money stays yours. Connect the bank, and orders open again at once. The ones you already have go on.",
      "Connect my bank",
    ],
  }[d.because] as [string, string, string];
  return {
    subject,
    blocks: [{ title: "New orders are paused." }, { text }, { button, to: d.url }],
  };
}

/** 5.77 */
export const moneyWaits = (d: {
  readonly cents: number;
  readonly by: string;
  readonly arrives: string;
  readonly pausesOn: string | null;
  /** So many days after the first order. */
  readonly bankDays: number;
  readonly url: string;
}): Mail => ({
  subject: `${w.usd(d.cents)} is waiting for you`,
  blocks: [
    { title: `${w.usd(d.cents)} is waiting.` },
    {
      text: `Your first orders are paid. Connect your bank by ${d.by}, and the money arrives on ${d.arrives}. It takes ten minutes, on Stripe’s own form. We never see your numbers.`,
    },
    { button: "Connect my bank", to: d.url },
    ...(d.pausesOn
      ? [
          {
            small: `If no bank is there by ${d.pausesOn}, ${w.span(d.bankDays)} after your first order, new orders pause. The money stays yours, and paid orders go on.`,
          },
        ]
      : []),
  ],
});

/** 5.80 */
export const stillRight = (d: {
  readonly year: number;
  readonly lines: readonly (readonly [string, string])[];
  readonly answerBy: string;
  readonly holdsFrom: string;
  readonly again: boolean;
  readonly url: string;
}): Mail => ({
  subject: d.again ? "We still need one look: is this right?" : "Is this still right? One look, once a year",
  blocks: [
    { title: "Is this still right?" },
    {
      text: `Your tax form for ${d.year - 1} is made with these lines. The law wants you to look at them once a year.`,
    },
    { facts: d.lines },
    { button: "Look and answer", to: d.url },
    {
      small: d.again
        ? `Without an answer by ${d.holdsFrom} new orders wait until we have it.`
        : `Please answer by ${d.answerBy}. Then we ask once more. Without an answer by ${d.holdsFrom} new orders wait until we have it.`,
    },
  ],
});

/** 5.13, and the same with other words for the sales tax we had set aside. */
export function payoutSent(d: {
  readonly kind: "sales" | "sales_tax";
  readonly cents: number;
  readonly period: string;
  readonly orders: number;
  readonly coffeeCents: number;
  readonly commissionCents: number;
  readonly cardFeesCents: number;
  /** What cafés and offices paid here on their invoices, less our part. */
  readonly businessesCents: number;
  readonly otherCents: number;
  readonly arrives: string;
  readonly again: boolean;
  /** null: they have sold the roastery, and cannot open its pages anymore. */
  readonly url: string | null;
}): Mail {
  const end = (button: string): Block[] =>
    d.url
      ? [{ button, to: d.url }]
      : [
          {
            text: "It is from the time before you handed the roastery over. Please keep this email: its page is not open to you anymore.",
          },
        ];
  if (d.kind === "sales_tax") {
    return {
      subject: `Your sales tax for ${d.period}: ${w.usd(d.cents)} is on its way`,
      blocks: [
        { title: `Sales tax for ${d.period}` },
        {
          text: `Customers paid it on top of the coffee, and we kept it for you. ${w.usd(d.cents)} arrives on ${d.arrives}. You send it to the state together with your own.`,
        },
        ...end("See the orders"),
      ],
    };
  }
  // A week can bring only what a business has paid.
  const hasOrders = d.orders > 0 || d.businessesCents === 0;
  return {
    subject: `${w.usd(d.cents)} is on its way to your bank`,
    blocks: [
      { title: d.again ? "We sent it again." : `Your payout for ${d.period}` },
      {
        facts: [
          ...(hasOrders
            ? ([
                ["Orders", String(d.orders)],
                ["Coffee sold", w.usd(d.coffeeCents)],
                ["Our commission", w.usd(-d.commissionCents)],
                ["Card fees", w.usd(-d.cardFeesCents)],
              ] as const)
            : []),
          ...(d.businessesCents !== 0
            ? [["Invoices that businesses paid, less our part", w.usd(d.businessesCents)] as const]
            : []),
          ...(d.otherCents !== 0 ? [["Labels, refunds, new bags", w.usd(d.otherCents)] as const] : []),
          ["To your bank", `${w.usd(d.cents)} on ${d.arrives}`],
        ],
      },
      ...end("See every order"),
    ],
  };
}

/** Like 5.34, but this time it is on us. */
export const payoutLate = (d: { readonly period: string; readonly url: string }): Mail => ({
  subject: `Your payout for ${d.period} is late`,
  blocks: [
    { title: "Your money is not at your bank yet, and that is on us." },
    {
      text: `The payout for ${d.period} should have arrived today. Either our payment company does not answer, or we have stopped all payouts while we look at something. Your money is safe. It leaves as soon as this is solved, and then you get the usual email with the day it arrives.`,
    },
    { button: "Look at your payouts", to: d.url },
  ],
});

/** 5.34 */
export const payoutFailed = (d: {
  readonly cents: number;
  readonly last4: string | null;
  readonly bankSays: string | null;
  /** null: they have sold the roastery, so its bank is another one now. */
  readonly url: string | null;
}): Mail => ({
  subject: "Your bank returned your payout",
  blocks: [
    { title: "Your bank returned the payout." },
    {
      text: `${w.usd(d.cents)} came back${d.last4 ? ` from the account ending ${d.last4}` : ""}.${
        d.bankSays ? ` The bank says: “${d.bankSays}”` : ""
      } ${
        d.url
          ? "Check the account, or add a new one, and we send it the next working day."
          : "It is from the time before you handed the roastery over. Answer this email, and one of us sends it another way."
      } The money is safe.`,
    },
    ...(d.url ? [{ button: "Change my account", to: d.url }] : []),
  ],
});

/** "Give notice" (Web 9.6). To all owners. */
export const noticeGiven = (d: {
  readonly shop: string;
  readonly lastOrderOn: string;
  readonly lastPayout: string;
  readonly url: string;
}): Mail => ({
  subject: `${d.shop} takes orders until ${d.lastOrderOn}`,
  blocks: [
    { title: "We have your notice." },
    {
      facts: [
        ["Last day for new orders", d.lastOrderOn],
        ["Last payout and statement", d.lastPayout],
      ],
    },
    { text: "Until then everything goes on as usual. You can change your mind any day before." },
    { button: "Look at the dates", to: d.url, quiet: true },
  ],
});

/** The last one. `files`: the page where they take everything of theirs with them, if they asked for it. */
export const goodbye = (d: {
  readonly shop: string;
  readonly files: string | null;
  readonly removed: boolean;
}): Mail => ({
  subject: `${d.shop}: everything is paid`,
  blocks: [
    { title: "Everything is paid." },
    {
      text: `${
        d.removed
          ? "Your page no longer appears on Eight Blocks."
          : "Your page shows public facts again, as before you joined."
      } Thank you for roasting with us. You can come back any day.`,
    },
    ...(d.files
      ? [
          {
            text: "Your customers, orders, statements and numbers wait for you as files. Sign in with this email, as always.",
          },
          { button: "Download everything", to: d.files } as const,
        ]
      : []),
  ],
});

/** Somebody did not find their roastery and told us (Web 6.13). Now it has a page. With the look of 5.20. */
export const suggestionIsThere = (d: {
  readonly shop: string;
  readonly pageUrl: string;
  /** null: somebody has claimed it already. */
  readonly claimUrl: string | null;
}): Mail => ({
  subject: `${d.shop} has a page on Eight Blocks`,
  blocks: [
    { title: `${d.shop} is there.` },
    {
      text: `You told us that it was missing. We looked, and now it has a page.${
        d.claimUrl
          ? " Is it yours? Claim it, and you decide what stands there. Take orders, or only keep the page."
          : ""
      }`,
    },
    ...(d.claimUrl ? [{ button: "Claim it", to: d.claimUrl }] : []),
    { button: "See the page", to: d.pageUrl, quiet: d.claimUrl !== null },
  ],
});

/** The same, and it does not belong here. Our own words say why. */
export const suggestionIsNot = (d: { readonly shop: string; readonly answer: string }): Mail => ({
  subject: `About ${d.shop}`,
  blocks: [
    { title: "We could not add it." },
    { text: d.answer },
    { small: "Just answer this email if something is not right." },
  ],
});

/** We looked at a new name, address or phone (Web 8.7, 8.8). With the look of 5.20 and 5.43. */
export function changeAnswered(d: {
  readonly field: "name" | "address" | "phone";
  readonly yes: boolean;
  readonly before: string;
  readonly after: string;
  readonly answer: string | null;
  readonly url: string;
}): Mail {
  const thing = d.field === "phone" ? "phone number" : d.field;
  return d.yes
    ? {
        subject: `Your new ${thing} is on your page`,
        blocks: [
          { title: `Your new ${thing} is there.` },
          { text: `Everybody sees it now: ${d.after}.` },
          ...(d.answer ? [{ text: d.answer }] : []),
          { button: "Look at it", to: d.url },
        ],
      }
    : {
        subject: `We could not take your new ${thing}`,
        blocks: [
          { title: `Your ${thing} stays as it was.` },
          ...(d.answer ? [{ text: d.answer }] : []),
          {
            facts: [
              ["On your page", d.before || "Nothing"],
              ["You wanted", d.after || "Nothing"],
            ],
          },
          { text: "Change it again when it is right, and we look at it the same day." },
          { button: "Open my page", to: d.url },
        ],
      };
}

/** 5.33 once more, when one of us stopped them (Web 10.8). Our own words say why, and what has to happen first. */
export const ordersHeldByUs = (d: {
  readonly shop: string;
  readonly note: string;
  readonly url: string;
}): Mail => ({
  subject: `We paused new orders for ${d.shop}`,
  blocks: [
    { title: "We paused new orders." },
    { text: d.note },
    {
      text: "Your page stays up, and the orders you already have go on. Just answer this email, and we read it the same day.",
    },
    { button: "See today", to: d.url, quiet: true },
  ],
});

/** We let them go on. */
export const ordersGoOn = (d: { readonly shop: string; readonly url: string }): Mail => ({
  subject: `${d.shop} takes orders again`,
  blocks: [
    { title: "New orders are open again." },
    { text: "Everything is as it was before. Thank you for sorting it out with us." },
    { button: "See today", to: d.url },
  ],
});

/** We end it (docs/FLOWS.md, part 7). With the look of 5.40. */
export const noticeFromUs = (d: {
  readonly shop: string;
  readonly because: string;
  readonly atOnce: boolean;
  readonly lastOrderOn: string;
  readonly lastPayout: string;
  readonly url: string;
}): Mail => ({
  subject: d.atOnce
    ? `We stop working with ${d.shop} today`
    : `We stop working with ${d.shop} on ${d.lastOrderOn}`,
  blocks: [
    { title: d.atOnce ? "New orders have stopped." : `New orders end on ${d.lastOrderOn}.` },
    { text: d.because },
    {
      facts: [
        ["Last day for new orders", d.lastOrderOn],
        ["Last payout and statement", d.lastPayout],
      ],
    },
    {
      text: `What people have paid for goes on: you make it, and you are paid for it as always.${
        d.atOnce ? "" : " Until the last day nothing changes, and your fees do not change either."
      } Then your page shows public facts again.`,
    },
    { text: "Is something of this not right? Answer this email. A person reads it the same day." },
    { button: "Look at the dates", to: d.url, quiet: true },
  ],
});

/** We changed our mind before the last day. */
export const noticeTakenBack = (d: { readonly shop: string; readonly url: string }): Mail => ({
  subject: `${d.shop} stays on Eight Blocks`,
  blocks: [
    { title: "You stay." },
    { text: "We take our notice back. Orders go on as before, and there is no last day anymore." },
    { button: "See today", to: d.url },
  ],
});

/** Somebody had a page who should not have it (Web 10.8). It goes to everybody who was on its team. */
export const pageTakenBack = (d: { readonly shop: string; readonly because: string }): Mail => ({
  subject: `The page of ${d.shop} is not yours anymore`,
  blocks: [
    { title: "We took the page back." },
    { text: d.because },
    {
      text: "Nobody sees it until one of us has compared what stands on it. Is this wrong? Answer this email with your license, and a person looks at it the same day.",
    },
  ],
});
