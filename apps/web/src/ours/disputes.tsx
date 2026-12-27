"use client";

import { acceptDispute, answerDispute, type OurDispute, putDisputeOn } from "@eightblocks/contracts";
import {
  Button,
  Choices,
  Facts,
  Field,
  Inline,
  Lined,
  Muted,
  P,
  Row,
  Sheet,
  Split,
  Stack,
  State,
  TextArea,
  Title,
} from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { askApi } from "../browser/api";
import { LookSoon } from "../browser/look-soon";
import { useCall, Wrong } from "../browser/use-call";
import { paths } from "../paths";

type Doing = "answer" | "accept" | "cost";
/** Until Stripe has our answer. Seconds, and longer while Stripe is silent. */
const ON_ITS_WAY = "On its way to the bank";
const STATUS: Readonly<Record<OurDispute["status"], string>> = {
  open: "Waits for us",
  sent: "The bank decides",
  won: "We won",
  lost: "We lost",
  accepted: "We accepted it",
};

/** One payment that a customer took to the bank (Web 10.5). */
export function DisputeCard({
  dispute: d,
  today,
  timeZone,
}: {
  readonly dispute: OurDispute;
  readonly today: string;
  readonly timeZone: string;
}) {
  const [doing, setDoing] = useState<Doing | null>(null);
  const isOpen = d.status === "open" && d.answered === null;
  const isOnItsWay = d.status === "open" && d.answered !== null;
  const isLost = d.status === "lost" || d.status === "accepted";
  const by = d.respondBy && w.dayAndTime(d.respondBy, timeZone, today);
  return (
    <Lined as="article">
      <Split
        width={220}
        gap={[20, 32]}
        side={
          <Stack gap={10}>
            {isOpen && d.respondBy ? (
              <Button full onClick={() => setDoing("answer")}>
                Answer the bank
              </Button>
            ) : null}
            {isOpen ? (
              <Button full look="second" onClick={() => setDoing("accept")}>
                Accept the loss
              </Button>
            ) : null}
            {isLost && !d.costOn ? (
              <Button full look="second" onClick={() => setDoing("cost")}>
                Who was at fault?
              </Button>
            ) : null}
          </Stack>
        }
      >
        <Stack gap={10}>
          <Row between wrap gap={10}>
            <Title as="h3">
              {d.number}, {w.usd(d.cents)}, “{w.bankReason(d.reason)}”
            </Title>
            <State {...(isOpen ? { tone: "look" as const } : {})}>
              {isOnItsWay ? ON_ITS_WAY : STATUS[d.status]}
            </State>
          </Row>
          {isOnItsWay ? <LookSoon /> : null}
          {isOpen ? (
            <P size={15}>
              The bank took the money back while it looks.{" "}
              {by
                ? `Answer by ${by}. It takes one answer.`
                : "This bank takes no answer, so we can only accept it."}
            </P>
          ) : null}
          <Facts sentences rows={facts(d, today)} />
        </Stack>
      </Split>
      {doing === "answer" ? <AnswerSheet dispute={d} onClose={() => setDoing(null)} /> : null}
      {doing === "accept" ? <AcceptSheet dispute={d} onClose={() => setDoing(null)} /> : null}
      {doing === "cost" ? <CostSheet dispute={d} onClose={() => setDoing(null)} /> : null}
    </Lined>
  );
}

type Rows = Parameters<typeof Facts>[0]["rows"];
function facts(d: OurDispute, today: string): Rows {
  const many = d.orders.length > 1;
  const isOpen = d.status === "open" && d.answered === null;
  const rows = d.orders.flatMap((o): Rows => {
    const name = (words: string) => (many ? `${o.number}: ${words.toLowerCase()}` : words);
    return [
      o.handedOver && [
        name("Handed over"),
        [
          w.dayAndTime(o.handedOver.at, o.timeZone, today),
          o.handedOver.by && `by ${o.handedOver.by}`,
          w.handedHow(o.handedOver.how),
        ]
          .filter(Boolean)
          .join(", "),
      ],
      o.toldAt !== null && [
        name("“Picked up. Not you?”"),
        `Sent ${w.dayAndTime(o.toldAt, o.timeZone, today)}, ${o.saidNotMe ? "and they said it was not them" : "no reply"}`,
      ],
      o.shipped && [
        name("Box"),
        o.shipped.deliveredAt
          ? `Delivered ${w.dayAndTime(o.shipped.deliveredAt, o.timeZone, today)}, ${o.shipped.trackingNumber}`
          : `Not delivered yet, ${o.shipped.trackingNumber}`,
      ],
      o.openReport && [name("Reported"), "They told us first, and it is not solved"],
      o.refundedCents > 0 && [name("Went back already"), w.usd(o.refundedCents)],
    ];
  });
  return [
    ...rows,
    isOpen && ["Our proof is", w.PROOF[d.strength]],
    isOpen && [
      "What it costs",
      `Accept it: ${w.usd(d.costs.accept)}. Answer and win: ${w.usd(d.costs.win)}. Answer and lose: ${w.usd(d.costs.lose)}. ${w.worthAnswering(d.costs.worthItFrom)}`,
    ],
    d.answered && [
      d.answered.text ? "We answered" : "We accepted it",
      `${w.dayAndTime(d.answered.at, d.orders[0]?.timeZone ?? "UTC", today)}, ${d.answered.by}`,
    ],
    [
      "Payment",
      <Inline key="p" to={paths.admin(`orders/${d.number}`)}>
        Open {d.number}
      </Inline>,
    ],
    d.costOn !== null && ["Who carries it", d.costOn === "roastery" ? "The roastery" : "We"],
  ];
}

function useDone(onClose: () => void) {
  const router = useRouter();
  return () => {
    onClose();
    router.refresh();
  };
}
const CHANGED = "Somebody of us was faster. Load the page again.";

function AnswerSheet({
  dispute: d,
  onClose,
}: {
  readonly dispute: OurDispute;
  readonly onClose: () => void;
}) {
  const [text, setText] = useState(() => w.bankAnswer(d));
  const { busy, wrong, setWrong, run } = useCall();
  const done = useDone(onClose);
  const send = (event: FormEvent) => {
    event.preventDefault();
    if (text.trim().length < 20) return setWrong("A bank needs more than that.");
    void run(
      async (key) => {
        await askApi(answerDispute, { params: { id: d.id }, body: { text } }, { key });
        done();
      },
      (error) =>
        error.code === "too_late"
          ? "The date of the bank is over."
          : error.code === "changed_meanwhile"
            ? CHANGED
            : null,
    );
  };
  return (
    <Sheet title={`Answer the bank about ${d.number}`} onClose={onClose} width={720}>
      <form onSubmit={send} noValidate className="stack" style={{ gap: 20 }}>
        <TextArea
          label="What the bank reads"
          help="Everything in it is from our records. Read it once, because the bank takes one answer."
          rows={14}
          maxLength={18_000}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />
        <Wrong>{wrong}</Wrong>
        <Row gap={10} wrap>
          <Button type="submit" busy={busy}>
            Send this proof
          </Button>
          <Button look="second" onClick={onClose}>
            Cancel
          </Button>
        </Row>
      </form>
    </Sheet>
  );
}

function AcceptSheet({
  dispute: d,
  onClose,
}: {
  readonly dispute: OurDispute;
  readonly onClose: () => void;
}) {
  const { busy, wrong, run } = useCall();
  const done = useDone(onClose);
  const accept = () =>
    run(
      async (key) => {
        await askApi(acceptDispute, { params: { id: d.id } }, { key });
        done();
      },
      (error) => (error.code === "changed_meanwhile" ? CHANGED : null),
    );
  return (
    <Sheet title="Accept the loss?" onClose={onClose}>
      <Stack gap={20}>
        <P>
          The customer keeps {w.usd(d.cents)}, and Stripe keeps its fee. Together {w.usd(d.costs.accept)}. It
          cannot be taken back.
        </P>
        <Wrong>{wrong}</Wrong>
        <Row gap={10} wrap>
          <Button look="danger" busy={busy} onClick={() => void accept()}>
            Accept the loss
          </Button>
          <Button look="second" onClick={onClose}>
            Cancel
          </Button>
        </Row>
      </Stack>
    </Sheet>
  );
}

/** After a lost one: us, or the shop that made the mistake. */
function CostSheet({ dispute: d, onClose }: { readonly dispute: OurDispute; readonly onClose: () => void }) {
  const [on, setOn] = useState("platform");
  const [because, setBecause] = useState("");
  const { busy, wrong, setWrong, run } = useCall();
  const done = useDone(onClose);
  const save = (event: FormEvent) => {
    event.preventDefault();
    const isShop = on !== "platform";
    if (isShop && because.trim().length < 3) return setWrong("Say what the roastery did wrong.");
    void run(
      async (key) => {
        await askApi(
          putDisputeOn,
          {
            params: { id: d.id },
            body: isShop ? { on: "roastery", order: on, because } : { on: "platform" },
          },
          { key },
        );
        done();
      },
      (error) =>
        error.details.why === "nothing_left"
          ? "All of this order went back before. There is nothing left to take."
          : error.code === "changed_meanwhile"
            ? CHANGED
            : null,
    );
  };
  return (
    <Sheet title="Who was at fault?" onClose={onClose}>
      <form onSubmit={save} noValidate className="stack" style={{ gap: 20 }}>
        <Choices
          name="fault"
          legend="Who carries it"
          hideLegend
          value={on}
          onChange={setOn}
          options={[
            { value: "platform", title: "We do", detail: "Nobody did anything wrong, or we cannot say who" },
            ...d.orders.map((o) => ({
              value: o.number,
              title: o.shop,
              detail: `The sale of ${o.number} is undone, and it comes out of the next payout. The fees stay with us`,
            })),
          ]}
        />
        {on === "platform" ? null : (
          <Field
            label="Why"
            help="One line for the log."
            maxLength={500}
            value={because}
            onChange={(e) => setBecause(e.target.value)}
          />
        )}
        <Wrong>{wrong}</Wrong>
        <Row gap={10} wrap>
          <Button type="submit" busy={busy}>
            Save
          </Button>
          <Button look="second" onClick={onClose}>
            Cancel
          </Button>
        </Row>
      </form>
    </Sheet>
  );
}

export const NoDisputes = () => (
  <Muted as="p" size={16}>
    Nobody went to the bank.
  </Muted>
);
