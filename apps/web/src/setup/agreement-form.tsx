"use client";

import { type AnswerOf, type getAgreement, signAgreement } from "@eightblocks/contracts";
import { NOTICE_DAYS } from "@eightblocks/core/live";
import {
  Button,
  ButtonLink,
  Check,
  Field,
  Grid,
  Icon,
  Lined,
  Muted,
  Note,
  Row,
  Stack,
  Text,
} from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";
import { paths } from "../paths";

type Agreement = AnswerOf<typeof getAgreement>;

/** The short version, with the fees that this shop is offered. The full text is the one that counts (Web 6.7). */
function terms(a: Agreement): readonly (readonly [name: string, text: string])[] {
  const { offer: o } = a;
  const later = o.laterFirstBps ?? o.firstBps;
  return [
    [
      "Commission",
      `${w.percent(o.ownBps)} on your customers, ${w.percent(later)} on a first order we bring, ${w.percent(o.repeatBps)} after that`,
    ],
    ...(o.until
      ? [
          [
            "Early partner",
            `Until ${w.monthDayYear(o.until)} a first order we bring costs ${w.percent(o.firstBps)}, not ${w.percent(later)}. We write ${NOTICE_DAYS} days before that ends`,
          ] as const,
        ]
      : []),
    ...(o.months === null
      ? []
      : [
          [
            "Early partner",
            `You are one of the first ${w.numberWord(o.partnerPlaces)} shops. In your first ${o.months} months a first order we bring costs ${w.percent(o.firstBps)}, not ${w.percent(later)}. We write ${NOTICE_DAYS} days before that ends`,
          ] as const,
        ]),
    ["Your customers", "People who come through your QR code or link are yours for good"],
    ["Our customers", "You do not ask them to buy elsewhere: no flyers in the bag, no messages"],
    [
      "Your place",
      "What is ready stands first, then the next roast, then the closest roaster, then your own order. Nobody can pay for a better place. Who is late too often stands behind the others",
    ],
    ["Prices", "You set them. Not higher here than on your own site"],
    ["Payouts", "Every Friday, for orders picked up or shipped the week before"],
    [
      "Mistakes",
      `If an order is wrong because of you, the refund comes from your payout. You have ${w.count(a.disagreeDays, "day")} to disagree`,
    ],
    [
      "A bad roast",
      "Tell us the same hour. New bags or refunds come from your payout, and we take no commission on them",
    ],
    ["Insurance", "You keep your food license and a product liability insurance"],
    [
      "Your numbers",
      "Your costs, your tax, and what you sell elsewhere are yours. We see them only when you let us, and your fees never depend on them",
    ],
    [
      "Once a year",
      "In January you tell us that your name, address, bank and tax number are still right. The law wants that from every marketplace",
    ],
    [
      "If we change something",
      `We write ${NOTICE_DAYS} days before. A higher fee never starts sooner. Give notice before it does, and the old one stays until your last order`,
    ],
    [
      "Leaving",
      `${NOTICE_DAYS} days’ notice from either side, no fee. The last payout comes ${w.span(Math.ceil(a.reportDays / 7) * 7)} later than usual, because a customer can still report a problem. We can stop at once only if somebody could be hurt, or a name or a license was not true`,
    ],
  ];
}

/** What an open shop pays today, and what changes next. The terms below are what somebody signed. */
function Fees({ fees }: { readonly fees: NonNullable<Agreement["fees"]> }) {
  const says = (r: (typeof fees)["now"]) =>
    w.feesSay({ first: r.firstBps, repeat: r.repeatBps, own: r.ownBps });
  return (
    <Lined>
      <Stack gap={8}>
        <Text as="h2" strong>
          What you pay today
        </Text>
        <Text as="p">{w.sentence(says(fees.now))}.</Text>
        {fees.next ? (
          <Text as="p">
            <strong>From {w.monthDayYear(fees.next.on)}:</strong> {says(fees.next)}. Orders before that day
            keep today’s rate.
          </Text>
        ) : null}
      </Stack>
    </Lined>
  );
}

const BEFORE_SIGNING: Readonly<Record<Agreement["missing"][number], string>> = {
  legal_name: "we need your legal name",
  tax_account: "we need your account at the state’s tax office",
};

export function AgreementForm({
  shop,
  agreement: a,
  owner,
  back,
}: {
  readonly shop: string;
  readonly agreement: Agreement;
  readonly owner: boolean;
  readonly back: string;
}) {
  const router = useRouter();
  const [agrees, setAgrees] = useState(false);
  const [name, setName] = useState("");
  const [title, setTitle] = useState("Owner");
  const { busy, wrong, setWrong, run } = useCall();
  const signed = a.signed?.version === a.version ? a.signed : null;
  const canSign = owner && !signed && a.missing.length === 0;
  const sign = (event: FormEvent) => {
    event.preventDefault();
    if (!agrees) return setWrong("Check the box first. It says that you may sign for the business.");
    if (name.trim() === "") return setWrong("Type your name to sign.");
    if (title.trim() === "") return setWrong("Type what you are in the business, like Owner.");
    void run(
      async () => {
        await askApi(signAgreement, {
          params: { shop },
          body: {
            version: a.version,
            plan: a.offer.plan,
            name: name.trim(),
            title: title.trim(),
            agrees: true,
          },
        });
        router.push(paths.shop(shop, back));
        router.refresh();
      },
      (error) => {
        if (error.code !== "changed_meanwhile") return null;
        router.refresh();
        return "Something in the agreement changed a moment ago. Please read it once more, then sign.";
      },
    );
  };
  return (
    <form onSubmit={sign} noValidate>
      <Stack gap={24}>
        {a.changes.length > 0 ? (
          <Note
            kind="look"
            live={false}
            title={`A new version, from ${w.monthDayYear(a.startsOn)} on. This is different:`}
          >
            <ul className="plain-list">
              {a.changes.map((c) => (
                <li key={c}>{c}</li>
              ))}
            </ul>
          </Note>
        ) : null}
        {a.fees ? <Fees fees={a.fees} /> : null}
        <dl className="terms">
          {terms(a).map(([term, text]) => (
            <div key={term}>
              <dt>{term}</dt>
              <dd>{text}</dd>
            </div>
          ))}
        </dl>
        <Lined>
          <Row between gap={16}>
            <Stack>
              <Text strong>Roastery agreement, full text</Text>
              <Muted size={14}>PDF, version of {w.monthDayYear(a.startsOn)}</Muted>
            </Stack>
            <a className="btn btn--second btn--small" href={a.url} target="_blank" rel="noopener">
              <Icon name="down" size={18} />
              Read
            </a>
          </Row>
        </Lined>
        {signed ? (
          <Note kind="calm" live={false} title={`${signed.name} signed it on ${w.monthDayYear(signed.on)}`}>
            <span>As {signed.title.toLowerCase()}.</span>
          </Note>
        ) : canSign ? (
          <>
            <Check checked={agrees} onChange={(e) => setAgrees(e.target.checked)}>
              I can sign for {a.legalName ?? "this business"} and I agree
            </Check>
            <Grid cols={[1, 2]} gap={16}>
              <Field
                label="Type your name to sign"
                autoComplete="name"
                maxLength={80}
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  setWrong("");
                }}
              />
              <Field label="Title" maxLength={60} value={title} onChange={(e) => setTitle(e.target.value)} />
            </Grid>
            <Wrong>{wrong}</Wrong>
          </>
        ) : owner ? (
          <Note kind="look" live={false} title="First say who sells from now on">
            <Stack gap={12}>
              <span>
                {w.sentence(w.list(a.missing.map((m) => BEFORE_SIGNING[m])))}. Then you can sign, and new
                orders come in again.
              </span>
              <ButtonLink to={paths.shop(shop, "open/business")} look="second" small>
                Your business
              </ButtonLink>
            </Stack>
          </Note>
        ) : (
          <Text as="p">Only an owner can sign it.</Text>
        )}
        <div className="row row--wrap" style={{ gap: 10 }}>
          {canSign ? (
            <Button type="submit" full="phone" busy={busy}>
              Sign
            </Button>
          ) : null}
          <ButtonLink look="second" full="phone" to={paths.shop(shop, back)}>
            Back
          </ButtonLink>
        </div>
      </Stack>
    </form>
  );
}
