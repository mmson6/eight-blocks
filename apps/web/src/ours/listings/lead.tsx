"use client";

import { type Fees, noteContact, type OurLead } from "@eightblocks/contracts";
import {
  Button,
  Facts,
  Field,
  Inline,
  Muted,
  Note,
  Panel,
  Row,
  SmallTitle,
  Split,
  Stack,
  TextArea,
} from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { askApi } from "../../browser/api";
import { useCall, Wrong } from "../../browser/use-call";
import { paths } from "../../paths";
import { CopyButton } from "../../setup/copy-button";
import { listingPath } from "./path";

const PRICE = 2200;

/** The first version of an email that one of us sends from their own inbox (Web 10.12). */
export function LeadPage({ lead: l, fees }: { readonly lead: OurLead; readonly fees: Fees }) {
  const router = useRouter();
  const draft = w.salesEmail(l);
  const [to, setTo] = useState(l.email ?? "");
  const [subject, setSubject] = useState(draft.subject);
  const [body, setBody] = useState(draft.body);
  const { busy, wrong, run } = useCall();
  const sent = () =>
    run(async () => {
      await askApi(noteContact, {
        params: { slug: l.slug },
        body: { how: "email", on: l.today, note: subject.trim().slice(0, 500) },
      });
      router.push(paths.admin("activity"));
      router.refresh();
    });
  return (
    <Split
      width={340}
      gap={[28, 40]}
      side={
        <Panel>
          <Stack gap={4}>
            <SmallTitle as="h2">Talking points</SmallTitle>
            <Facts
              rows={w.leadFacts({
                last30: l.last30,
                lastContact: `${w.contactedWhen(l.lastContact, w.monthDay)}${l.lastContact?.note ? `. ${l.lastContact.note}` : ""}`,
                bag: fees.bag,
                priceCents: PRICE,
              })}
            />
            <Inline to={listingPath(l.slug)}>Open the listing</Inline>
          </Stack>
        </Panel>
      }
    >
      {l.saidNo ? (
        <Note kind="bad" title="They do not want emails from us" live={false}>
          They said stop. A call or a visit is still all right, and you note it on{" "}
          <Inline to={listingPath(l.slug)}>their listing</Inline>.
        </Note>
      ) : (
        <Stack gap={18}>
          <Field
            label="To"
            type="email"
            value={to}
            onChange={(e) => setTo(e.target.value)}
            {...(l.email ? {} : { help: "We know no address. Look on their website." })}
          />
          <Field label="Subject" value={subject} onChange={(e) => setSubject(e.target.value)} />
          <TextArea label="Message" rows={14} value={body} onChange={(e) => setBody(e.target.value)} />
          <Row gap={10} wrap>
            <CopyButton text={to}>Copy the address</CopyButton>
            <CopyButton text={subject}>Copy the subject</CopyButton>
            <CopyButton text={body}>Copy the message</CopyButton>
          </Row>
          <Wrong>{wrong}</Wrong>
          <div>
            <Button busy={busy} onClick={() => void sent()}>
              Mark as sent
            </Button>
          </div>
          <Muted size={14}>
            You send it from your own inbox. Eight Blocks does not send sales email. “Mark as sent” writes
            down the day, so nobody hears the same thing twice. Leave the last two lines in: the law wants an
            address and a way to say no.
          </Muted>
        </Stack>
      )}
    </Split>
  );
}
