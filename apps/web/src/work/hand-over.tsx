"use client";

import { ApiError, handOver } from "@eightblocks/contracts";
import {
  Button,
  type ButtonLook,
  Icon,
  Muted,
  Note,
  Panel,
  Sheet,
  Stack,
  Text,
  Title,
} from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";
import { paths } from "../paths";
import { keepTap } from "./taps";

export interface BagsToHandOver {
  readonly number: string;
  /** "Marcus T." */
  readonly name: string;
  /** What goes over the counter. */
  readonly coffees: string;
  /** "The Guji Hambela stays here": its roast was stopped, and the rest may go. */
  readonly staysHere: string | null;
  readonly whyItStays: string;
  /** "Roasted Tue, Apr 13" */
  readonly detail: string;
  /** Others with this first name whose bags wait too: "Ana L." */
  readonly alsoCalled: readonly string[];
}

/** One tap at the counter: did they say this name? (Web 7.10). With the code, if the shop wants it (7.11). */
export function HandOver({
  shop,
  order: o,
  needsCode,
  code: known,
  open: first = false,
  look = "second",
  small = true,
  full,
}: {
  readonly shop: string;
  readonly order: BagsToHandOver;
  readonly needsCode: boolean;
  /** Read from the customer's screen: the page opened with it. */
  readonly code?: string | undefined;
  readonly open?: boolean;
  readonly look?: ButtonLook["look"];
  readonly small?: boolean;
  readonly full?: ButtonLook["full"];
}) {
  const router = useRouter();
  const [open, setOpen] = useState(first);
  const [step, setStep] = useState<"name" | "code" | "scan">(needsCode && !known ? "code" : "name");
  const [kept, setKept] = useState(false);
  const { busy, wrong, setWrong, run } = useCall();
  const close = () => {
    setOpen(false);
    setStep(needsCode && !known ? "code" : "name");
    setWrong("");
  };

  const give = (proof: "name" | "code" | "qr", code: string | null) =>
    run(
      async () => {
        const tap = {
          params: { shop, number: o.number },
          body: { proof, code, idSeen: needsCode && code === null, at: new Date().toISOString() },
        };
        try {
          // The server's clock counts. Our own time matters only for a tap that had to wait.
          await askApi(handOver, { ...tap, body: { ...tap.body, at: null } });
        } catch (error) {
          if (error instanceof ApiError && error.code === "no_answer" && keepTap(tap)) return setKept(true);
          throw error;
        }
        router.push(paths.shop(shop, `orders/${o.number}/done`));
      },
      (error) => {
        if (error.code === "code_wrong") {
          return "That is not the code for this order. Please ask them to show it again.";
        }
        if (error.code === "too_late") {
          return error.details?.why === "batch_stopped"
            ? "This batch is stopped. Please keep the bags here."
            : "This order cannot be handed over now. Open it to see why.";
        }
        return null;
      },
    );

  return (
    <>
      <Button
        look={look}
        {...(small ? { small } : {})}
        {...(full ? { full } : {})}
        onClick={() => setOpen(true)}
      >
        Hand over
      </Button>
      {open ? (
        <Sheet
          title={step === "name" ? `Hand over to ${o.name}` : "Enter the pickup code"}
          onClose={close}
          hideTitle
        >
          {kept ? (
            <>
              <Note title={`Kept on this device: ${o.name}`} kind="calm">
                <span>
                  There is no connection. Hand over the bags as usual. We send it as soon as you are back
                  online, with the time of now.
                </span>
              </Note>
              <Button full onClick={close}>
                Next pickup
              </Button>
            </>
          ) : step === "name" ? (
            <>
              <Stack gap={2}>
                <Muted size={16}>{known ? "Their code is right for" : "Did they say this name?"}</Muted>
                <p className="title title--tool">{o.name}</p>
              </Stack>
              {o.alsoCalled.length > 0 ? (
                <Note
                  kind="look"
                  live={false}
                  title={`${w.list(o.alsoCalled)} ${o.alsoCalled.length === 1 ? "waits" : "wait"} too`}
                >
                  <span>Please ask for the last name.</span>
                </Note>
              ) : null}
              {o.staysHere ? (
                <Note kind="bad" live={false} title={o.staysHere}>
                  <span>{o.whyItStays}. Give them only the rest.</span>
                </Note>
              ) : null}
              <Panel>
                <Stack gap={4}>
                  <strong>{o.coffees}</strong>
                  <Muted>{o.detail}</Muted>
                </Stack>
              </Panel>
              <Wrong>{wrong}</Wrong>
              <Button
                full
                busy={busy}
                className="btn--tall"
                onClick={() => (known ? give("qr", known) : give("name", null))}
              >
                {o.staysHere ? "Hand over the rest" : "Hand over"}
              </Button>
              {known ? null : (
                <div className="grid" style={{ gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                  <Button look="second" onClick={() => setStep("scan")}>
                    Scan QR
                  </Button>
                  <Button look="second" onClick={() => setStep("code")}>
                    Enter code
                  </Button>
                </div>
              )}
              <Muted size={14}>
                {o.name.split(" ")[0]} gets an email right away. Use the code when two people share a name.
              </Muted>
            </>
          ) : step === "code" ? (
            <>
              <Stack gap={2}>
                <Muted size={16}>
                  {needsCode ? "Your shop asks for the code every time" : `For ${o.name}`}
                </Muted>
                <Title>Enter the pickup code</Title>
              </Stack>
              <CodeBoxes busy={busy} onDone={(code) => give("code", code)} />
              <Wrong>{wrong}</Wrong>
              <Button look="second" full onClick={() => setStep("scan")}>
                <Icon name="qr" /> Scan it instead
              </Button>
              {needsCode ? (
                <Muted size={14}>
                  No code? Check a photo ID for the name, then hand over{" "}
                  <button type="button" className="btn-bare inline" onClick={() => setStep("name")}>
                    by name
                  </button>
                  .
                </Muted>
              ) : (
                <Button look="quiet" full onClick={() => setStep("name")}>
                  Back to the name
                </Button>
              )}
            </>
          ) : (
            <>
              <Title>Scan their code</Title>
              <Scanner
                onFound={(number, code) => {
                  if (number === o.number) return void give("qr", code);
                  router.push(paths.shop(shop, `orders/${number}`, { code }));
                }}
              />
              <Wrong>{wrong}</Wrong>
              <Button look="second" full onClick={() => setStep("code")}>
                Enter code
              </Button>
            </>
          )}
        </Sheet>
      ) : null}
    </>
  );
}

const LETTERS = 4;
/** Somebody at the counter has several orders, and the shop asks for the code every time: the code of one of them is enough. */
export function CodeForAll({
  orders,
  first,
  busy,
  wrong,
  give,
  onClose,
}: {
  readonly orders: number;
  readonly first: string;
  readonly busy: boolean;
  readonly wrong: string;
  /** null: somebody has seen a photo ID. */
  readonly give: (code: string | null) => void;
  readonly onClose: () => void;
}) {
  return (
    <Sheet title="Enter the pickup code" onClose={onClose} hideTitle>
      <Stack gap={2}>
        <Muted size={16}>Your shop asks for the code every time</Muted>
        <Title>Enter the pickup code</Title>
      </Stack>
      <Muted>
        {first} has {w.numberWord(orders)} orders. The code of one of them is enough.
      </Muted>
      <CodeBoxes busy={busy} onDone={give} />
      <Wrong>{wrong}</Wrong>
      <Muted size={14}>
        No code? Check a photo ID for the name, then hand over{" "}
        <button type="button" className="btn-bare inline" onClick={() => give(null)}>
          by name
        </button>
        .
      </Muted>
    </Sheet>
  );
}

/**
 * A finger on a box that is full sets the mark before or behind its character, whatever we had chosen a moment ago. Then the new one comes beside
 * the old one, and only the new one counts.
 */
const newOf = (value: string, old: string): string =>
  old !== "" && value.length === 2 ? (value.startsWith(old) ? value.slice(1) : value.slice(0, 1)) : value;

/** One box for each character. A code that is pasted or typed in one go fills them all. */
function CodeBoxes({ busy, onDone }: { readonly busy: boolean; readonly onDone: (code: string) => void }) {
  const [code, setCode] = useState<readonly string[]>(["", "", "", ""]);
  const boxes = useRef<(HTMLInputElement | null)[]>([]);
  const put = (at: number, text: string) => {
    const letters = text.toUpperCase().replace(/[^A-Z0-9]/g, "");
    // It was wrong, and they type it once more. Then the old one goes, or each box would send another wrong code.
    const next = at === 0 && letters.length === 1 && code.every(Boolean) ? ["", "", "", ""] : [...code];
    if (letters === "") next[at] = "";
    for (const [i, letter] of [...letters].entries()) if (at + i < LETTERS) next[at + i] = letter;
    setCode(next);
    boxes.current[Math.min(LETTERS - 1, at + Math.max(letters.length, 0))]?.focus();
    if (next.every(Boolean) && letters !== "") onDone(next.join(""));
  };
  const send = (event: FormEvent) => {
    event.preventDefault();
    if (code.every(Boolean)) onDone(code.join(""));
  };
  return (
    <form onSubmit={send} className="stack" style={{ gap: 16 }}>
      <div className="code-boxes">
        {code.map((letter, i) => (
          <input
            // biome-ignore lint/suspicious/noArrayIndexKey: four boxes that never move
            key={i}
            ref={(box) => {
              boxes.current[i] = box;
            }}
            aria-label={`Character ${i + 1}`}
            value={letter}
            maxLength={LETTERS}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            onChange={(e) => put(i, newOf(e.target.value.toUpperCase(), letter))}
            onFocus={(e) => e.target.select()}
            onKeyDown={(e) => {
              if (e.key === "Backspace" && letter === "" && i > 0) boxes.current[i - 1]?.focus();
            }}
          />
        ))}
      </div>
      <Button type="submit" full busy={busy} disabled={!code.every(Boolean)}>
        Hand over
      </Button>
    </form>
  );
}

interface Detector {
  detect(source: HTMLVideoElement): Promise<readonly { readonly rawValue: string }[]>;
}

/** The camera reads the code, if this browser can. Every phone's own camera can: it opens the order here. */
function Scanner({ onFound }: { readonly onFound: (number: string, code: string) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [able, setAble] = useState(true);
  const found = useRef(onFound);
  found.current = onFound;
  useEffect(() => {
    const Known = (window as unknown as { BarcodeDetector?: new (o: object) => Detector }).BarcodeDetector;
    let stream: MediaStream | null = null;
    let timer = 0;
    let over = false;
    const start = async () => {
      if (!Known || !navigator.mediaDevices?.getUserMedia) return setAble(false);
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "environment" } });
      } catch {
        return setAble(false);
      }
      if (over || !video.current) {
        for (const track of stream.getTracks()) track.stop();
        return;
      }
      video.current.srcObject = stream;
      await video.current.play();
      const detector = new Known({ formats: ["qr_code"] });
      const look = async () => {
        if (over || !video.current) return;
        const codes = await detector.detect(video.current).catch(() => []);
        for (const c of codes) {
          const hit = /\/orders\/([A-Z0-9-]+)\?(?:.*&)?code=([A-Z0-9]+)/i.exec(c.rawValue);
          if (hit?.[1] && hit[2]) {
            over = true;
            found.current(hit[1].toUpperCase(), hit[2].toUpperCase());
            return;
          }
        }
        timer = window.setTimeout(look, 250);
      };
      void look();
    };
    void start();
    return () => {
      over = true;
      window.clearTimeout(timer);
      for (const track of stream?.getTracks() ?? []) track.stop();
    };
  }, []);
  return able ? (
    <video ref={video} className="scanner" playsInline muted />
  ) : (
    <Text as="p">
      Open the camera of your phone and point it at their code. It opens the order here, and you hand it over
      with one tap.
    </Text>
  );
}
