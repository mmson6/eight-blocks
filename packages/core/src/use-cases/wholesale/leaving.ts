import type { Tx } from "../tx";
import type { Company } from "./book";
import { closeAccount, declineAccount, endOrder } from "./steps";

/** The companies that nobody else orders for. */
export async function onlyTheirs(tx: Tx, userId: string): Promise<Company[]> {
  const alone: Company[] = [];
  for (const company of await tx.wholesale.companiesOf(userId))
    if ((await tx.wholesale.people(company.id)).every((p) => p.userId === userId)) alone.push(company);
  return alone;
}

/**
 * Somebody deletes their account. A company with other people goes on without them. One that nobody orders for any more gets no
 * more coffee: its regular orders end, and what can still be taken back is taken back. The company itself and its bills stay,
 * because they belong to a business and its roasters, and what is owed is still owed. The next email about it brings a link with
 * which somebody of the company gets in again.
 */
export async function leaveCompanies(tx: Tx, userId: string, at: Date): Promise<void> {
  await tx.wholesale.holdAll({ userId });
  for (const company of await onlyTheirs(tx, userId)) {
    for (const r of await tx.wholesale.regulars({ companyId: company.id }))
      await tx.wholesale.saveRegular(r.id, { status: "stopped", pausedUntil: null, stoppedAt: at });
    for (const order of await tx.wholesale.orders({ companyId: company.id, statuses: ["asked", "placed"] }))
      if (order.status === "asked" || (order.openUntil !== null && at < order.openUntil))
        await endOrder(tx, order, { by: "company", now: at });
    await tx.wholesale.invite({
      companyId: company.id,
      email: company.email,
      fromShop: null,
      invitedBy: "whoever left",
      at,
    });
  }
  for (const company of await tx.wholesale.companiesOf(userId))
    await tx.wholesale.removePerson(company.id, userId);
}

/**
 * A roaster stops selling here, and its last day for new orders is over (Web 9.6). Every business hears it, so nobody waits for a
 * delivery that does not come. What is placed still goes out, and open invoices stay open.
 */
export async function closeBusinesses(tx: Tx, shopId: string, now: Date): Promise<void> {
  await tx.wholesale.holdAll({ shopId });
  for (const account of await tx.wholesale.accounts({ shopId })) {
    if (account.status === "asked") await declineAccount(tx, account, null, now);
    if (account.status === "open") await closeAccount(tx, account, now);
  }
}
