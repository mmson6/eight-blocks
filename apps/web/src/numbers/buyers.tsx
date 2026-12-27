"use client";

import { saveBuyer } from "@eightblocks/contracts";
import {
  Button,
  ButtonLink,
  Line,
  Lines,
  Muted,
  P,
  Row,
  Sheet,
  Stack,
  State,
  Table,
  TextArea,
} from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";
import { paths } from "../paths";
import { CopyButton } from "../setup/copy-button";
import type { TaxSheet } from "./tax-lines";

type Buyer = TaxSheet["buyers"][number];

const certificateWords = (b: Buyer, today: string): string => {
  if (!b.sellsItOn) return "Not needed";
  if (b.certificate !== "have") return b.certificate === "asked" ? "You asked for it" : "Missing";
  if (b.endsOn && b.endsOn < today) return `Ran out on ${w.monthDayYear(b.endsOn)}`;
  return `Here, since ${b.certificateFrom ? `${w.monthName(b.certificateFrom)} ${b.certificateFrom.slice(0, 4)}` : "you said so"}`;
};
const needsPaper = (b: Buyer, today: string): boolean =>
  b.sellsItOn && (b.certificate !== "have" || (b.endsOn !== null && b.endsOn < today));

/** "Ask for it": the words for an email that the shop sends itself. */
function AskFor({
  shop,
  buyer: b,
  form,
  us,
}: {
  readonly shop: string;
  readonly buyer: Buyer;
  readonly form: string;
  readonly us: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(
    `Hi,\n\nyou buy our coffee to sell it on, so we do not charge sales tax. For that the state wants your resale certificate, ${form}, in our files. Could you fill it in and send it back to us? It takes five minutes.\n\nThanks\n${us}`,
  );
  const { wrong, run } = useCall();
  const asked = () =>
    void run(async () => {
      await askApi(saveBuyer, {
        params: { shop },
        body: {
          id: b.id,
          name: b.name,
          email: b.email,
          sellsItOn: true,
          certificate: "asked",
          certificateFrom: null,
        },
      });
      router.refresh();
    });
  return (
    <>
      <Button
        look="second"
        small
        onClick={() => setOpen(true)}
        aria-label={`${b.certificate === "asked" ? "Ask again" : "Ask for it"}: ${b.name}`}
      >
        {b.certificate === "asked" ? "Ask again" : "Ask for it"}
      </Button>
      {open ? (
        <Sheet title={`Ask ${b.name}`} onClose={() => setOpen(false)} width={520}>
          <Stack gap={16}>
            <P>You send it yourself. When the paper comes, press “It is here”.</P>
            <TextArea label="Text" rows={9} value={text} onChange={(e) => setText(e.target.value)} />
            <Row gap={10} wrap>
              <a
                className="btn"
                href={`mailto:${b.email ?? ""}?subject=${encodeURIComponent(`Your resale certificate for ${us}`)}&body=${encodeURIComponent(text)}`}
                onClick={asked}
              >
                Open in my mail app
              </a>
              <CopyButton text={text}>Copy the text</CopyButton>
            </Row>
            <Wrong>{wrong}</Wrong>
          </Stack>
        </Sheet>
      ) : null}
    </>
  );
}

/** Whoever orders here needs no typing: what they bought and whether tax was on it stands on their bills (Web 13.4). */
export function OrderHere({
  shop,
  business,
  lead,
}: {
  readonly shop: string;
  readonly business: TaxSheet["business"];
  /** Only an owner and a manager open an account. */
  readonly lead: boolean;
}) {
  if (business.length === 0) return null;
  return (
    <Lines label="They order here, so we know it">
      {business.map((b) => (
        <Line
          key={`${b.id} ${b.sellsItOn}`}
          {...(lead ? { to: paths.shop(shop, `wholesale/accounts/${b.id}`) } : {})}
          title={b.name}
          sub={
            b.sellsItOn
              ? `Sells it on, so no tax${b.endsOn ? `. Certificate until ${w.monthDayYear(b.endsOn)}` : ""}`
              : "With sales tax on it"
          }
          value={w.whole(b.bought)}
        />
      ))}
    </Lines>
  );
}

/** Who buys wholesale, and what the state wants to know about each (Web 17.5). */
export function Buyers({
  shop,
  name,
  today,
  buyers,
  resaleForm,
  mayChange,
}: {
  readonly shop: string;
  readonly name: string;
  readonly today: string;
  readonly buyers: readonly Buyer[];
  readonly resaleForm: string;
  readonly mayChange: boolean;
}) {
  if (buyers.length === 0) return null;
  return (
    <Table
      caption="Who buys wholesale from you"
      columns={[
        { name: "Who", width: "24%" },
        { name: "What they do with it", width: "34%" },
        { name: "Certificate" },
        { name: <span className="sr-only">What you can do</span>, right: true },
      ]}
      rows={buyers.map((b) => {
        const does = b.sellsItOn
          ? "Sells it on, so no tax"
          : b.bought === null
            ? "They drink it, so it is taxed. We do not know the amount yet"
            : `They drink it, so ${w.whole(b.bought)} is taxed`;
        const missing = needsPaper(b, today);
        const paper = certificateWords(b, today);
        const to = paths.shop(shop, "tax/buyer", { id: b.id });
        const buttons = mayChange ? (
          <Row key="do" gap={8} className="buttons-end">
            {missing ? (
              <>
                <AskFor shop={shop} buyer={b} form={resaleForm} us={name} />
                <ButtonLink look="second" small to={`${to}&paper=here`} label={`It is here: ${b.name}`}>
                  It is here
                </ButtonLink>
              </>
            ) : (
              <ButtonLink look="second" small to={to} label={`Edit ${b.name}`}>
                Edit
              </ButtonLink>
            )}
          </Row>
        ) : null;
        return {
          key: b.id,
          cells: [
            b.name,
            does,
            missing ? (
              <State key="state" tone="look">
                {paper}
              </State>
            ) : (
              <Muted key="state">{paper}</Muted>
            ),
            buttons,
          ],
          phone: {
            title: b.name,
            sub: `${does}. ${missing ? `Their certificate: ${paper.toLowerCase()}` : b.sellsItOn ? `Certificate ${paper.charAt(0).toLowerCase()}${paper.slice(1)}` : "No certificate needed"}`,
            action: buttons,
          },
        };
      })}
    />
  );
}
