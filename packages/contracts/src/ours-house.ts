import { z } from "zod";
import { Day, Done, Moment } from "./common";
import { endpoint } from "./endpoint";
import { StaffCan } from "./ours-day";
import { LogLineRead } from "./ours-shops";

// Our own people and what they changed (Web 10.17), and the switches for a bad day (Web 10.22).

// ---- 10.17 ------------------------------------------------------------------------------------------------------------

const Person = z.object({ email: z.string().max(200) });

export const getOurStaff = endpoint({
  id: "getOurStaff",
  method: "GET",
  path: "/v1/admin/staff",
  door: "us",
  what: "Everybody who may open our own pages, and since when each has a passkey.",
  answer: z.object({
    /** Who asks. Nobody takes their own rights or their own key away here. */
    me: z.string(),
    staff: z.array(
      z.object({
        email: z.string(),
        name: z.string(),
        can: StaffCan,
        passkeySince: Moment.nullable(),
      }),
    ),
  }),
});
export type OurStaffPage = z.infer<typeof getOurStaff.answer>;

export const addStaff = endpoint({
  id: "addStaff",
  method: "POST",
  path: "/v1/admin/staff",
  door: "us_everything",
  what: "Somebody new. They sign in with a code by email and set up their passkey.",
  body: z.object({
    email: z.string().trim().max(200),
    name: z.string().trim().min(1).max(80),
    can: StaffCan,
  }),
  answer: Done,
});
export const changeStaff = endpoint({
  id: "changeStaff",
  method: "PUT",
  path: "/v1/admin/staff/:email",
  door: "us_everything",
  what: "Another name, or other rights. Somebody with all of them always stays.",
  params: Person,
  body: z.object({ name: z.string().trim().min(1).max(80), can: StaffCan }),
  answer: Done,
});
export const removeStaff = endpoint({
  id: "removeStaff",
  method: "DELETE",
  path: "/v1/admin/staff/:email",
  door: "us_everything",
  what: "Not one of us any more, from this minute on.",
  params: Person,
  answer: Done,
});
export const forgetStaffKey = endpoint({
  id: "forgetStaffKey",
  method: "POST",
  path: "/v1/admin/staff/:email/forget-passkey",
  door: "us_everything",
  what: "Their device is lost. Every key of theirs goes and every session ends. Nobody does this for themselves.",
  params: Person,
  answer: Done,
});

export const getOurLog = endpoint({
  id: "getOurLog",
  method: "GET",
  path: "/v1/admin/log",
  door: "us",
  what: "Who of us changed what, the newest first. Nobody can edit or delete it.",
  query: z.object({
    /** The last line that was seen. */
    before: z.string().regex(/^\d+$/).optional(),
    by: z.string().max(200).optional(),
  }),
  answer: z.object({
    today: Day,
    timeZone: z.string(),
    lines: z.array(
      LogLineRead.extend({
        about: z.object({
          kind: z.string(),
          id: z.string(),
          /** The name it has today. null: it is gone, or needs none. */
          name: z.string().nullable(),
        }),
      }),
    ),
    next: z.string().nullable(),
  }),
});
export type OurLogPage = z.infer<typeof getOurLog.answer>;

// ---- 10.22 ------------------------------------------------------------------------------------------------------------

export const SwitchName = z.enum([
  "take_orders",
  "take_payments",
  "send_payouts",
  "send_messages",
  "first_order_discount",
]);
export type SwitchName = z.infer<typeof SwitchName>;

export const getSwitches = endpoint({
  id: "getSwitches",
  method: "GET",
  path: "/v1/admin/switches",
  door: "us",
  what: "What is on, and for what is off: who, when and why.",
  answer: z.object({
    today: Day,
    timeZone: z.string(),
    switches: z.array(
      z.object({
        key: SwitchName,
        isOn: z.boolean(),
        off: z
          .object({ at: Moment.nullable(), by: z.string().nullable(), because: z.string().nullable() })
          .nullable(),
      }),
    ),
    /** Days on which our books and the payment company differ. Until somebody explains them, no payout leaves. */
    booksDiffer: z.number(),
    emailsWait: z.number(),
    oldestApp: z.string(),
    /** The one for roasteries. */
    oldestRoasterApp: z.string(),
    banner: z.string().nullable(),
  }),
});
export type OurSwitchesPage = z.infer<typeof getSwitches.answer>;

export const flipSwitch = endpoint({
  id: "flipSwitch",
  method: "PUT",
  path: "/v1/admin/switches/:key",
  door: "us_everything",
  what: "On or off, at once. Off says why.",
  params: z.object({ key: SwitchName }),
  body: z.object({ on: z.boolean(), because: z.string().trim().max(500).nullable() }),
  answer: Done,
});
export const setBanner = endpoint({
  id: "setBanner",
  method: "PUT",
  path: "/v1/admin/banner",
  door: "us_everything",
  what: "One line at the top of every page of the shop. null: it goes.",
  body: z.object({ words: z.string().trim().max(160).nullable() }),
  answer: Done,
});
export const setOldestApp = endpoint({
  id: "setOldestApp",
  method: "PUT",
  path: "/v1/admin/oldest-app",
  door: "us_everything",
  what: "Apps that are older are asked to update before they order.",
  body: z.object({
    version: z.string().trim().max(20),
    app: z.enum(["customer", "roaster"]).default("customer"),
  }),
  answer: Done,
});
