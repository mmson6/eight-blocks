import { z } from "zod";
import { Day, Done, Moment } from "./common";
import { endpoint } from "./endpoint";
import { Role } from "./work";

// Who works at a shop, what each of them hears, and leaving (Web 9.4, 9.6, 9.7, 9.9, 6.15, 6.22). docs/OWNERS.md, part 6.

const shop = z.object({ shop: z.string().max(80) });
const byId = shop.extend({ id: z.uuid() });
const byPerson = shop.extend({ person: z.string().max(80) });
const Email = z.string().trim().toLowerCase().pipe(z.email().max(200));

export const AlertTopic = z.enum([
  "new_order_each",
  "new_orders_daily",
  "browser_sound",
  "pickup_waiting",
  "problem",
  "monday_review",
  "order_green",
  "bank_low",
  "batch_loss",
  "tax_date",
  "regular_quiet",
  "green_price",
  "season_dates",
]);
export type AlertTopic = z.infer<typeof AlertTopic>;

export const TeamPerson = z.object({
  id: z.string(),
  name: z.string(),
  email: z.string(),
  role: Role,
  since: Day,
  seesReview: z.boolean(),
  answersCustomers: z.boolean(),
  me: z.boolean(),
});
export type TeamPerson = z.infer<typeof TeamPerson>;

export const getTeam = endpoint({
  id: "getTeam",
  method: "GET",
  path: "/v1/roaster/:shop/team",
  door: "member",
  what: "The team. Everybody sees their own line and what they hear about; only an owner sees the others.",
  params: shop,
  answer: z.object({
    people: z.array(TeamPerson),
    invites: z.array(z.object({ id: z.string(), email: z.string(), role: Role, sentOn: Day, until: Day })),
    /** Somebody asks to come in, or says that the page is theirs. */
    requests: z.array(
      z.object({
        id: z.string(),
        name: z.string(),
        says: z.enum(["owner", "works_there"]),
        answerBy: Moment,
      }),
    ),
    /** Only what this person may hear about. */
    alerts: z.partialRecord(AlertTopic, z.boolean()),
    /** Nothing changes until both have said yes. */
    handOver: z.object({ to: z.string(), confirmed: z.boolean(), until: Day, mine: z.boolean() }).nullable(),
    leavesOn: Day.nullable(),
    /** The yearly question is open. */
    stillRight: z.boolean(),
  }),
});

const Invited = z.object({
  id: z.string(),
  url: z
    .string()
    .describe(
      "The same address as in the email, for whoever stands beside you and scans it. It only works for this email.",
    ),
});
export const invitePerson = endpoint({
  id: "invitePerson",
  method: "POST",
  path: "/v1/roaster/:shop/team/invites",
  door: "owner",
  what: "Invites somebody by email. The link works for a week.",
  params: shop,
  body: z.object({ email: Email, role: Role }),
  answer: Invited,
});
export const invitePersonAgain = endpoint({
  id: "invitePersonAgain",
  method: "POST",
  path: "/v1/roaster/:shop/team/invites/:id/again",
  door: "owner",
  what: "Sends a new link. The old one stops.",
  params: byId,
  answer: Invited,
});
export const deleteInvite = endpoint({
  id: "deleteInvite",
  method: "DELETE",
  path: "/v1/roaster/:shop/team/invites/:id",
  door: "owner",
  what: "Takes an invite back.",
  params: byId,
  answer: Done,
});

export const changePerson = endpoint({
  id: "changePerson",
  method: "PATCH",
  path: "/v1/roaster/:shop/team/:person",
  door: "owner",
  what: "What somebody may do. A shop always keeps at least one owner.",
  params: byPerson,
  body: z.object({
    role: Role.optional(),
    seesReview: z.boolean().optional(),
    answersCustomers: z.boolean().optional(),
  }),
  answer: Done,
});
export const removePerson = endpoint({
  id: "removePerson",
  method: "DELETE",
  path: "/v1/roaster/:shop/team/:person",
  door: "owner",
  what: "They are out at once, on every device.",
  params: byPerson,
  answer: Done,
});

export const setAlerts = endpoint({
  id: "setAlerts",
  method: "PUT",
  path: "/v1/roaster/:shop/alerts",
  door: "member",
  what: "What this person hears about. Everybody sets their own.",
  params: shop,
  body: z.object({ alerts: z.partialRecord(AlertTopic, z.boolean()) }),
  answer: Done,
});

export const getAccessRequest = endpoint({
  id: "getAccessRequest",
  method: "GET",
  path: "/v1/roaster/:shop/access-requests/:id",
  door: "owner",
  what: "Somebody asks for the page of this shop.",
  params: byId,
  answer: z.object({
    id: z.string(),
    name: z.string(),
    email: z.string(),
    says: z.enum(["owner", "works_there"]),
    askedAt: Moment,
    answerBy: Moment,
    answer: z.enum(["staff", "owner", "unknown_person"]).nullable(),
  }),
});
export const answerAccessRequest = endpoint({
  id: "answerAccessRequest",
  method: "POST",
  path: "/v1/roaster/:shop/access-requests/:id/answer",
  door: "owner",
  what: "Yes as staff, yes as an owner, or nobody knows this person.",
  params: byId,
  body: z.object({ answer: z.enum(["staff", "owner", "unknown_person"]) }),
  answer: Done,
});

export const handOverRoastery = endpoint({
  id: "handOverRoastery",
  method: "POST",
  path: "/v1/roaster/:shop/hand-over",
  door: "owner",
  what: "Selling the roastery: the present owner says who gets it, and confirms it by email.",
  params: shop,
  body: z.object({ email: Email }),
  answer: Done,
});
export const confirmHandOver = endpoint({
  id: "confirmHandOver",
  method: "POST",
  path: "/v1/roaster/:shop/hand-over/confirm",
  door: "owner",
  what: "The yes of the present owner. Now the new one is invited.",
  params: shop,
  answer: Done,
});
export const cancelHandOver = endpoint({
  id: "cancelHandOver",
  method: "DELETE",
  path: "/v1/roaster/:shop/hand-over",
  door: "owner",
  what: "Everything stays as it was.",
  params: shop,
  answer: Done,
});

const byLink = z.object({ link: z.string().max(400) });
export const lookAtInvite = endpoint({
  id: "lookAtInvite",
  method: "GET",
  path: "/v1/roaster/invites/:link",
  door: "everybody",
  what: "What stands behind the button of an invite.",
  params: byLink,
  answer: z.object({
    kind: z.enum(["invite", "handover"]),
    shop: z.object({ slug: z.string(), name: z.string() }),
    email: z.string(),
    role: Role,
    by: z.string(),
    state: z.enum(["open", "used", "ended"]),
    /** Its week is over, and the shop has not taken it back: they may ask for a new one. */
    mayAsk: z.boolean(),
  }),
});
export const askForInvite = endpoint({
  id: "askForInvite",
  method: "POST",
  path: "/v1/roaster/invites/:link/again",
  door: "everybody",
  what: "The link of an invite has ended, and somebody still wants to come in. The owners hear it, once a day at most.",
  params: byLink,
  body: z.object({}),
  answer: Done,
});
export const acceptInvite = endpoint({
  id: "acceptInvite",
  method: "POST",
  path: "/v1/roaster/invites/:link/accept",
  door: "signed_in",
  what: "Comes in. Only somebody signed in with the address the invite went to.",
  params: byLink,
  body: z.object({ name: z.string().trim().min(1).max(80).optional() }),
  answer: z.object({ slug: z.string() }),
});

export const getLeaving = endpoint({
  id: "getLeaving",
  method: "GET",
  path: "/v1/roaster/:shop/leaving",
  door: "owner",
  what: "What happens when a shop stops selling here, with the days.",
  params: shop,
  answer: z.object({
    /** Null: they stay. */
    givenOn: Day.nullable(),
    /** We ended it, and why. Then only we take it back. */
    fromUs: z.string().nullable(),
    lastOrderOn: Day,
    lastOut: Day,
    lastPayout: Day,
    removePage: z.boolean(),
    /** The last orders are out, the last money went, and the page shows public facts again or is gone. */
    isDone: z.boolean(),
  }),
});
export const giveNotice = endpoint({
  id: "giveNotice",
  method: "POST",
  path: "/v1/roaster/:shop/leaving",
  door: "owner",
  what: "30 days’ notice, no fee.",
  params: shop,
  body: z.object({
    removePage: z.boolean(),
    sendFiles: z.boolean(),
    feedback: z.string().trim().max(2000).nullish(),
  }),
  answer: z.object({ lastOrderOn: Day }),
});
export const takeNoticeBack = endpoint({
  id: "takeNoticeBack",
  method: "DELETE",
  path: "/v1/roaster/:shop/leaving",
  door: "owner",
  what: "They stay after all.",
  params: shop,
  answer: Done,
});

export const getDetailsCheck = endpoint({
  id: "getDetailsCheck",
  method: "GET",
  path: "/v1/roaster/:shop/details-check",
  door: "manager",
  what: "Once a year: is this still right?",
  params: shop,
  answer: z.object({
    year: z.number(),
    legalName: z.string().nullable(),
    address: z.string().nullable(),
    phone: z.string().nullable(),
    email: z.string(),
    bankLast4: z.string().nullable(),
    license: z.object({ until: Day.nullable() }).nullable(),
    /** Null: nobody asks at the moment. */
    open: z.object({ answerBy: Day, holdsFrom: Day }).nullable(),
    answered: z.object({ on: Day, by: z.string() }).nullable(),
  }),
});
export const answerDetails = endpoint({
  id: "answerDetails",
  method: "POST",
  path: "/v1/roaster/:shop/details-check",
  door: "owner",
  what: "All of it is right. The answer carries their name.",
  params: shop,
  answer: Done,
});
