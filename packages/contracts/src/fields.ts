import { z } from "zod";

// What many calls take. It stays inside of this package, so it is not in index.ts.

export const shop = z.object({ shop: z.string().max(80) });
export const byId = shop.extend({ id: z.uuid() });
export const byOrder = shop.extend({ number: z.string().max(20) });
/** Never below zero, and never more than ten million dollars. */
export const Money = z.number().int().min(0).max(1_000_000_000);
export const Every = z.enum(["week", "month", "quarter", "year"]);
export const Month = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);
export const Short = z.string().trim().min(1).max(120);
export const Id = z.object({ id: z.string() });
