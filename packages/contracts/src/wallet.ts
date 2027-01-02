import { z } from "zod";
import { endpoint } from "./endpoint";

// The pickup as a card in the wallet of a phone (App 5.10). How an iPhone asks for a newer card later is a matter between Apple and our server:
// apps/api/src/routes/wallet.ts.

const byNumber = z.object({ number: z.string().max(20) });

export const getApplePass = endpoint({
  id: "getApplePass",
  method: "GET",
  path: "/v1/shop/orders/:number/apple-pass",
  door: "customer",
  what: "The pickup as a card for Apple Wallet. The card changes by itself when the pickup moves, and ends with it.",
  params: byNumber,
  answer: z.object({
    /** The file, in letters (base64). */
    file: z.string(),
  }),
  limit: { most: 60, per: "hour" },
});

export const makeGooglePass = endpoint({
  id: "makeGooglePass",
  method: "POST",
  path: "/v1/shop/orders/:number/google-pass",
  door: "customer",
  what: "The same for Google Wallet. Google keeps the card, and the address puts it into somebody's wallet.",
  params: byNumber,
  answer: z.object({ opens: z.url() }),
  limit: { most: 60, per: "hour" },
});
