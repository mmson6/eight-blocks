import type { LostBoxes } from "@eightblocks/contracts";
import * as w from "@eightblocks/words";

type Box = LostBoxes["boxes"][number];

export const canBeSent = (b: Box, today: string): boolean =>
  !b.claimed && b.from <= today && b.until >= today;

export const claimsTitle = (p: LostBoxes): string => {
  const n = p.boxes.filter((b) => canBeSent(b, p.today)).length;
  return n === 0 ? "No claim to send now" : `${w.count(n, "claim")} to send to USPS`;
};

export function whatHappened(b: Box): string {
  if (b.kind === "damaged") return `Crushed${b.proof.photos.length > 0 ? ", photo from the customer" : ""}`;
  return b.lastSeenOn ? `No scan since ${w.monthDay(b.lastSeenOn)}` : "Lost";
}

/** "May 21", "Sent Apr 9, they answer in 5 to 10 days", "$42.10 back Apr 9" */
export function howItStands(b: Box, { today, timeZone }: Pick<LostBoxes, "today" | "timeZone">): string {
  const on = (at: string) => w.monthDay(w.dayAt(at, timeZone));
  if (b.answer) {
    return b.answer.paidCents === null
      ? `They said no ${on(b.answer.at)}`
      : `${w.usd(b.answer.paidCents)} back ${on(b.answer.at)}`;
  }
  if (b.claimed) return `Sent ${on(b.claimed.at)}, they answer in 5 to 10 days`;
  if (b.until < today) return `Too late since ${w.monthDay(b.until)}`;
  return b.from > today ? `${w.monthDay(b.from)} to ${w.monthDay(b.until)}` : w.monthDay(b.until);
}
