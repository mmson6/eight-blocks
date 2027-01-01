import type { Movement } from "../books/movement";
import { HelperSilent } from "../ports/helper-silent";
import {
  type CardSeen,
  type DisputeProof,
  type DisputeState,
  NotSigned,
  type PaymentAbout,
  type PaymentGateway,
  type PaymentNews,
  type PaymentState,
  type PaymentTry,
} from "../ports/payment-gateway";
import type { Clock } from "../shared/clock";
import type { Cents } from "../shared/money";
import type { FakeCards } from "./fake-cards";

type State = PaymentState["status"];
interface Payment {
  readonly id: string;
  about: PaymentAbout;
  amount: Cents;
  state: State;
  because?: PaymentState["declinedBecause"];
  card: CardSeen;
  keptCard?: string;
  /** From a bank account: it takes some days. */
  isBank?: boolean;
  /** Given up. Nobody can pay it anymore. */
  isOver?: boolean;
  readonly customer?: string;
  readonly keepForLater?: boolean;
  readonly withBank?: boolean;
  refunded: number;
  readonly tries: PaymentTry[];
  /** What happened to it, for whoever looks for a mistake. */
  readonly story: string[];
}

const NO_CARD: CardSeen = { fingerprint: null, brand: "", last4: "" };

/** The test cards of Stripe, by their number. Every other number is a good card. */
const CARDS: Readonly<Record<string, { state: State; because?: PaymentState["declinedBecause"] }>> = {
  "4000000000000002": { state: "declined", because: "ask_the_bank" },
  "4000000000009995": { state: "declined", because: "not_enough" },
  "4000000000000069": { state: "declined", because: "ran_out" },
  "4000000000000127": { state: "declined", because: "wrong_numbers" },
  "4000002500003155": { state: "bank_asks" },
  "4000003800000446": { state: "bank_asks" },
  "4000000000000077": { state: "working" },
};
/** It works while its owner is here, and never when they are away. */
export const FAILS_LATER = "4000000000000341";
/** This card takes the payment, and no refund ever arrives on it. */
const CLOSED_CARD = "4000000000005126";

/**
 * A payment company in memory. The fake card fields (apps/e2e) turn a number into the token `card_4242…`.
 * News go to `onNews`, like the messages Stripe sends to our server.
 */
export class FakePayments implements PaymentGateway {
  readonly browserKey = "pk_test_fake";
  scriptUrl = "/test/stripe.js";
  /** It does not answer. */
  silent = false;
  /** A card is asked, and the line breaks before we hear what it said. Its news does not come either. */
  breaks = false;
  /** News that did not reach us. */
  lost = 0;
  /** So many milliseconds until it does what it was asked to. */
  takesMs = 0;
  onNews: (news: PaymentNews) => void | Promise<void> = () => {};
  readonly refunds: { id: string; key: string; paymentId: string; amount: Cents }[] = [];
  /** Whose time stands on a try. */
  clock: Clock | null = null;
  /** Where a card goes that somebody wants to keep: its token ends with `_keep`. */
  cards: FakeCards | null = null;
  /** Its list of everything that moved. The payouts of the shops stand in it, too (`FakePayouts`). */
  readonly moves: Movement[] = [];
  readonly proofs: { readonly disputeId: string; readonly proof: DisputeProof }[] = [];
  private readonly disputes = new Map<string, DisputeState>();
  private readonly payments = new Map<string, Payment>();
  private readonly answers = new Map<string, string>();
  /** What is paid, and its payment. */
  private readonly ones = new Map<string, string>();
  private count = 0;

  async look(cardToken: string): Promise<CardSeen> {
    this.answer();
    return cardOf(cardToken);
  }

  async begin(p: Parameters<PaymentGateway["begin"]>[0]): Promise<string> {
    await this.takeTime();
    // Like the real one: another payment takes the place of one that has ended, and it is the same one for every window.
    const before = p.again ? this.payments.get(p.again) : undefined;
    const one = before?.isOver ? `${p.one}:${before.id}` : p.one;
    const known = before && !before.isOver ? before : this.payments.get(this.ones.get(one) ?? "");
    if (known) {
      known.story.push(`begin again ${p.amount}, is ${known.state}`);
      if (!known.isOver && known.state !== "paid" && known.state !== "working") known.amount = p.amount;
      return known.id;
    }
    const id = `pi_${++this.count}`;
    const payment: Payment = {
      id,
      about: p.about,
      amount: p.amount,
      state: "declined",
      card: NO_CARD,
      refunded: 0,
      tries: [],
      story: [`begin ${p.amount}`],
      ...(p.customer ? { customer: p.customer } : {}),
      ...(p.keepForLater ? { keepForLater: true } : {}),
      ...(p.withBank ? { withBank: true } : {}),
    };
    this.payments.set(id, payment);
    this.ones.set(one, id);
    return id;
  }

  async charge(
    paymentId: string,
    { key, cardToken }: Parameters<PaymentGateway["charge"]>[1],
  ): Promise<PaymentState> {
    await this.takeTime();
    if (this.answers.has(key)) return this.state(paymentId);
    this.answers.set(key, paymentId);
    const payment = this.payments.get(paymentId);
    if (!payment) throw new Error(`No payment ${paymentId}`);
    payment.story.push(`charge ${cardToken}, is ${payment.state}${this.breaks ? ", breaks" : ""}`);
    if (payment.isOver || payment.state === "paid" || payment.state === "working")
      return this.state(paymentId);
    // Like the real one: a card that somebody keeps works only together with their number.
    if (cardToken.endsWith("_kept") && !this.cards?.has(payment.customer, `pm_${numberOf(cardToken)}`))
      throw new Error("Somebody keeps this card, and nobody said who pays");
    const isBank = cardToken.startsWith("bank_");
    if (isBank && !payment.withBank) throw new Error("Nobody can pay this from a bank account");
    const rule = isBank ? { state: "working" as const } : (CARDS[numberOf(cardToken)] ?? { state: "paid" });
    payment.card = cardOf(cardToken);
    payment.isBank = isBank;
    payment.state = rule.state;
    if ("because" in rule && rule.because) payment.because = rule.because;
    if (rule.state === "paid" || rule.state === "declined") this.tried(payment, rule.state === "paid");
    if (rule.state === "paid" && payment.customer && (payment.keepForLater || cardToken.endsWith("_keep"))) {
      this.cards?.keep(payment.customer, numberOf(cardToken));
      payment.keptCard = `pm_${numberOf(cardToken)}`;
    }
    if (this.breaks) throw new HelperSilent("Stripe");
    if (payment.state === "paid") this.tell({ kind: "payment", paymentId });
    return this.state(paymentId);
  }

  async setAside(p: Parameters<PaymentGateway["setAside"]>[0]): Promise<PaymentState | null> {
    this.answer();
    const before = this.answers.get(p.key);
    if (before) return this.state(before);
    if (this.cards && !this.cards.has(p.customer, p.card)) return null;
    const number = numberOf(p.card);
    const rule = CARDS[number];
    // A bank that wants to ask somebody who is not there says no.
    const no = number === FAILS_LATER || (rule !== undefined && rule.state !== "working");
    const payment: Payment = {
      id: `pi_${++this.count}`,
      about: p.about,
      amount: p.amount,
      state: no ? "declined" : "set_aside",
      ...(no ? { because: rule?.because ?? ("ask_the_bank" as const) } : {}),
      card: cardOf(p.card),
      keptCard: p.card,
      refunded: 0,
      tries: [],
      story: [`set aside ${p.amount}`],
    };
    if (no) this.tried(payment, false);
    this.payments.set(payment.id, payment);
    this.answers.set(p.key, payment.id);
    return this.state(payment.id);
  }

  async take(paymentId: string): Promise<PaymentState> {
    await this.takeTime();
    const p = this.payments.get(paymentId);
    p?.story.push(`take, is ${p.state}`);
    if (p?.state === "set_aside") {
      p.state = "paid";
      this.tried(p, true);
      this.tell({ kind: "payment", paymentId });
    }
    return this.state(paymentId);
  }
  /** What banks keep ready now. */
  get setAsideNow(): readonly { readonly id: string; readonly amount: Cents }[] {
    return [...this.payments.values()].filter((p) => p.state === "set_aside");
  }

  async undelivered(): Promise<number> {
    this.answer();
    return this.lost;
  }

  async state(paymentId: string): Promise<PaymentState> {
    this.answer();
    const p = this.payments.get(paymentId);
    if (!p) throw new Error(`No payment ${paymentId}`);
    return {
      paymentId: p.id,
      about: p.about,
      status: p.state,
      card: p.card,
      paidWith: p.isBank ? "bank" : "card",
      ...(p.keptCard ? { keptCard: p.keptCard } : {}),
      browserSecret: `${p.id}_secret`,
      ...(p.state === "declined" && p.because ? { declinedBecause: p.because } : {}),
    };
  }

  /** Every payment for one thing, and what happened to it. */
  storiesOf(about: string): readonly string[] {
    return [...this.payments.values()]
      .filter((p) => Object.values(p.about).includes(about))
      .map((p) => `${p.id}: ${p.story.join("; ")}`);
  }

  /** Their bank has asked something, or thinks. */
  waiting(): readonly string[] {
    return [...this.payments.values()]
      .filter((p) => !p.isOver && (p.state === "bank_asks" || p.state === "working"))
      .map((p) => p.id);
  }

  /** The customer answers the bank's question, or a slow payment gets through. */
  finish(paymentId: string, how: "paid" | "declined"): void {
    const p = this.payments.get(paymentId);
    if (!p) throw new Error(`No payment ${paymentId}`);
    p.story.push(`finish ${how}, is ${p.state}`);
    if (p.isOver) return;
    p.state = how;
    if (how === "declined") p.because = "ask_the_bank";
    // Whoever tries once more has a new token from the page. Ours is the same for the same card.
    for (const [key, id] of this.answers) if (id === paymentId) this.answers.delete(key);
    this.tried(p, how === "paid");
    this.tell({ kind: "payment", paymentId });
  }

  async tries(paymentId: string): Promise<readonly PaymentTry[]> {
    this.answer();
    return this.payments.get(paymentId)?.tries ?? [];
  }

  private tried(p: Payment, paid: boolean) {
    p.tries.push({ at: this.now(), amount: p.amount, paid });
    const fee = p.isBank ? Math.min(500, Math.round(p.amount * 0.008)) : Math.round(p.amount * 0.029) + 30;
    if (paid) this.move("payment", p.id, p.amount, fee);
  }

  private now = (): Date => this.clock?.now() ?? new Date(0);

  move(kind: Movement["kind"], ref: string | null, amount: number, fee = 0): void {
    this.moves.push({ id: `txn_${++this.count}`, at: this.now(), kind, ref, amount, fee });
  }

  async movements(from: Date, until: Date): Promise<readonly Movement[]> {
    this.answer();
    return this.moves.filter((m) => m.at >= from && m.at < until);
  }

  /** A customer goes to their bank. The money is gone at once, with a fee. */
  disputed(paymentId: string, o: { reason?: string; answerDays?: number } = {}): string {
    const p = this.payments.get(paymentId);
    if (!p) throw new Error(`No payment ${paymentId}`);
    const disputeId = `du_${++this.count}`;
    this.disputes.set(disputeId, {
      disputeId,
      paymentId,
      amount: p.amount,
      reason: o.reason ?? "product_not_received",
      respondBy: new Date(this.now().getTime() + (o.answerDays ?? 7) * 86_400_000),
      status: "open",
      moved: -p.amount - DISPUTE_FEE,
    });
    this.move("dispute", disputeId, -p.amount, DISPUTE_FEE);
    this.tell({ kind: "dispute", disputeId });
    return disputeId;
  }

  /** The bank has decided. */
  bankDecides(disputeId: string, status: "won" | "lost"): void {
    // The fee for the dispute stays with them. The one for our answer comes back when we win.
    const answered = this.proofs.some((p) => p.disputeId === disputeId);
    const back = status === "won" ? this.disputeOf(disputeId).amount + (answered ? DISPUTE_FEE : 0) : 0;
    this.changeDispute(disputeId, { status }, back);
  }

  private disputeOf(id: string): DisputeState {
    const d = this.disputes.get(id);
    if (!d) throw new Error(`No dispute ${id}`);
    return d;
  }

  private changeDispute(id: string, change: Partial<DisputeState>, moves: number): void {
    const d = this.disputeOf(id);
    this.disputes.set(id, { ...d, ...change, moved: d.moved + moves });
    if (moves !== 0) this.move("dispute", id, moves);
    this.tell({ kind: "dispute", disputeId: id });
  }

  async dispute(disputeId: string): Promise<DisputeState> {
    this.answer();
    return this.disputeOf(disputeId);
  }

  async answerDispute(disputeId: string, proof: DisputeProof): Promise<void> {
    this.answer();
    if (this.disputeOf(disputeId).status !== "open") return;
    this.proofs.push({ disputeId, proof });
    this.changeDispute(disputeId, { status: "sent" }, -DISPUTE_FEE);
  }

  async acceptDispute(disputeId: string): Promise<void> {
    this.answer();
    if (this.disputeOf(disputeId).status === "open") this.changeDispute(disputeId, { status: "lost" }, 0);
  }

  async giveUp(paymentId: string): Promise<"done" | "was_paid" | "working"> {
    this.answer();
    const p = this.payments.get(paymentId);
    p?.story.push(`give up, is ${p.state}`);
    if (p?.state === "paid") return "was_paid";
    if (p?.state === "working") return "working";
    if (p) {
      p.state = "declined";
      p.isOver = true;
    }
    return "done";
  }

  async refund(r: Parameters<PaymentGateway["refund"]>[0]) {
    this.answer();
    const before = this.refunds.find((x) => x.key === r.key);
    if (before) return { id: before.id, status: "sent" as const };
    const p = this.payments.get(r.paymentId);
    p?.story.push(`refund ${r.amount}, is ${p.state}`);
    if (p?.state !== "paid") throw new Error(`Payment ${r.paymentId} cannot be refunded`);
    if (p.refunded + r.amount > p.amount)
      throw new Error("Refund is greater than what is left of the payment");
    p.refunded += r.amount;
    const id = `re_${++this.count}`;
    this.refunds.push({ id, ...r });
    const arrives = p.card.last4 !== CLOSED_CARD.slice(-4);
    this.move("refund", r.key, -r.amount);
    if (!arrives) this.move("refund_came_back", r.key, r.amount);
    this.tell({ kind: "refund", refundId: id, ourId: r.key, status: arrives ? "arrived" : "failed" });
    return { id, status: "sent" as const };
  }

  async readNews(body: string, signature: string): Promise<PaymentNews> {
    if (signature !== "fake") throw new NotSigned("This did not come from the payment company");
    return JSON.parse(body) as PaymentNews;
  }

  /** What the payment company would send to our server. */
  tell(news: WithoutId<PaymentNews>): PaymentNews {
    const full = { eventId: `evt_${++this.count}`, ...news } as PaymentNews;
    void this.onNews(full);
    return full;
  }

  private answer() {
    if (this.silent) throw new HelperSilent("Stripe");
  }
  private async takeTime() {
    this.answer();
    if (this.takesMs > 0) await new Promise((done) => setTimeout(done, this.takesMs));
  }
}

/** For each dispute, and once more for our answer. The second one comes back when we win. */
const DISPUTE_FEE = 1500;

type WithoutId<T> = T extends unknown ? Omit<T, "eventId"> : never;

const numberOf = (token: string): string => token.replace(/\D/g, "");

function cardOf(token: string): CardSeen {
  const number = numberOf(token);
  return { fingerprint: `fp_${number}`, brand: "visa", last4: number.slice(-4).padStart(4, "0") };
}
