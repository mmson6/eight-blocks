"use client";

import { type OurProblem, stopForReport } from "@eightblocks/contracts";
import { WARNING_DAYS } from "@eightblocks/core/live";
import { Button, Choices, P, Row, Sheet, TextArea } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";
import { paths } from "../paths";

/** One of us does not wait for a second report: the whole roast goes off sale (docs/PROBLEMS.md, part 4). */
export function StopRoast({ problem: p }: { readonly problem: OurProblem }) {
  const [open, setOpen] = useState(false);
  const roast = p.coffee?.roastedOn ? w.day(p.coffee.roastedOn, p.today) : "";
  return (
    <div>
      <Button look="danger" small onClick={() => setOpen(true)}>
        Stop the whole roast of {roast}
      </Button>
      {open ? <StopSheet problem={p} roast={roast} onClose={() => setOpen(false)} /> : null}
    </div>
  );
}

function StopSheet({
  problem: p,
  roast,
  onClose,
}: {
  readonly problem: OurProblem;
  readonly roast: string;
  readonly onClose: () => void;
}) {
  const router = useRouter();
  const [kind, setKind] = useState<"quality" | "safety" | null>(null);
  const [message, setMessage] = useState("");
  const { busy, wrong, setWrong, run } = useCall();
  const send = (event: FormEvent) => {
    event.preventDefault();
    if (!kind) return setWrong("What is wrong with it?");
    if (message.trim().length < 3) return setWrong("Write what people read.");
    void run(async (key) => {
      const { stopId } = await askApi(
        stopForReport,
        { params: { id: p.id }, body: { kind, message } },
        { key },
      );
      router.push(paths.admin(`problems/batch/${stopId}`));
      router.refresh();
    });
  };
  return (
    <Sheet title={`Stop ${p.coffee?.name}, ${roast}`} onClose={onClose}>
      <form onSubmit={send} noValidate className="stack" style={{ gap: 20 }}>
        <P>
          It goes off sale at once, and everybody who has a bag gets an email. They choose a new bag or their
          money, and the roastery pays.
        </P>
        <Choices
          name="kind"
          legend="What is wrong with it"
          value={kind}
          onChange={setKind}
          options={[
            {
              value: "safety",
              title: "Nobody should drink it",
              detail: `Everybody can read the warning, for ${WARNING_DAYS} days`,
            },
            {
              value: "quality",
              title: "It does not taste right",
              detail: "Only the people who bought it hear it",
            },
          ]}
        />
        <TextArea
          label="What the email says"
          rows={4}
          maxLength={1000}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
        />
        <Wrong>{wrong}</Wrong>
        <Row gap={10} wrap>
          <Button type="submit" look="danger" busy={busy}>
            Stop it and tell them
          </Button>
          <Button look="second" onClick={onClose}>
            Cancel
          </Button>
        </Row>
      </form>
    </Sheet>
  );
}
