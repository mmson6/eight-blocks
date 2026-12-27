"use client";

import {
  type AnswerOf,
  ApiError,
  type getPayments,
  type Order,
  type ProblemKind,
  type ProblemPage,
  pathOf,
  reportProblem,
  sendPhoto,
} from "@eightblocks/contracts";
import {
  Button,
  ButtonLink,
  Check,
  Chips,
  Choices,
  type Fact,
  Facts,
  Field,
  Inline,
  Money,
  Muted,
  Note,
  P,
  Panel,
  Row,
  Stack,
  Stepper,
  Text,
  TextArea,
} from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { type ReactNode, useState } from "react";
import { askApi } from "../browser/api";
import { Photos, type SentPhoto } from "../browser/photos";
import { useCall, Wrong } from "../browser/use-call";
import { paths } from "../paths";
import { refundCameBack, toCard } from "./order-words";
import { nameOf, Top } from "./top";

type Item = Order["items"][number];
interface Wish {
  readonly kind: ProblemKind;
  readonly item?: string | null;
  readonly bags?: number;
  readonly wants?: "new_bag" | "refund" | null;
  readonly note?: string;
  readonly photos?: readonly SentPhoto[];
  readonly answers?: Record<string, string>;
  readonly phone?: string;
}

/** Sends a report and opens the page that comes next. */
export function useReport(o: Order) {
  const router = useRouter();
  const call = useCall();
  const send = (wish: Wish) =>
    call.run(
      async (key) => {
        const { reportId, next } = await askApi(
          reportProblem,
          {
            params: { number: o.number },
            body: {
              kind: wish.kind,
              item: wish.item ?? null,
              bags: wish.bags ?? 1,
              wants: wish.wants ?? null,
              note: wish.note?.trim() || null,
              photos: (wish.photos ?? []).map((p) => p.id),
              answers: wish.answers ?? {},
              phone: wish.phone ?? null,
            },
          },
          { key },
        );
        if (next === "choose") router.push(paths.order(o.number));
        else if (next === "asked_shop" && wish.kind === "not_found")
          router.push(paths.order(o.number, "talk"));
        else router.push(paths.order(o.number, `report/${reportId}`));
        router.refresh();
      },
      (error) => {
        if (error.code !== "too_late") return null;
        return error.details.why === "report_days"
          ? `It is more than ${w.count(Number(error.details.days), "day")} ago, so we cannot do it by itself. Write to us, and a person looks at it.`
          : "This does not fit the order any more. Open it again to see how it stands.";
      },
    );
  return { ...call, send };
}

const bagsOf = (n: number) => (n === 1 ? "a new bag" : `${w.numberWord(n)} new bags`);

function wantsOptions(o: Order, page: ProblemPage, bags: number) {
  const back = page.refunds[bags - 1] ?? page.refunds.at(-1) ?? 0;
  const { newBag } = page;
  return [
    ...(newBag
      ? [
          {
            value: "new_bag" as const,
            title: bags === 1 ? "Send it again" : `Send ${w.numberWord(bags)} again`,
            detail:
              o.get === "pickup"
                ? `Roasts ${w.day(newBag.roastOn, o.today)}, pick up from ${w.day(w.dayAt(newBag.pickupFrom, o.shop.timeZone), o.today)}`
                : `Roasts ${w.day(newBag.roastOn, o.today)}${newBag.arrives ? `, arrives ${w.days(newBag.arrives.from, newBag.arrives.until)}` : ""}`,
          },
        ]
      : []),
    ...(back > 0
      ? [
          {
            value: "refund" as const,
            title: `Refund ${w.usd(back)}`,
            detail: `${w.sentence(toCard(o.payment.card))}, 5 to 10 days`,
          },
        ]
      : []),
  ];
}

/** A person reads it first when it is over the limit of our rule. Said before "Send", not after. */
const PersonFirst = ({ page, order: o }: { readonly page: ProblemPage; readonly order: Order }) =>
  page.personAnswersBy ? (
    <Muted as="p">
      A person reads this one first and answers by{" "}
      {w.dayAndTime(page.personAnswersBy, o.shop.timeZone, o.today)}.
    </Muted>
  ) : null;

export interface BagKind {
  readonly kind: ProblemKind;
  readonly label: string;
  readonly page: ProblemPage;
}

/** Everything about the bag or the box: what, a photo, how many, and what would you like (Web 3.12). */
export function BagProblem({
  order: o,
  item,
  title,
  kinds,
  ask,
  photoHelp,
}: {
  readonly order: Order;
  readonly item: Item | null;
  readonly title: string;
  readonly kinds: readonly BagKind[];
  readonly ask: { readonly label: string; readonly help?: string };
  readonly photoHelp: string;
}) {
  const [at, setAt] = useState(0);
  const [note, setNote] = useState("");
  const [photos, setPhotos] = useState<readonly SentPhoto[]>([]);
  const [uploading, setUploading] = useState(false);
  const [bags, setBags] = useState(1);
  const { busy, wrong, send } = useReport(o);
  const chosen = kinds[at] ?? kinds[0];
  const [wants, setWants] = useState<"new_bag" | "refund">(chosen?.page.newBag ? "new_bag" : "refund");
  if (!chosen) return null;
  const { page, kind } = chosen;
  const options = wantsOptions(o, page, bags);
  const most = item?.quantity ?? 1;
  const needed = page.photo === "needed" && photos.length === 0;
  return (
    <Stack gap={24}>
      <Top small={nameOf(o)} title={title} />
      {kinds.length > 1 ? (
        <Chips
          label="What is it?"
          wrap
          options={kinds.map((k, i) => ({ value: String(i), label: k.label }))}
          chosen={[String(at)]}
          onPress={(v) => setAt(Number(v))}
        />
      ) : null}
      <TextArea
        label={ask.label}
        name="note"
        rows={3}
        value={note}
        maxLength={2000}
        {...(ask.help ? { help: ask.help } : {})}
        onChange={(e) => setNote(e.target.value)}
      />
      {page.photo === "no" ? null : (
        <Photos
          to={pathOf(sendPhoto, { params: { number: o.number } })}
          label={page.photo === "needed" ? "Add a photo" : "A photo helps"}
          help={photoHelp}
          photos={photos}
          onChange={setPhotos}
          onBusy={setUploading}
        />
      )}
      {most > 1 ? (
        <Row between gap={16}>
          <Stack>
            <Text strong size={15}>
              How many bags?
            </Text>
            <Muted size={14}>You bought {most}</Muted>
          </Stack>
          <Stepper label={item?.name ?? "bags"} value={bags} min={1} max={most} onChange={setBags} />
        </Row>
      ) : null}
      {options.length > 0 ? (
        <Choices
          name="wants"
          legend="What would you like?"
          value={options.some((x) => x.value === wants) ? wants : (options[0]?.value ?? null)}
          onChange={setWants}
          options={options}
        />
      ) : null}
      <Stack gap={12}>
        <PersonFirst page={page} order={o} />
        <Wrong>{wrong}</Wrong>
        <Button
          full
          busy={busy || uploading}
          disabled={needed}
          onClick={() =>
            send({
              kind,
              item: item?.id ?? null,
              bags,
              wants: options.some((x) => x.value === wants) ? wants : (options[0]?.value ?? null),
              note,
              photos,
            })
          }
        >
          Send
        </Button>
        {needed ? (
          <Muted as="p" size={14}>
            One photo is enough. With it we sort it out in the same minute.
          </Muted>
        ) : null}
      </Stack>
    </Stack>
  );
}

/** "It says delivered, but it is not here" (Web 3.23). */
export function NotHere({
  order: o,
  page,
  said,
}: {
  readonly order: Order;
  readonly page: ProblemPage;
  readonly said: string;
}) {
  const [looked, setLooked] = useState<readonly number[]>([]);
  const bags = o.items.reduce((n, i) => n + i.quantity, 0);
  const options = wantsOptions(o, page, 1).map((x) =>
    x.value === "new_bag" ? { ...x, title: `Send ${bagsOf(bags)}` } : x,
  );
  const [wants, setWants] = useState<"new_bag" | "refund">(page.newBag ? "new_bag" : "refund");
  const { busy, wrong, send } = useReport(o);
  const places = [
    "The side door or the mail room",
    "A neighbor or the front desk",
    "Someone at home took it in",
  ];
  return (
    <Stack gap={[24, 36]}>
      <Top small={nameOf(o)} title="Let us find it">
        {said}
      </Top>
      <fieldset className="plain-fieldset">
        <legend className="field__label">Look here first</legend>
        {places.map((p, i) => (
          <Check
            key={p}
            checked={looked.includes(i)}
            onChange={() => setLooked((all) => (all.includes(i) ? all.filter((x) => x !== i) : [...all, i]))}
          >
            {p}
          </Check>
        ))}
      </fieldset>
      <P>Boxes marked delivered often turn up the next day. If you would rather not wait, tell us now.</P>
      {options.length > 0 ? (
        <Choices
          name="wants"
          legend="What would you like?"
          value={wants}
          onChange={setWants}
          options={options}
        />
      ) : null}
      <Stack gap={12}>
        <PersonFirst page={page} order={o} />
        <Wrong>{wrong}</Wrong>
        <div>
          <Button
            full="phone"
            busy={busy}
            onClick={() =>
              send({ kind: "not_here", bags, wants, answers: { looked: "yes", places: looked.join(",") } })
            }
          >
            I looked. It is not here
          </Button>
        </div>
      </Stack>
    </Stack>
  );
}

const OFFS = ["too_sour", "too_bitter", "too_light", "too_dark", "tasted_old"] as const;
type Off = (typeof OFFS)[number];

/** "I do not like the taste" (Web 3.24). A tip comes first, and it never costs the refund. */
export function Taste({
  order: o,
  item,
  page,
  after,
}: {
  readonly order: Order;
  readonly item: Item;
  readonly page: ProblemPage;
  /** They tried the tip already. */
  readonly after?: Off | null;
}) {
  const [off, setOff] = useState<Off | null>(after ?? null);
  const { busy, wrong, send, setWrong } = useReport(o);
  const back = w.usd(page.refunds[0] ?? 0);
  const used = page.tasteRefundOn;
  return (
    <Stack gap={[24, 36]}>
      <Top small={`${item.name}, ${o.number}`} title="Not your taste?">
        {used
          ? `We pay a bag back for taste once for every customer, and we did that on ${w.day(used, o.today)}. Tell us anyway: it helps the next roast, and us to suggest better ones.`
          : "It happens. Once for every customer, we pay a bag back from our own money. The roaster is not charged, and you keep the coffee."}
      </Top>
      <Stack gap={8}>
        <Text strong size={15} as="p">
          What was off?
        </Text>
        <Chips
          label="What was off?"
          wrap
          options={OFFS.map((value) => ({ value, label: w.OFF_WORDS[value] }))}
          chosen={off ? [off] : []}
          onPress={(v) => {
            setOff(v);
            setWrong("");
          }}
        />
        <Muted as="p">
          We use it to suggest better ones. The roaster sees how many people said so, never who.
        </Muted>
      </Stack>
      {used ? null : (
        <Panel>
          <Money rows={[{ label: `One bag, back ${toCard(o.payment.card)}`, value: back, kind: "sum" }]} />
        </Panel>
      )}
      <Stack gap={12}>
        <Wrong>{wrong}</Wrong>
        <div>
          <Button
            full="phone"
            busy={busy}
            onClick={() => {
              if (!off) return setWrong("Please say what was off. One tap is enough.");
              void send({
                kind: "not_my_taste",
                item: item.id,
                wants: "refund",
                answers: { off, ...(after ? { tip: "tried" } : {}) },
              });
            }}
          >
            {used ? "Send" : after ? `Refund ${back}` : "Go on"}
          </Button>
        </div>
        {after || used ? null : (
          <Muted as="p">
            If a tip can save this bag, you see it first. It does not cost you your refund.
          </Muted>
        )}
      </Stack>
    </Stack>
  );
}

/** "Something is off with the beans" (Web 3.29). */
export function Beans({
  order: o,
  item,
  page,
}: {
  readonly order: Order;
  readonly item: Item;
  readonly page: ProblemPage;
}) {
  const router = useRouter();
  const [smell, setSmell] = useState<"burnt" | "flat" | "broken" | "strange">("burnt");
  const [photos, setPhotos] = useState<readonly SentPhoto[]>([]);
  const [uploading, setUploading] = useState(false);
  const options = wantsOptions(o, page, 1);
  const [wants, setWants] = useState<"new_bag" | "refund">(page.newBag ? "new_bag" : "refund");
  const { busy, wrong, send } = useReport(o);
  const fresh = page.best && page.best.from > o.today && item.roastedOn;
  const ago = item.roastedOn
    ? Math.round((Date.parse(o.today) - Date.parse(item.roastedOn)) / 86_400_000)
    : 0;
  const strange = smell === "strange";
  return (
    <Stack gap={[24, 36]}>
      <Top small={`${nameOf(o)}, ${item.name}`} title="What is off?" />
      <Choices
        name="smell"
        legend="What is off?"
        hideLegend
        value={smell}
        onChange={setSmell}
        options={[
          { value: "burnt", title: "Burnt or smoky" },
          { value: "flat", title: "Flat, stale, like paper" },
          { value: "broken", title: "Many broken or pale beans" },
          {
            value: "strange",
            title: "A strange smell, mold, or something in it",
            detail: "Then please stop drinking it",
          },
        ]}
      />
      {fresh && page.best && !strange ? (
        <Note
          title={`Your bag was roasted ${ago <= 0 ? "today" : ago === 1 ? "yesterday" : `${w.numberWord(ago)} days ago`}`}
          live={false}
        >
          Coffee this fresh often tastes sharp. It is at its best from {w.monthDay(page.best.from)}. If it is
          still off then, tell us.
          {page.until ? ` Your right to complain does not run out before ${w.monthDay(page.until)}.` : ""}
        </Note>
      ) : null}
      {strange ? null : (
        <>
          <Photos
            to={pathOf(sendPhoto, { params: { number: o.number } })}
            label="A photo helps"
            help="Beans on a white plate, near a window."
            photos={photos}
            onChange={setPhotos}
            onBusy={setUploading}
          />
          {options.length > 0 ? (
            <Choices
              name="wants"
              legend="What would you like?"
              value={wants}
              onChange={setWants}
              options={options}
            />
          ) : null}
        </>
      )}
      <Stack gap={12}>
        {strange ? null : <PersonFirst page={page} order={o} />}
        <Wrong>{wrong}</Wrong>
        <div className="row row--wrap" style={{ gap: 12 }}>
          <Button
            full="phone"
            busy={busy || uploading}
            onClick={() =>
              strange
                ? router.push(paths.order(o.number, "problem/safety", { item: item.id }))
                : send({ kind: "burnt_or_stale", item: item.id, wants, photos, answers: { smell } })
            }
          >
            {strange ? "Go on" : "Send"}
          </Button>
          {fresh && page.best && !strange ? (
            <ButtonLink to={paths.order(o.number)} look="second" full="phone">
              I wait until {w.monthDay(page.best.from)}
            </ButtonLink>
          ) : null}
        </div>
      </Stack>
    </Stack>
  );
}

/** "It could make someone ill" (Web 3.31). Nothing about it waits. */
export function Safety({ order: o, item }: { readonly order: Order; readonly item: Item }) {
  const [ill, setIll] = useState<"yes" | "no" | null>(null);
  const [what, setWhat] = useState<"mold" | "thing" | null>(null);
  const [note, setNote] = useState("");
  const [phone, setPhone] = useState("");
  const [photos, setPhotos] = useState<readonly SentPhoto[]>([]);
  const [uploading, setUploading] = useState(false);
  const [missing, setMissing] = useState<Readonly<Record<string, string>>>({});
  const { busy, wrong, send } = useReport(o);
  const go = () => {
    const gaps: Record<string, string> = {};
    if (!ill) gaps.ill = "Please tell us whether somebody felt ill.";
    else if (ill === "no" && !what) gaps.what = "Please tap one of the two.";
    if (phone.replace(/\D/g, "").length < 10)
      gaps.phone = "Type a number with its area code, so we can call.";
    setMissing(gaps);
    if (Object.keys(gaps).length > 0) return;
    void send({
      kind: ill === "yes" ? "felt_ill" : what === "mold" ? "bad_smell_or_mold" : "foreign_object",
      item: item.id,
      wants: "refund",
      note,
      photos,
      phone,
      answers: { ill: ill ?? "no", ...(what ? { what } : {}) },
    });
  };
  return (
    <Stack gap={[24, 36]}>
      <Top
        small={`${item.name}${item.roastedOn ? `, roasted ${w.day(item.roastedOn, o.today)}` : ""}`}
        title="Please stop drinking it"
      >
        Put the bag away, closed, and do not throw it out. A person calls you today.
      </Top>
      <Stack gap={8}>
        <Text strong size={15} as="p">
          Did anybody feel ill?
        </Text>
        <Chips
          label="Did anybody feel ill?"
          options={[
            { value: "yes", label: "Yes" },
            { value: "no", label: "No" },
          ]}
          chosen={ill ? [ill] : []}
          onPress={setIll}
        />
        <Wrong>{missing.ill}</Wrong>
      </Stack>
      {ill === "no" ? (
        <Stack gap={8}>
          <Text strong size={15} as="p">
            What is it?
          </Text>
          <Chips
            label="What is it?"
            wrap
            options={[
              { value: "mold", label: "It smells of mold" },
              { value: "thing", label: "Something is in it" },
            ]}
            chosen={what ? [what] : []}
            onPress={setWhat}
          />
          <Wrong>{missing.what}</Wrong>
        </Stack>
      ) : null}
      <TextArea
        label={ill === "yes" ? "What happened?" : "What did you find?"}
        name="note"
        rows={3}
        value={note}
        maxLength={2000}
        onChange={(e) => setNote(e.target.value)}
      />
      <Photos
        to={pathOf(sendPhoto, { params: { number: o.number } })}
        label="A photo helps"
        help="Of the bag, its label, and what you found. Send it later if you have none now."
        photos={photos}
        onChange={setPhotos}
        onBusy={setUploading}
      />
      <Field
        label="Your phone number"
        name="phone"
        type="tel"
        autoComplete="tel"
        value={phone}
        wrong={missing.phone}
        help="Only for this call."
        onChange={(e) => setPhone(e.target.value)}
      />
      <Stack gap={12}>
        <Wrong>{wrong}</Wrong>
        <div>
          <Button full="phone" busy={busy || uploading} onClick={go}>
            Send now
          </Button>
        </div>
      </Stack>
      <Note kind="bad" title="If someone is not well" live={false}>
        <span>
          Call a doctor or Poison Control, <Inline to="tel:+18002221222">1-800-222-1222</Inline>, day and
          night. In an emergency call <Inline to="tel:911">911</Inline>.
        </span>
      </Note>
      <Muted as="p">
        We stop this batch at once and tell the roastery. You get your money back, whatever we find.
      </Muted>
    </Stack>
  );
}

type AtCounter = "shop_closed" | "not_ready" | "not_found" | "wrong" | "given_to_someone_else";

/** "Something went wrong at the counter" (Web 3.32). */
export function Counter({ order: o, first }: { readonly order: Order; readonly first?: string | undefined }) {
  const router = useRouter();
  const { busy, wrong, send } = useReport(o);
  const shop = w.shortShop(o.shop.name);
  const waits = o.status === "ready";
  const over = o.status === "fulfilled";
  const options: { value: AtCounter; title: string; detail?: ReactNode }[] = [
    ...(waits
      ? [
          {
            value: "shop_closed" as const,
            title: "The door was closed",
            detail: "During the hours on their page",
          },
          { value: "not_ready" as const, title: "It was not ready", detail: "We had told you it was" },
          {
            value: "not_found" as const,
            title: "They could not find my bag",
            detail: `We ask ${shop} right now, while you are there`,
          },
        ]
      : []),
    { value: "wrong", title: "It was the wrong bag" },
    ...(over
      ? [
          {
            value: "given_to_someone_else" as const,
            title: "It says “picked up”, but that was not me",
            detail: `${shop} has ${w.count(o.promises.shopHours, "hour")} to answer. If they do not, you get a new bag`,
          },
        ]
      : []),
  ];
  const [picked, setPicked] = useState<AtCounter>(
    options.find((x) => x.value === first)?.value ?? options[0]?.value ?? "wrong",
  );
  const bags = o.items.reduce((n, i) => n + i.quantity, 0);
  return (
    <Stack gap={[24, 36]}>
      <Top small={nameOf(o)} title="What happened?" />
      <Choices
        name="what"
        legend="What happened?"
        hideLegend
        value={picked}
        onChange={setPicked}
        options={options}
      />
      <Stack gap={12}>
        <Wrong>{wrong}</Wrong>
        <div className="row row--wrap" style={{ gap: 12 }}>
          <Button
            full="phone"
            busy={busy}
            onClick={() =>
              picked === "wrong"
                ? router.push(paths.order(o.number, "problem/wrong"))
                : send({ kind: picked, bags })
            }
          >
            Send
          </Button>
          {o.shop.phone ? (
            <ButtonLink to={`tel:${o.shop.phone.replace(/[^\d+]/g, "")}`} look="second" full="phone">
              Call the shop
            </ButtonLink>
          ) : null}
        </div>
      </Stack>
      <Muted as="p">You never have to argue at the counter. We sort it out with the roaster.</Muted>
    </Stack>
  );
}

type Payments = AnswerOf<typeof getPayments>;

/** "Something about the payment" (Web 3.33). Looked up while they wait. */
export function PaymentProblem({ order: o, looked }: { readonly order: Order; readonly looked: Payments }) {
  const { busy, wrong, send } = useReport(o);
  const { timeZone: zone, today } = looked;
  const paid = looked.tries.filter((t) => t.paid);
  const held = looked.tries.filter((t) => !t.paid);
  const missing = looked.discounts.find((d) => d.state === "missing");
  const back = looked.refunds.at(-1);
  // The bank has a refund at once and shows it days later.
  const openRefund = back && back.status !== "failed" && back.statementBy >= today ? back : null;
  const at = (m: string) => w.dayAndTime(m, zone, today);
  const rows: Fact[] = [
    ...looked.tries.map(
      (t): Fact => [
        at(t.at),
        t.paid
          ? `${w.usd(t.amountCents)}, paid`
          : `${w.usd(t.amountCents)}, not completed. Your bank shows it for up to 3 days, then it disappears`,
      ],
    ),
    ...(looked.refunds.length === 0
      ? [["Refunds", "None"] as Fact]
      : looked.refunds.map(
          (r): Fact => [
            `Refund of ${w.day(w.dayAt(r.at, zone), today)}`,
            r.status === "failed"
              ? refundCameBack(r, zone)
              : r.status === "waiting"
                ? `${w.usd(r.amountCents)}, we are sending it`
                : `${w.usd(r.amountCents)}, your bank has it. On your statement by ${w.day(r.statementBy, today)}`,
          ],
        )),
    ...looked.discounts
      .filter((d) => d.cents > 0 || d.state !== "not_first")
      .map(
        (d): Fact => [
          `${w.usd(d.cents)} off, first order at ${w.shortShop(d.shop)}`,
          d.state === "taken_off"
            ? "Taken off"
            : d.state === "missing"
              ? "Missing. Sorry!"
              : "Not your first order there",
        ],
      ),
  ];
  const title =
    paid.length > 1
      ? "Your card was charged twice"
      : openRefund && held.length === 0 && !missing
        ? `${w.usd(openRefund.amountCents)} is on its way back`
        : missing
          ? `${w.usd(missing.cents)} are missing`
          : "You were charged once";
  return (
    <Stack gap={[24, 36]}>
      <Top
        small={`One payment of ${w.usd(looked.totalCents)}${looked.card ? ` on ${looked.card}` : ""}`}
        title={title}
      >
        We looked it up just now.
      </Top>
      <Facts rows={rows} sentences />
      {held.length > 0 ? (
        <P>
          The {held.length === 1 ? "line" : "lines"} “not completed”{" "}
          {held.length === 1 ? "is a hold" : "are holds"}. Your bank kept the money ready while{" "}
          {held.length === 1 ? "a try" : "the first tries"} failed. Nobody took it.
        </P>
      ) : null}
      {back && back.status !== "failed" ? (
        <P>Is the card closed? The money still goes to that bank, and they pass it on to you.</P>
      ) : null}
      <Stack gap={12}>
        <Wrong>{wrong}</Wrong>
        <div className="row row--wrap" style={{ gap: 12 }}>
          {missing ? (
            <Button full="phone" busy={busy} onClick={() => send({ kind: "discount_missing" })}>
              Give me the {w.usd(missing.cents)}
            </Button>
          ) : (
            <ButtonLink to={paths.order(o.number)} full="phone">
              That explains it
            </ButtonLink>
          )}
          <Button
            full="phone"
            look="second"
            busy={busy}
            onClick={() => send({ kind: back ? "refund_missing" : "charged_twice" })}
          >
            {back
              ? openRefund
                ? "I do not see it"
                : "It is still not there"
              : held.length > 0
                ? "It is still there after 3 days"
                : "Something is still wrong"}
          </Button>
        </div>
      </Stack>
    </Stack>
  );
}
export { ApiError };
