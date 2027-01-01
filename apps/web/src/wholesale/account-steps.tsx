"use client";

import {
  answerBusinessAccount,
  type BusinessAccountPage,
  type CertificateNow,
  changeBusinessAccount,
  closeBusinessAccount,
  typeWholesaleOrder,
} from "@eightblocks/contracts";
import { CERTIFICATE_YEARS, STOP_LATE_DAYS } from "@eightblocks/core/live";
import {
  Button,
  Field,
  Inline,
  Line,
  Lines,
  Muted,
  Note,
  Row,
  Sheet,
  SmallTitle,
  Stack,
  State,
  Stepper,
  Text,
  TextArea,
} from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";
import { paths } from "../paths";
import { DAYS_WRONG, PayTerms, type TermsTyped, termsOf } from "./pay-terms";

/** "Approve", or no with a reason (Web 13.4). */
export function AnswerAccount({
  shop,
  id,
  name,
  isTheirs,
  hasOrder,
}: {
  readonly shop: string;
  readonly id: string;
  readonly name: string;
  /** They came through the shop's own link, so the shop may choose how they pay. */
  readonly isTheirs: boolean;
  readonly hasOrder: boolean;
}) {
  const router = useRouter();
  const { busy, wrong, setWrong, run } = useCall();
  const [says, setSays] = useState<"no" | null>(null);
  const [words, setWords] = useState("");
  const [terms, setTerms] = useState<TermsTyped>({ pays: isTheirs ? "delivery" : "here", days: "30" });
  const late = (error: { readonly code: string }) => {
    if (error.code !== "too_late") return null;
    router.refresh();
    return "Somebody has answered it already.";
  };
  const yes = () => {
    const pay = termsOf(terms);
    if (!pay) return setWrong(DAYS_WRONG);
    void run(async () => {
      await askApi(answerBusinessAccount, { params: { shop, id }, body: { say: "yes", ...pay } });
      router.refresh();
    }, late);
  };
  const no = () =>
    void run(async () => {
      await askApi(answerBusinessAccount, {
        params: { shop, id },
        body: { say: "no", words: words.trim() || null },
      });
      router.refresh();
    }, late);
  return (
    <Stack gap={14} style={{ paddingTop: 8 }}>
      {says === "no" ? (
        <TextArea
          label="Why not?"
          optional
          rows={2}
          maxLength={500}
          value={words}
          onChange={(e) => setWords(e.target.value)}
          help={`${name} reads it in our email.`}
        />
      ) : isTheirs ? (
        <PayTerms value={terms} onChange={setTerms} />
      ) : (
        <Muted size={15}>We collect the money once a month, and your part comes with your payout.</Muted>
      )}
      <Wrong>{wrong}</Wrong>
      <Row gap={10} wrap>
        {says === "no" ? (
          <>
            <Button small busy={busy} onClick={no}>
              Say no
            </Button>
            <Button look="second" small onClick={() => setSays(null)}>
              Back
            </Button>
          </>
        ) : (
          <>
            <Button small busy={busy} onClick={yes}>
              {hasOrder ? "Approve, and roast it" : "Approve"}
            </Button>
            <Button look="second" small onClick={() => setSays("no")}>
              No
            </Button>
          </>
        )}
      </Row>
    </Stack>
  );
}

const holds = (now: { readonly until: string }): string =>
  `They sell it on, and you hold their certificate. It counts until ${w.monthDayYear(now.until)}.`;
const CERTIFICATE: w.Says<CertificateNow, [], string> = {
  waits: () => "They sell it on. Until you hold their resale certificate, sales tax is added.",
  counts: holds,
  ends_soon: (now) => `${holds(now)} We have asked them for a new one.`,
  ran_out: () =>
    `Their certificate is older than ${w.numberWord(CERTIFICATE_YEARS)} years. Until you have a new one, sales tax is added.`,
};

/** How they pay, the certificate that the shop holds, and a note only for the shop. */
export function ChangeAccount({
  shop,
  account: a,
  terms: now,
  rate,
}: {
  readonly shop: string;
  readonly account: BusinessAccountPage;
  /** How they pay until now. */
  readonly terms: Extract<BusinessAccountPage["state"], { is: "open" }>;
  /** What we take of them, in words. */
  readonly rate: string;
}) {
  const router = useRouter();
  const { busy, wrong, setWrong, run } = useCall();
  const [terms, setTerms] = useState<TermsTyped>({ pays: now.pays, days: String(now.payDays ?? 30) });
  const [from, setFrom] = useState(a.certificate.from ?? "");
  const [note, setNote] = useState(a.note ?? "");
  const [isSaved, setSaved] = useState(false);
  const mayChoose = a.broughtBy === "roastery";
  const changed = () => {
    setSaved(false);
    setWrong("");
  };
  const save = (event: FormEvent) => {
    event.preventDefault();
    const pay = termsOf(terms);
    if (!pay) return setWrong(DAYS_WRONG);
    if (from > a.today) return setWrong("The day on the certificate cannot be after today.");
    void run(async () => {
      await askApi(changeBusinessAccount, {
        params: { shop, id: a.id },
        body: { ...pay, certificateFrom: from || null, note: note.trim() || null },
      });
      setSaved(true);
      router.refresh();
    });
  };
  const { certificate: c } = a;
  return (
    <form noValidate onSubmit={save}>
      <Stack gap={[24, 30]}>
        <Stack gap={12} as="section">
          <SmallTitle as="h2">Paying</SmallTitle>
          <Muted as="p">{rate}</Muted>
          {mayChoose ? (
            <PayTerms
              value={terms}
              onChange={(t) => {
                setTerms(t);
                changed();
              }}
            />
          ) : (
            <Text as="p">{w.PAYS_SAYS.here}. Your part comes with your payout.</Text>
          )}
        </Stack>
        <Stack gap={12} as="section">
          <SmallTitle as="h2">Sales tax</SmallTitle>
          {!a.company.sellsItOn ? (
            <Muted as="p">They drink the coffee, so sales tax stands on their invoices.</Muted>
          ) : (
            <>
              {c.isNew && c.url ? (
                <Note kind="look" title="They sent a resale certificate" live={false}>
                  <span>
                    <Inline to={c.url}>Open it</Inline>, and type the day on it below. From then on no sales
                    tax is added.
                  </span>
                </Note>
              ) : (
                <Muted as="p">
                  {w.say(CERTIFICATE, c.state)} {c.url ? <Inline to={c.url}>Open it</Inline> : null}
                </Muted>
              )}
              <Field
                label="Day on their certificate"
                type="date"
                optional
                max={a.today}
                value={from}
                onChange={(e) => {
                  setFrom(e.target.value);
                  changed();
                }}
                help={`It counts for ${w.numberWord(CERTIFICATE_YEARS)} years. Paper in your folder is as good as a file.`}
              />
            </>
          )}
        </Stack>
        <TextArea
          label="A note for yourselves"
          optional
          rows={2}
          maxLength={1000}
          value={note}
          onChange={(e) => {
            setNote(e.target.value);
            changed();
          }}
          help="They never see it."
        />
        <Wrong>{wrong}</Wrong>
        <Row gap={14} wrap>
          <Button type="submit" look="second" busy={busy}>
            Save
          </Button>
          {isSaved ? (
            <span role="status">
              <State tone="good">Saved</State>
            </span>
          ) : null}
        </Row>
      </Stack>
    </form>
  );
}

/** An order that came by phone or as a text. */
export function TypeOrder({
  shop,
  id,
  name,
  list,
  today,
}: {
  readonly shop: string;
  readonly id: string;
  readonly name: string;
  readonly list: BusinessAccountPage["list"];
  readonly today: string;
}) {
  const router = useRouter();
  const { busy, wrong, setWrong, run } = useCall();
  const [open, setOpen] = useState(false);
  const [bags, setBags] = useState<Readonly<Record<string, number>>>({});
  const lines = Object.entries(bags).flatMap(([rowId, n]) => (n > 0 ? [{ rowId, bags: n }] : []));
  if (list.length === 0) return null;
  const save = () => {
    if (lines.length === 0) return setWrong("Pick at least one bag.");
    void run(
      async (key) => {
        const { numbers } = await askApi(
          typeWholesaleOrder,
          { params: { shop, id }, body: { lines } },
          { key },
        );
        setOpen(false);
        setBags({});
        const [first] = numbers;
        if (numbers.length === 1 && first) router.push(paths.shop(shop, `wholesale/orders/${first}`));
        router.refresh();
      },
      (error) =>
        error.code === "sold_out" || error.code === "roast_closed"
          ? "One of these coffees has no roast that is open. Load the page again."
          : error.code === "unpaid_bill"
            ? `Their invoice with us is more than ${w.span(STOP_LATE_DAYS)} late. New orders wait until it is paid.`
            : null,
    );
  };
  return (
    <div>
      <Button look="second" small onClick={() => setOpen(true)}>
        Type an order
      </Button>
      {open ? (
        <Sheet title={`An order of ${name}`} onClose={() => setOpen(false)} width={520}>
          <Stack gap={16}>
            <Lines label="Bags of 5 lb" className="rows--lined">
              {list.map((c) => (
                <Line
                  key={c.rowId}
                  title={c.name}
                  sub={`${w.price(c.priceCents)}${c.roasts[0] ? `, next roast ${w.day(c.roasts[0].on, today)}` : ", no roast planned"}`}
                >
                  <Stepper
                    label={c.name}
                    min={0}
                    max={c.roasts.length > 0 ? 200 : 0}
                    value={bags[c.rowId] ?? 0}
                    onChange={(n) => {
                      setBags({ ...bags, [c.rowId]: n });
                      setWrong("");
                    }}
                  />
                </Line>
              ))}
            </Lines>
            <Muted size={14} as="p">
              It goes into the next roast that has all of them, and {name} gets an email with it.
            </Muted>
            <Wrong>{wrong}</Wrong>
            <Row gap={10} wrap>
              <Button busy={busy} onClick={save}>
                Write it down
              </Button>
              <Button look="second" onClick={() => setOpen(false)}>
                Not now
              </Button>
            </Row>
          </Stack>
        </Sheet>
      ) : null}
    </div>
  );
}

/** No new orders from them, or again. */
export function CloseAccount({
  shop,
  id,
  name,
  again,
}: {
  readonly shop: string;
  readonly id: string;
  readonly name: string;
  /** It is closed, and can be opened. */
  readonly again?: boolean;
}) {
  const router = useRouter();
  const { busy, wrong, run } = useCall();
  const [asks, setAsks] = useState(false);
  const go = (to: "closed" | "open") =>
    void run(async () => {
      await askApi(closeBusinessAccount, { params: { shop, id }, body: { to } });
      setAsks(false);
      router.refresh();
    });
  if (again) {
    return (
      <div className="note__act">
        <Button look="second" small busy={busy} onClick={() => go("open")}>
          Open it again
        </Button>
        <Wrong>{wrong}</Wrong>
      </div>
    );
  }
  return (
    <div>
      <Button look="danger" small onClick={() => setAsks(true)}>
        Close this account
      </Button>
      {asks ? (
        <Sheet title={`Close the account of ${name}?`} onClose={() => setAsks(false)} width={460}>
          <Stack gap={16}>
            <Text as="p">
              They cannot order anymore, and their regular orders end. What is placed still goes out, and what
              is owed is still owed. They get an email.
            </Text>
            <Wrong>{wrong}</Wrong>
            <Row gap={10} wrap>
              <Button busy={busy} onClick={() => go("closed")}>
                Close it
              </Button>
              <Button look="second" onClick={() => setAsks(false)}>
                Keep it open
              </Button>
            </Row>
          </Stack>
        </Sheet>
      ) : null}
    </div>
  );
}
