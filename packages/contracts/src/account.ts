import { z } from "zod";
import { Done } from "./common";
import { endpoint } from "./endpoint";

// The person who is signed in (Web group 4).

export const whoAmI = endpoint({
  id: "whoAmI",
  method: "GET",
  path: "/v1/shop/me",
  door: "everybody",
  what: "Who is signed in, for the top of every page. null: nobody.",
  answer: z.object({
    me: z
      .object({
        name: z.string(),
        email: z.string(),
        /** Orders that are not over yet. */
        ordersOnTheWay: z.number(),
        following: z.number(),
        /** Shops this person works at. */
        shops: z.array(
          z.object({
            slug: z.string(),
            name: z.string(),
            role: z.enum(["owner", "manager", "staff", "accountant"]),
          }),
        ),
        /** One of us. */
        us: z.boolean(),
      })
      .nullable(),
  }),
});
export type Me = NonNullable<z.infer<typeof whoAmI.answer>["me"]>;

export const follow = endpoint({
  id: "follow",
  method: "PUT",
  path: "/v1/shop/me/following/:shop",
  door: "signed_in",
  what: "Hear from this roastery before it roasts.",
  params: z.object({ shop: z.string() }),
  answer: Done,
});
export const unfollow = endpoint({
  id: "unfollow",
  method: "DELETE",
  path: "/v1/shop/me/following/:shop",
  door: "signed_in",
  what: "Stop hearing from it.",
  params: z.object({ shop: z.string() }),
  answer: Done,
});
