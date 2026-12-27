"use client";

import {
  answerWholesaleOrder,
  callOffWholesaleOrder,
  takeOffWholesale,
  type WholesaleOrderPage,
} from "@eightblocks/contracts";
import {
  Button,
  Field,
  Line,
  Lines,
  Muted,
  Note,
  Row,
  Sheet,
  Stack,
  Stepper,
  Text,
  TextArea,
} from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";
import { centsOf } from "../numbers/typed";

/** An event, a sample, or a first order that waits for a yes or a no. */
export function AnswerAsk({
  shop,
  order: o,
  mayAnswer,
}: {
  readonly shop: string;
  readonly order: WholesaleOrderPage;
  readonly mayAnswer: boolean;
}) {
  const router = useRouter();
  const { busy, wrong, setWrong, run } = useCall();
  const [says, setSays] = useState<"no" | "other" | null>(null);
  const [words, setWords] = useState("");
  const [bags, setBags] = useState<Readonly<Record<string, number>>>(
    Object.fromEntries(o.lines.map((l) => [l.rowId, l.bags])),
  );
  const isNew = o.company.status !== "open";
  const inRoast = o.list.filter(
    (c) => o.lines.some((l) => l.rowId === c.rowId) || c.roasts.some((r) => r.on === o.roastOn),
  );
  const lines = Object.entries(bags).flatMap(([rowId, n]) => (n > 0 ? [{ rowId, bags: n }] : []));
  const answer = (yes: boolean) => {
    if (yes && lines.length === 0) return setWrong("Leave at least one bag in it.");
    void run(
      async () => {
        await askApi(answerWholesaleOrder, {
          params: { shop, number: o.number },
          body: {
            yes,
            ...(yes && says === "other" ? { bags: lines } : {}),
            words: words.trim() || null,
          },
        });
        setSays(null);
        router.refresh();
      },
      (error) => {
        if (error.code !== "too_late") return null;
        router.refresh();
        return "It has been answered or called off meanwhile.";
      },
    );
  };
  const what =
    o.kind === "event" && o.event
      ? `${w.poundsAll(o.lines)} for ${w.eventSays(o.event, o.today)}`
      : o.kind === "sample"
        ? `A free sample of ${o.lines[0]?.name}`
        : w.poundsList(o.lines);
  return (
    <Note kind="look" title={`Yes or no: ${what}`} live={false}>
      <span>
        {o.roastOn ? `It would be in the roast of ${w.day(o.roastOn, o.today)}. ` : ""}
        {o.kind === "event" && isNew ? "They are new here, and your yes opens an account for them. " : ""}
        {o.kind === "sample" ? "It costs them nothing, and you put it into the roast yourself. " : ""}
        {o.openUntil ? `Orders for it close ${w.dayAndTime(o.openUntil, o.timeZone, o.today)}.` : ""}
      </span>
      {mayAnswer ? (
        <Stack gap={14} style={{ paddingTop: 8 }}>
          {says === "other" ? (
            <Lines label="Bags of 5 lb" className="rows--tight">
              {inRoast.map((c) => (
                <Line key={c.rowId} title={c.name} sub={`${w.price(c.priceCents)} for 5 lb`}>
                  <Stepper
                    label={c.name}
                    min={0}
                    max={200}
                    value={bags[c.rowId] ?? 0}
                    onChange={(n) => {
                      setBags({ ...bags, [c.rowId]: n });
                      setWrong("");
                    }}
                  />
                </Line>
              ))}
            </Lines>
          ) : null}
          {says !== null ? (
            <TextArea
              label={says === "no" ? "Why not?" : "A word to them"}
              optional
              rows={2}
              maxLength={500}
              value={words}
              onChange={(e) => setWords(e.target.value)}
              help="They read it in our email."
            />
          ) : null}
          <Wrong>{wrong}</Wrong>
          <Row gap={10} wrap>
            {says === "no" ? (
              <>
                <Button small busy={busy} onClick={() => answer(false)}>
                  Say no
                </Button>
                <Button look="second" small onClick={() => setSays(null)}>
                  Back
                </Button>
              </>
            ) : (
              <>
                <Button small busy={busy} onClick={() => answer(true)}>
                  {says === "other" ? "Yes, with these bags" : "Yes"}
                </Button>
                {o.kind !== "sample" && says === null ? (
                  <Button look="second" small onClick={() => setSays("other")}>
                    Yes, with other bags
                  </Button>
                ) : null}
                <Button look="second" small onClick={() => setSays(says === "other" ? null : "no")}>
                  {says === "other" ? "Back" : "No"}
                </Button>
              </>
            )}
          </Row>
        </Stack>
      ) : (
        <span>An owner or a manager answers it.</span>
      )}
    </Note>
  );
}

/** The shop cannot make it. */
export function CallOff({
  shop,
  number,
  name,
}: {
  readonly shop: string;
  readonly number: string;
  readonly name: string;
}) {
  const router = useRouter();
  const { busy, wrong, setWrong, run } = useCall();
  const [open, setOpen] = useState(false);
  const [words, setWords] = useState("");
  const send = (event: FormEvent) => {
    event.preventDefault();
    if (words.trim().length < 3) return setWrong("Say why. They read it.");
    void run(async () => {
      await askApi(callOffWholesaleOrder, { params: { shop, number }, body: { words: words.trim() } });
      setOpen(false);
      router.refresh();
    });
  };
  return (
    <div>
      <Button look="second" small onClick={() => setOpen(true)}>
        We cannot make it
      </Button>
      {open ? (
        <Sheet title={`Call off the order of ${name}?`} onClose={() => setOpen(false)} width={480}>
          <form noValidate onSubmit={send}>
            <Stack gap={16}>
              <Text as="p">
                Nothing goes out, and nothing is owed. A regular order comes again with its next roast.
              </Text>
              <TextArea
                label="Why?"
                rows={3}
                maxLength={500}
                value={words}
                onChange={(e) => {
                  setWords(e.target.value);
                  setWrong("");
                }}
                help="They read it in our email. A call before it is kinder."
              />
              <Wrong>{wrong}</Wrong>
              <Row gap={10} wrap>
                <Button type="submit" busy={busy}>
                  Call it off
                </Button>
                <Button look="second" onClick={() => setOpen(false)}>
                  Keep it
                </Button>
              </Row>
            </Stack>
          </form>
        </Sheet>
      ) : null}
    </div>
  );
}

/** Something was wrong with a delivery. */
export function TakeOff({
  shop,
  number,
  left,
}: {
  readonly shop: string;
  readonly number: string;
  /** What is still on the invoice for its coffee. */
  readonly left: number;
}) {
  const router = useRouter();
  const { busy, wrong, setWrong, run } = useCall();
  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState("");
  const [words, setWords] = useState("");
  const send = (event: FormEvent) => {
    event.preventDefault();
    const coffeeCents = centsOf(amount);
    if (!coffeeCents) return setWrong("How much comes off, like 31.00?");
    if (coffeeCents > left) return setWrong(`${w.usd(left)} at most.`);
    if (words.trim().length < 3) return setWrong("Say what was wrong. It stands on their invoice.");
    void run(
      async (key) => {
        await askApi(
          takeOffWholesale,
          { params: { shop, number }, body: { coffeeCents, words: words.trim() } },
          { key },
        );
        setOpen(false);
        setAmount("");
        setWords("");
        router.refresh();
      },
      (error) => (error.code === "invalid_request" ? `${w.usd(left)} at most.` : null),
    );
  };
  return (
    <div>
      <Button look="second" small onClick={() => setOpen(true)}>
        Take something off
      </Button>
      {open ? (
        <Sheet title="Something was wrong with it" onClose={() => setOpen(false)} width={480}>
          <form noValidate onSubmit={send}>
            <Stack gap={16}>
              <Field
                label="How much of the coffee comes off"
                inputMode="decimal"
                value={amount}
                onChange={(e) => {
                  setAmount(e.target.value);
                  setWrong("");
                }}
                help={`${w.usd(left)} at most. Its sales tax goes along by itself.`}
              />
              <Field
                label="What was wrong"
                maxLength={300}
                value={words}
                onChange={(e) => {
                  setWords(e.target.value);
                  setWrong("");
                }}
              />
              <Muted size={14} as="p">
                It comes off this invoice. If that is paid already, off the next one.
              </Muted>
              <Wrong>{wrong}</Wrong>
              <Row gap={10} wrap>
                <Button type="submit" busy={busy}>
                  Take it off
                </Button>
                <Button look="second" onClick={() => setOpen(false)}>
                  Not now
                </Button>
              </Row>
            </Stack>
          </form>
        </Sheet>
      ) : null}
    </div>
  );
}
