import type { ShopifyProduct } from "../catalog/import";
import type { Alarm, AlarmCall } from "../ports/alarm";
import type { Email, EmailSender } from "../ports/email-sender";
import { type FileStore, PRIVATE } from "../ports/files";
import type { Geocoder } from "../ports/geocoder";
import { HelperSilent } from "../ports/helper-silent";
import type { LabelReader, LabelWords } from "../ports/label-reader";
import type { Letter, LetterBox, MailNews } from "../ports/letter-box";
import type { AppName, LiveMessage, NoticeSender, OnePhoneToTell, PhoneNotice } from "../ports/notice-sender";
import { NotSigned } from "../ports/payment-gateway";
import type { PhoneCaller } from "../ports/phone-caller";
import type { ReceiptReader } from "../ports/receipt-reader";
import type {
  Address,
  AddressAnswer,
  BoxMeasured,
  BoxNews,
  BoxToSend,
  LabelBought,
  ShippingLabels,
  SignedNews,
} from "../ports/shipping-labels";
import type { TheirStore } from "../ports/their-store";
import type { WebPages } from "../ports/web-pages";
import { cents } from "../shared/money";
import { type PlainDate, plainDate } from "../shared/plain-date";
import type { Platform } from "../use-cases/account/phones";
import type { ReceiptWords } from "../use-cases/numbers/desk";

export interface SentEmail extends Email {
  readonly id: string;
  readonly key: string;
}

/** Every email that went out, in order. */
export class FakeMailbox implements EmailSender {
  silent = false;
  /** The next one goes out, and the answer is lost on its way to us. */
  loseNextAnswer = false;
  /** What our plan allows is used up until then. */
  usedUpUntil: Date | null = null;
  readonly sent: SentEmail[] = [];

  async send(email: Email, key: string) {
    if (this.silent) throw new HelperSilent("Resend");
    if (this.usedUpUntil) throw new HelperSilent("Resend", { until: this.usedUpUntil });
    const before = this.sent.find((e) => e.key === key);
    if (before) return { id: before.html === email.html ? before.id : null };
    const id = `mail_${this.sent.length + 1}`;
    this.sent.push({ ...email, id, key });
    if (this.loseNextAnswer) {
      this.loseNextAnswer = false;
      throw new HelperSilent("Resend");
    }
    return { id };
  }

  to(address: string): SentEmail[] {
    return this.sent.filter((e) => e.to === address);
  }
}

/** A box as the label service knows it, bought or not. */
type KnownBox = BoxToSend & { readonly ref: string; readonly reference: string };

/**
 * The mail in memory. Some addresses answer like the real service does:
 * number 2718 without an apartment, number 2817, ZIP 60600, and any "Nowhere St".
 */
export class FakeLabels implements ShippingLabels {
  silent = false;
  /** The next label is bought, and the answer is lost on its way to us. */
  loseNextAnswer = false;
  /** What a box costs today, up to two pounds and above. */
  prices = { light: 550, heavy: 890 };
  readonly known: KnownBox[] = [];
  readonly bought: (LabelBought & KnownBox & { cancelled: boolean })[] = [];
  /** Labels that somebody has used. The mail gives nothing back for them. */
  readonly used = new Set<string>();
  /** What they would say about a label, if somebody asks. */
  readonly state = new Map<string, BoxNews>();
  readonly collections: { key: string; on: PlainDate; refs: readonly string[]; confirmation: string }[] = [];
  private count = 0;

  async checkAddress(address: Address): Promise<AddressAnswer> {
    this.answer();
    const street = address.street.toLowerCase();
    if (/nowhere/.test(street)) return { says: "unknown" };
    if (/^2817\b/.test(street)) return { says: "number_unknown" };
    if (address.postalCode.startsWith("60600")) {
      return { says: "did_you_mean", spelled: { ...address, postalCode: "60647" } };
    }
    if (/^2718\b/.test(street) && !address.unit && !/\b(apt|unit|#)/.test(street))
      return { says: "unit_missing" };
    return { says: "fine", spelled: address };
  }

  async price({ parcel: { grams, size } }: BoxToSend) {
    this.answer();
    // The mail measures, too: without a size, or with one that cannot be, there is no price.
    const { length, width, height } = size;
    if (!(length >= width && width >= height && height > 0)) throw new Error("A box has three sides");
    const { light, heavy } = this.prices;
    return {
      price: cents(grams <= 907 ? light : grams <= 2268 ? heavy : heavy + 350),
      daysMin: 2,
      daysMax: 3,
    };
  }

  async prepare(box: BoxToSend & { readonly reference: string }): Promise<string> {
    this.answer();
    const ref = `shp_${this.known.length + 1}`;
    this.known.push({ ...box, ref });
    return ref;
  }

  async buy(ref: string): Promise<LabelBought> {
    this.answer();
    const box = this.known.find((k) => k.ref === ref);
    if (!box) throw new Error(`Nobody knows ${ref}`);
    let label = this.bought.find((b) => b.ref === ref);
    if (!label) {
      label = {
        ...box,
        cancelled: false,
        trackingNumber: `94001000000000000${String(++this.count).padStart(5, "0")}`,
        price: (await this.price(box)).price,
        expectedOn: null,
        // Like the real one, it shows whose box it is. So a test finds out who still knows it.
        url: `/test/labels/${ref}#${box.to.recipient}, ${box.to.street}`,
      };
      this.bought.push(label);
    }
    if (this.loseNextAnswer) {
      this.loseNextAnswer = false;
      throw new HelperSilent("EasyPost");
    }
    return label;
  }

  async cancel(ref: string) {
    this.answer();
    const label = this.bought.find((b) => b.ref === ref);
    if (!label || label.cancelled) return;
    if (this.used.has(ref)) throw new Error(`Nothing comes back for ${ref}`);
    label.cancelled = true;
  }

  /** The mail has seen it. Whoever has asked for the money back does not get it after all. */
  scan(news: BoxNews) {
    const label = this.bought.find((b) => b.trackingNumber === news.trackingNumber);
    if (!label) return;
    this.state.set(label.ref, news);
    if (news.kind === "other") return;
    this.used.add(label.ref);
    label.cancelled = false;
  }

  async look(ref: string) {
    this.answer();
    return this.state.get(ref) ?? null;
  }

  async askToCollect(ask: Parameters<ShippingLabels["askToCollect"]>[0]) {
    this.answer();
    const before = this.collections.find((c) => c.key === ask.key);
    if (before) return { confirmation: before.confirmation };
    const confirmation = `WTC${String(++this.count).padStart(8, "0")}`;
    this.collections.push({ key: ask.key, on: ask.on, refs: ask.refs, confirmation });
    return { confirmation };
  }

  async readNews(body: string, { signature }: SignedNews): Promise<BoxNews | BoxMeasured> {
    if (signature !== "fake") throw new NotSigned("This did not come from the label service");
    const news = JSON.parse(body) as BoxMeasured | (BoxNews & { at: string; expectedOn: string | null });
    if (news.kind === "measured") return news;
    return {
      ...news,
      at: new Date(news.at),
      expectedOn: news.expectedOn ? plainDate(news.expectedOn) : null,
    };
  }

  private answer() {
    if (this.silent) throw new HelperSilent("EasyPost");
  }
}

/** Files in memory. A private one opens at an address that says so, and never at the public one. */
export class FakeFiles implements FileStore {
  silent = false;
  readonly all = new Map<string, { readonly bytes: Uint8Array; readonly type: string }>();
  constructor(private readonly baseUrl = "/files") {}

  async put({ key, bytes, type }: { key: string; bytes: Uint8Array; type: string }) {
    if (this.silent) throw new HelperSilent("R2");
    this.all.set(key, { bytes, type });
  }

  async link(key: string) {
    return key.startsWith(PRIVATE) ? `${this.baseUrl}/${key}?signed=yes` : `${this.baseUrl}/${key}`;
  }

  async get(key: string) {
    if (this.silent) throw new HelperSilent("R2");
    return this.all.get(key)?.bytes ?? null;
  }

  async remove(keys: readonly string[]) {
    for (const key of keys) this.all.delete(key);
  }
}

/** Stores of shops, by their address. A test puts products in and changes them the next night. */
export class FakeTheirStore implements TheirStore {
  silent = false;
  readonly stores = new Map<string, readonly ShopifyProduct[] | "closed">();
  readonly pictures = new Map<string, Uint8Array>();

  async products(host: string) {
    if (this.silent) throw new HelperSilent(host);
    return this.stores.get(host) ?? "no_store";
  }
  async picture(url: string) {
    return this.pictures.get(url) ?? null;
  }
}

/** Reads what a test wrote on the label. */
export class FakeLabelReader implements LabelReader {
  works = true;
  label: LabelWords | null = null;
  async read() {
    return this.label;
  }
}

/** Reads what a test wrote on the receipt. */
export class FakeReceiptReader implements ReceiptReader {
  works = true;
  silent = false;
  words: ReceiptWords | null = null;
  async read() {
    if (this.silent) throw new HelperSilent("Reader");
    return this.words;
  }
}

/** Letters that a test puts in. Its message is signed with the word "fake". */
export class FakeLetterBox implements LetterBox {
  silent = false;
  readonly letters = new Map<
    string,
    Omit<Letter, "papers"> & {
      readonly papers: readonly (Letter["papers"][number] & { bytes: Uint8Array })[];
    }
  >();
  async readNews(body: string, signed: { readonly signature: string }) {
    if (signed.signature !== "fake") throw new NotSigned("This did not come from the mail company");
    return JSON.parse(body) as MailNews | null;
  }
  async open(id: string) {
    if (this.silent) throw new HelperSilent("Resend");
    return this.letters.get(id) ?? null;
  }
  async paper(id: string, paperId: string, most: number) {
    if (this.silent) throw new HelperSilent("Resend");
    const bytes = this.letters.get(id)?.papers.find((p) => p.id === paperId)?.bytes;
    return bytes && bytes.length <= most ? bytes : null;
  }
}

/** Knows the addresses that a test tells it. */
export class FakeGeocoder implements Geocoder {
  readonly known = new Map<string, { readonly lat: number; readonly lng: number }>();
  async find(address: string) {
    return this.known.get(address) ?? null;
  }
}

/** Rings nobody, and keeps what the voice would have said. */
export class FakePhone implements PhoneCaller {
  ready = true;
  silent = false;
  /** The next one rings, and nobody tells us that it did. */
  loseNextAnswer = false;
  readonly calls: Parameters<PhoneCaller["call"]>[0][] = [];
  async call(o: Parameters<PhoneCaller["call"]>[0]) {
    if (this.silent) throw new HelperSilent("Phone");
    this.calls.push(o);
    if (!this.loseNextAnswer) return;
    this.loseNextAnswer = false;
    throw new HelperSilent("Phone");
  }
}

export interface ShownNotice extends PhoneNotice {
  readonly platform: Platform;
  readonly token: string;
  readonly app: AppName;
  readonly key: string;
}
/** What the phones of all people show, in order. */
export class FakeNotices implements NoticeSender {
  ready = { ios: true, android: true };
  silent = false;
  /** Phones without our app. */
  readonly gone = new Set<string>();
  readonly shown: ShownNotice[] = [];
  /** What stands in the place of one that somebody has answered on another phone. */
  readonly takenBack: { readonly token: string; readonly key: string; readonly title: string }[] = [];
  /** How often each phone made a sound. */
  readonly sounds: string[] = [];
  async send({ app = "customer", ...phone }: OnePhoneToTell, notice: PhoneNotice, key: string) {
    if (this.silent) throw new HelperSilent("Push");
    if (this.gone.has(phone.token)) return "gone" as const;
    // The same key takes the place of the first one.
    const before = this.shown.findIndex((n) => n.token === phone.token && n.key === key);
    if (before >= 0) this.shown.splice(before, 1);
    this.shown.push({ ...notice, ...phone, app, key });
    if (notice.sound !== "none") this.sounds.push(phone.token);
    return { id: `notice_${this.shown.length}` };
  }
  async takeBack({ token }: OnePhoneToTell, instead: { title: string }, key: string) {
    if (this.silent) throw new HelperSilent("Push");
    if (this.gone.has(token)) return "gone" as const;
    const before = this.shown.findIndex((n) => n.token === token && n.key === key);
    if (before >= 0) this.shown.splice(before, 1);
    this.takenBack.push({ token, key, title: instead.title });
    return { id: null };
  }
  /** What stands on lock screens: by the address of the card on an iPhone, and by that of the phone on Android. */
  readonly cards = new Map<string, LiveMessage>();
  /** Everything that was sent about them, in order. */
  readonly liveSent: { readonly token: string; readonly event: "begin" | "change" | "end" }[] = [];
  /** And what it said. */
  readonly liveSaid: LiveMessage[] = [];
  /** Phones that looked for what is new. */
  readonly woken: string[] = [];
  async live({ token, platform }: OnePhoneToTell, message: LiveMessage, event: "begin" | "change" | "end") {
    if (this.silent) throw new HelperSilent("Push");
    if (this.gone.has(token)) return "gone" as const;
    this.liveSent.push({ token, event });
    this.liveSaid.push(message);
    const at = platform === "android" ? `${token} ${message.place}` : token;
    if (event === "end") this.cards.delete(at);
    else this.cards.set(at, message);
    return { id: `live_${this.liveSent.length}` };
  }
  /** What a card says, on the phone or at the address of the card. */
  card<T = Record<string, unknown>>(token: string): T | null {
    const found = [...this.cards].find(([at]) => at === token || at.startsWith(`${token} `));
    return found?.[1].card ? (JSON.parse(found[1].card) as T) : null;
  }
  async wake({ token }: OnePhoneToTell) {
    if (this.silent) throw new HelperSilent("Push");
    if (this.gone.has(token)) return "gone" as const;
    this.woken.push(token);
    return { id: null };
  }
  on(token: string): ShownNotice[] {
    return this.shown.filter((n) => n.token === token);
  }
}

/** Websites by their address. What is not in here does not answer. */
export class FakeWebPages implements WebPages {
  readonly pages = new Map<string, string>();
  async words(url: string) {
    return this.pages.get(url.replace(/^https?:\/\//, "").replace(/\/$/, "")) ?? null;
  }
}

export class FakeAlarm implements Alarm {
  readonly rang: AlarmCall[] = [];
  async ring(call: AlarmCall) {
    if (!this.rang.some((c) => c.key === call.key)) this.rang.push(call);
  }
}
