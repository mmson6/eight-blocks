import "server-only";
import { headers } from "next/headers";

/** "https://eightblocks.market", for links that people copy, print or send. */
export async function site(): Promise<string> {
  if (process.env.WEB_URL) return process.env.WEB_URL.replace(/\/$/, "");
  const head = await headers();
  return `${head.get("x-forwarded-proto") ?? "http"}://${head.get("host") ?? "localhost:3000"}`;
}
