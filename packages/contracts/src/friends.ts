import { z } from "zod";
import { Cents, Day, Done, Photo } from "./common";
import { endpoint } from "./endpoint";

// What somebody has tried (Web 12.8), and bringing a friend (12.10).

// ---- 12.8 ----------------------------------------------------------------------------------------

export const Note = z.object({
  coffeeId: z.string(),
  /** The last bag they had of it. An answer goes there (`buyItAgain`). */
  number: z.string(),
  item: z.string(),
  name: z.string(),
  shop: z.string(),
  photo: Photo.nullable(),
  /** Its page, as long as there is one. */
  page: z.object({ market: z.string(), shop: z.string(), coffee: z.string() }).nullable(),
  /** Null: we do not know yet. `came_back`: they bought it more than once. `taste_refund`: their money went back for the taste. */
  opinion: z.object({ again: z.boolean(), from: z.enum(["said", "taste_refund", "came_back"]) }).nullable(),
  because: z.enum(["too_sour", "too_bitter", "too_dark", "too_light", "tasted_old"]).nullable(),
  note: z.string().nullable(),
  times: z.number(),
  lastOn: Day,
});
export type Note = z.infer<typeof Note>;

export const listNotes = endpoint({
  id: "listNotes",
  method: "GET",
  path: "/v1/shop/me/notes",
  door: "signed_in",
  what: "Every coffee somebody has had, with what they think of it. Nobody else ever sees a note.",
  answer: z.object({
    today: Day,
    /** From so many roasters, and so many take orders in the city of the last one. */
    shops: z.number(),
    shopsHere: z.number(),
    coffees: z.array(Note),
  }),
});
export type NotesPage = z.infer<typeof listNotes.answer>;

// ---- 12.10 ---------------------------------------------------------------------------------------

export const InviteWord = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z][a-z0-9]{1,29}$/);

export const getMyInvite = endpoint({
  id: "getMyInvite",
  method: "GET",
  path: "/v1/shop/me/invite",
  door: "signed_in",
  what: "Their own link for friends, and what came of it. Never who came.",
  answer: z.object({
    /** Null: nobody can invite right now. */
    invite: z
      .object({
        /** The whole address, to send. */
        url: z.string(),
        /** For each of the two. */
        points: z.number(),
        worthCents: Cents,
        joined: z.number(),
        /** Their coffee is still on its way. */
        waiting: z.number(),
        got: z.number(),
        gotCents: Cents,
      })
      .nullable(),
  }),
});
export type MyInvitePage = NonNullable<z.infer<typeof getMyInvite.answer>["invite"]>;

export const getInvite = endpoint({
  id: "getInvite",
  method: "GET",
  path: "/v1/shop/invites/:word",
  door: "everybody",
  limit: { most: 60, per: "hour" },
  what: "The link of a friend: whose it is, and what both get.",
  params: z.object({ word: InviteWord }),
  answer: z.object({
    from: z.string(),
    points: z.number(),
    worthCents: Cents,
    /** `sender`: their own link. `known`: they have ordered here before, and this is for new people. */
    you: z.enum(["new", "sender", "known"]),
  }),
});
export type InviteSeen = z.infer<typeof getInvite.answer>;

export const openInvite = endpoint({
  id: "openInvite",
  method: "POST",
  path: "/v1/shop/invites/:word/open",
  door: "everybody",
  limit: { most: 60, per: "hour" },
  what: "This browser remembers for 30 days whose link was opened. The first payment then counts for both.",
  params: z.object({ word: InviteWord }),
  answer: Done,
});
