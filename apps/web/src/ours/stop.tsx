"use client";

import { closeOurStop, noteCall, type OurStop, reopenOurStop, tellAboutStop } from "@eightblocks/contracts";
import { WARNING_DAYS } from "@eightblocks/core/live";
import {
  Button,
  Facts,
  Field,
  Inline,
  Muted,
  Note,
  P,
  Panel,
  Row,
  Sheet,
  SmallTitle,
  Split,
  Stack,
  type Step,
  TextArea,
  Timeline,
} from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";
import { paths } from "../paths";
import { problemPath } from "./problems";

/** A roast that is off sale: what happened, what is left to do, and the one button that tells everybody (Web 10.25). */
export function StopPage({ stop: s }: { readonly stop: OurStop }) {
  const isOver = s.reopenedAt !== null || s.closed !== null;
  return (
    <Split width={340} gap={[28, 48]} side={<Side stop={s} />}>
      <Stack gap={[24, 32]}>
        {s.reports.map((r) => (
          <Note
            key={r.id}
            kind="bad"
            live={false}
            title={`${r.name || "Somebody"}, ${w.latelyInText(r.at, s.timeZone, s.today)}`}
          >
            <Stack gap={6}>
              <span>
                {w.problemForUs(r.kind)}. {r.note ? `“${r.note}”` : ""}
              </span>
              <Row gap={14} wrap>
                <Inline to={problemPath(r.id)}>{r.isOpen ? "Decide it" : "See it"}</Inline>
                {r.phone ? (
                  <a className="link" href={`tel:${r.phone}`}>
                    Call {w.phoneNumber(r.phone)}
                  </a>
                ) : null}
                {r.photos.map((url, i) => (
                  <a key={url} className="link" href={url} target="_blank" rel="noopener">
                    Photo {i + 1}
                  </a>
                ))}
              </Row>
            </Stack>
          </Note>
        ))}
        <Timeline steps={steps(s)} />
        {isOver ? null : <Calls stop={s} />}
        {isOver ? null : s.toldAt ? <Close stop={s} /> : <Tell stop={s} />}
      </Stack>
    </Split>
  );
}

function steps(s: OurStop): Step[] {
  const at = (moment: string) => w.lately(moment, s.timeZone, s.today);
  const byWhom = { rule: "by itself", roastery: `by ${w.shortShop(s.shop.name)}`, us: "by us" }[s.stoppedBy];
  const happened = [
    ...s.done.map((d) => ({ name: w.stopStep(d), at: d.at })),
    ...s.shopDid.map((d) => ({ name: w.SHOP_STEPS[d.step] ?? d.step, at: d.at })),
  ].sort((a, b) => a.at.localeCompare(b.at));
  const told = s.done.some((d) => d.what === "batch_told");
  const { open } = s.chose;
  const people =
    open === 0 ? "Nobody else has a bag from here" : w.count(open, "person has a bag", "people have a bag");
  return [
    { name: `Off sale, ${byWhom}`, detail: at(s.stoppedAt), state: "done" },
    ...(s.toldAt && !told
      ? [
          {
            name: `${w.count(s.people, "person", "people")} got the email`,
            detail: at(s.toldAt),
            state: "done" as const,
          },
        ]
      : []),
    ...happened.map((h): Step => ({ name: h.name, detail: at(h.at), state: "done" })),
    ...(s.reopenedAt || s.closed
      ? []
      : [
          ...(s.toldAt
            ? []
            : [
                {
                  name: open === 0 ? people : `${people}. They get the email`,
                  detail: "When you press the button. A warning stands on the page of the roastery too",
                  state: "next" as const,
                },
              ]),
          ...(s.kind === "safety" && !s.authorityToldAt
            ? [
                {
                  name: "The roastery tells the health department",
                  detail: "Today. We send them what we know",
                  state: "later" as const,
                },
              ]
            : []),
          { name: "Close it", detail: "When the cause is found", state: "later" as const },
        ]),
  ];
}

/** Ticks for what happens on the phone. */
function Calls({ stop: s }: { readonly stop: OurStop }) {
  const router = useRouter();
  const { busy, wrong, run } = useCall();
  const has = (who: string) => s.done.some((d) => d.what === "called" && d.who === who);
  const [report] = s.reports;
  const note = (who: "customer" | "shop" | "authority") =>
    run(async () => {
      await askApi(noteCall, {
        params: { id: s.id },
        body: { who, ...(who === "customer" && report ? { report: report.id } : {}) },
      });
      router.refresh();
    });
  const shop = w.shortShop(s.shop.name);
  const buttons = [
    report && !has("customer")
      ? (["customer", `I called ${w.firstName(report.name) || "them"}`] as const)
      : null,
    has("shop") ? null : (["shop", `I called ${shop}`] as const),
    s.kind === "safety" && !s.authorityToldAt
      ? (["authority", "The health department knows"] as const)
      : null,
  ].filter((b) => b !== null);
  if (buttons.length === 0) return null;
  return (
    <Stack gap={10}>
      <Row gap={10} wrap>
        {buttons.map(([who, words]) => (
          <Button key={who} look="second" small busy={busy} onClick={() => void note(who)}>
            {words}
          </Button>
        ))}
      </Row>
      <Wrong>{wrong}</Wrong>
    </Stack>
  );
}

function Tell({ stop: s }: { readonly stop: OurStop }) {
  const router = useRouter();
  const [message, setMessage] = useState(() =>
    s.reason ? w.stopDraft(s.reason, w.shortShop(s.shop.name)) : "",
  );
  const [undoing, setUndoing] = useState(false);
  const { busy, wrong, setWrong, run } = useCall();
  const send = (event: FormEvent) => {
    event.preventDefault();
    if (message.trim().length < 3) return setWrong("Write what people read.");
    void run(
      async (key) => {
        await askApi(tellAboutStop, { params: { id: s.id }, body: { message } }, { key });
        router.refresh();
      },
      (error) =>
        error.code === "changed_meanwhile" ? "They have been told already. Load the page again." : null,
    );
  };
  return (
    <form onSubmit={send} noValidate className="stack" style={{ gap: 18 }}>
      <TextArea
        label="What the email says"
        rows={4}
        maxLength={1000}
        value={message}
        onChange={(e) => setMessage(e.target.value)}
      />
      <Wrong>{wrong}</Wrong>
      <Row gap={10} wrap>
        <Button type="submit" busy={busy}>
          {s.chose.open === 0
            ? "Put up the warning"
            : `Tell ${w.count(s.chose.open, "person", "people")} now`}
        </Button>
        <Button look="second" onClick={() => setUndoing(true)}>
          It was a mistake, put it back on sale
        </Button>
      </Row>
      {undoing ? (
        <OneLine
          title="Put it back on sale?"
          text="Nobody is told anything. The shop counts its bags again."
          label="What was it?"
          button="Put it back on sale"
          send={(because) => askApi(reopenOurStop, { params: { id: s.id }, body: { because } })}
          onClose={() => setUndoing(false)}
        />
      ) : null}
    </form>
  );
}

/** People know of it. It ends with the cause, or nothing was wrong at all. */
function Close({ stop: s }: { readonly stop: OurStop }) {
  const [doing, setDoing] = useState<"close" | "false_alarm" | null>(null);
  return (
    <Row gap={10} wrap>
      <Button onClick={() => setDoing("close")}>The cause is found</Button>
      <Button look="second" onClick={() => setDoing("false_alarm")}>
        Nothing was wrong, put it back on sale
      </Button>
      {doing === "close" ? (
        <OneLine
          title="What was the cause?"
          text={`The warning stays on the page of the roastery for its ${WARNING_DAYS} days.`}
          label="The cause"
          button="Close it"
          send={(cause) => askApi(closeOurStop, { params: { id: s.id }, body: { cause } })}
          onClose={() => setDoing(null)}
        />
      ) : null}
      {doing === "false_alarm" ? (
        <OneLine
          title="Put it back on sale?"
          text={`${s.kind === "safety" ? "The warning goes, and everybody who had our email hears that they can drink it. " : ""}Their money or their new bag comes all the same, because we promised it. The shop counts its bags again.`}
          label="How do we know?"
          button="Put it back on sale"
          send={(because) => askApi(reopenOurStop, { params: { id: s.id }, body: { because } })}
          onClose={() => setDoing(null)}
        />
      ) : null}
    </Row>
  );
}

function OneLine({
  title,
  text,
  label,
  button,
  send,
  onClose,
}: {
  readonly title: string;
  readonly text: string;
  readonly label: string;
  readonly button: string;
  readonly send: (line: string) => Promise<unknown>;
  readonly onClose: () => void;
}) {
  const router = useRouter();
  const [line, setLine] = useState("");
  const { busy, wrong, setWrong, run } = useCall();
  const save = () => {
    if (line.trim().length < 3) return setWrong("Write one line.");
    void run(async () => {
      await send(line);
      onClose();
      router.refresh();
    });
  };
  return (
    <Sheet title={title} onClose={onClose}>
      <Stack gap={20}>
        <P>{text}</P>
        <Field label={label} maxLength={500} value={line} onChange={(e) => setLine(e.target.value)} />
        <Wrong>{wrong}</Wrong>
        <Row gap={10} wrap>
          <Button busy={busy} onClick={save}>
            {button}
          </Button>
          <Button look="second" onClick={onClose}>
            Cancel
          </Button>
        </Row>
      </Stack>
    </Sheet>
  );
}

const Side = ({ stop: s }: { readonly stop: OurStop }) => (
  <Stack gap={16}>
    {s.toldAt ? null : (
      <Panel>
        <Stack gap={8}>
          <SmallTitle as="h2">Do not wait</SmallTitle>
          <Muted as="p" size={16}>
            For the photo, the answer of the roastery, or office hours. A bag back on sale tomorrow costs
            nothing. A second person finding it does.
          </Muted>
        </Stack>
      </Panel>
    )}
    <Panel>
      <Stack gap={8}>
        <SmallTitle as="h2">Keep for later</SmallTitle>
        <Facts
          rows={[
            ["Coffee", `${s.coffee}, all of ${w.day(s.roastedOn, s.today)}`],
            ["Bags sold here", String(s.bags)],
            s.toldAt !== null && [
              "They chose",
              [
                s.chose.newBag > 0 ? w.count(s.chose.newBag, "new bag") : null,
                s.chose.refund > 0 ? `${s.chose.refund} money back` : null,
                s.chose.settled > 0 ? `${s.chose.settled} had it before` : null,
                s.chose.open > 0 ? `${s.chose.open} not yet` : null,
              ]
                .filter(Boolean)
                .join(", ") || "Nobody has a bag",
            ],
            s.refundCents > 0 && ["Refunds", `${w.usd(s.refundCents)}, the roastery pays`],
            s.closed !== null && ["Cause", s.closed.cause],
          ]}
        />
        <Muted size={14}>
          <Inline to={paths.admin(`roasteries/${s.shop.slug}`)}>{s.shop.name}</Inline>
          {s.shop.owner ? `, ${s.shop.owner}` : ""}
          {s.shop.phone ? (
            <>
              ,{" "}
              <a className="link" href={`tel:${s.shop.phone}`}>
                {w.phoneNumber(s.shop.phone)}
              </a>
            </>
          ) : null}
        </Muted>
      </Stack>
    </Panel>
  </Stack>
);
