import { HelperSilent } from "../ports/helper-silent";
import type { PaymentNews } from "../ports/payment-gateway";
import type { MoneyToSend, PayoutGateway, ShopAccount } from "../ports/payout-gateway";
import type { Clock } from "../shared/clock";
import { addDays, plainDate, weekday } from "../shared/plain-date";

interface Account extends ShopAccount {
  readonly id: string;
  readonly key: string;
}
type Sent = MoneyToSend & { readonly payoutId: string };

/** The accounts of the shops in memory. A bank that ends in 0000 sends every payout back. */
export class FakePayouts implements PayoutGateway {
  formScriptUrl = "/test/connect.js";
  silent = false;
  /** It says no to every payout, as long as this stands. */
  refuses = false;
  private readonly transferred = new Set<string>();
  clock: Clock | null = null;
  onNews: (news: PaymentNews) => void | Promise<void> = () => {};
  /** Money for a shop leaves our account there, so it stands in the same list as the payments. */
  onTransfer: (payoutId: string, amount: number) => void = () => {};
  readonly accounts = new Map<string, Account>();
  readonly sent: Sent[] = [];
  /** News that nobody has heard yet. Like the real ones it comes after our own answer, most of the time. */
  private readonly waiting: PaymentNews[] = [];
  private count = 0;

  /** Tells everything that waits. Returns how many there were. */
  async tell(): Promise<number> {
    const news = this.waiting.splice(0);
    for (const n of news) await this.onNews(n);
    return news.length;
  }

  async open(shop: Parameters<PayoutGateway["open"]>[0]) {
    this.answer();
    const before = [...this.accounts.values()].find((a) => a.key === shop.key);
    if (before) return { accountId: before.id };
    const id = `acct_${++this.count}`;
    this.accounts.set(id, { id, key: shop.key, canBePaid: false, bankLast4: null, asksForMore: true });
    return { accountId: id };
  }

  async form(accountId: string) {
    this.answer();
    return { secret: `${accountId}_secret` };
  }

  async look(accountId: string): Promise<ShopAccount> {
    this.answer();
    const a = this.accounts.get(accountId);
    // The shops of the samples have their bank from the beginning.
    return a ?? { canBePaid: true, bankLast4: "2207", asksForMore: false };
  }

  /** The owner fills in their form, or changes the bank. */
  connect(accountId: string, bankLast4 = "2207"): void {
    const before = this.accounts.get(accountId);
    this.accounts.set(accountId, {
      id: accountId,
      key: before?.key ?? accountId,
      canBePaid: true,
      bankLast4,
      asksForMore: false,
    });
    this.waiting.push({ eventId: `evt_p${++this.count}`, kind: "account", accountId });
  }

  async transfer(o: MoneyToSend) {
    this.answer();
    if (!this.transferred.has(o.id)) this.onTransfer(o.id, o.amount);
    this.transferred.add(o.id);
    return `tr_${o.id}`;
  }

  async payOut(o: MoneyToSend) {
    this.answer();
    if (this.refuses) throw new Error("You have insufficient available funds in your Stripe account.");
    const before = this.sent.find((s) => s.id === o.id && s.attempt === o.attempt);
    const payoutId = before?.payoutId ?? `po_${++this.count}`;
    if (!before) this.sent.push({ ...o, payoutId });
    const bank = this.accounts.get(o.accountId)?.bankLast4 ?? "2207";
    if (!before && bank === "0000") this.news(o, payoutId, "failed", "The bank account has been closed.");
    return { payoutId, arrivesOn: this.twoWorkingDays() };
  }

  /** The bank tells how it went. */
  arrives(id: string): void {
    const s = this.sent.findLast((x) => x.id === id);
    if (s) this.news(s, s.payoutId, "paid", null);
  }

  private news(o: MoneyToSend, payoutId: string, status: "paid" | "failed", note: string | null): void {
    this.waiting.push({
      eventId: `evt_p${++this.count}`,
      kind: "payout",
      accountId: o.accountId,
      payoutId,
      ourId: o.id,
      attempt: o.attempt,
      status,
      note,
    });
  }

  private twoWorkingDays() {
    let day = plainDate((this.clock?.now() ?? new Date(0)).toISOString().slice(0, 10));
    for (let left = 2; left > 0; ) {
      day = addDays(day, 1);
      if (weekday(day) !== 0 && weekday(day) !== 6) left -= 1;
    }
    return day;
  }

  private answer() {
    if (this.silent) throw new HelperSilent("Stripe");
  }
}
