"use client";

import { type AnswerOf, addOwnCustomers, chooseLinkName, type getLinks } from "@eightblocks/contracts";
import {
  Button,
  Field,
  Icon,
  Lined,
  Muted,
  Panel,
  Row,
  Sheet,
  SmallTitle,
  Split,
  Stack,
  Text,
  TextArea,
  Title,
} from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { flushSync } from "react-dom";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";
import { Qr } from "../shop/qr";
import { CopyButton } from "./copy-button";

type Links = AnswerOf<typeof getLinks>;
type Paper = "card" | "code" | "sticker";

/** What a phone opens: the page of the shop, and we know that it came from the shop's own card. */
const codeFor = (site: string, name: string): string => `${site}/${name}?qr`;

/** The card for the counter, the short address, and the customers they had before (Web 8.9). */
export function LinksPage({
  shop,
  name,
  site,
  links,
}: {
  readonly shop: string;
  readonly name: string;
  readonly site: string;
  readonly links: Links;
}) {
  const [paper, setPaper] = useState<Paper>("card");
  const [adding, setAdding] = useState(false);
  const print = (what: Paper) => {
    flushSync(() => setPaper(what));
    window.print();
  };
  const plain = site.replace(/^https?:\/\//, "");
  const { linkName } = links;
  return (
    <Stack gap={[28, 36]}>
      <Panel>
        <Stack gap={4}>
          <SmallTitle as="h2">People who order through these are yours</SmallTitle>
          <Text as="p" size={16}>
            0% commission on them, on every order, for good. You only pay the card fee.
          </Text>
        </Stack>
      </Panel>
      {linkName === null ? (
        <ChooseName shop={shop} plain={plain} suggestion={links.suggestion ?? ""} />
      ) : (
        <Split
          width={360}
          gap={[32, 40]}
          side={
            <Stack gap={16}>
              <Title>Links</Title>
              <Lined>
                <Stack gap={10}>
                  <Text strong>For Instagram and email</Text>
                  <Muted as="p" className="t--break">
                    {plain}/{linkName}
                  </Muted>
                  <div>
                    <CopyButton text={`${site}/${linkName}`} />
                  </div>
                </Stack>
              </Lined>
              <Lined>
                <Stack gap={10}>
                  <Text strong>Customers you already have</Text>
                  <Muted as="p" size={14}>
                    Add their emails and they count as yours here too. We never email them.
                  </Muted>
                  <div>
                    <Button look="second" small onClick={() => setAdding(true)}>
                      <Icon name="up" size={18} />
                      Add a list
                    </Button>
                  </div>
                </Stack>
              </Lined>
              <Panel>
                <dl className="facts">
                  <div>
                    <dt>Came through your card or link</dt>
                    <dd className="num">{links.scans}</dd>
                  </div>
                  <div>
                    <dt>Orders from your own customers</dt>
                    <dd className="num">{links.orders}</dd>
                  </div>
                  <div>
                    <dt>Signed up for roast days</dt>
                    <dd className="num">{links.followers}</dd>
                  </div>
                  {links.ownCustomers > 0 ? (
                    <div>
                      <dt>On your list</dt>
                      <dd className="num">{links.ownCustomers}</dd>
                    </div>
                  ) : null}
                </dl>
              </Panel>
            </Stack>
          }
        >
          <Stack gap={16}>
            <Title>Counter card</Title>
            <CounterCard
              name={name}
              text={codeFor(site, linkName)}
              paper={paper}
              plain={`${plain}/${linkName}`}
            />
            <Row gap={10} wrap>
              <Button full="phone" onClick={() => print("card")}>
                <Icon name="print" size={18} />
                Print the card, letter size
              </Button>
              <Button look="second" full="phone" onClick={() => print("code")}>
                Just the QR code
              </Button>
              <Button look="second" full="phone" onClick={() => print("sticker")}>
                Bag stickers
              </Button>
            </Row>
          </Stack>
        </Split>
      )}
      {adding ? <OwnCustomers shop={shop} onClose={() => setAdding(false)} /> : null}
    </Stack>
  );
}

/** On the screen the card. On paper what the button said. */
function CounterCard({
  name,
  text,
  paper,
  plain,
}: {
  readonly name: string;
  readonly text: string;
  readonly paper: Paper;
  readonly plain: string;
}) {
  const label = `A code that opens the page of ${name}`;
  return (
    <>
      <style>{"@page { size: letter; margin: 0.5in; }"}</style>
      <div className={`counter-card on-paper--${paper}`}>
        <div className="counter-card__sheet">
          <Qr text={text} label={label} size={190} />
          <div>
            <p className="counter-card__title">Order your next bag here</p>
            <p>Pay on your phone. Give your name at the counter.</p>
            <p className="counter-card__small">{name} on Eight Blocks</p>
          </div>
        </div>
        <div className="only-code" aria-hidden="true">
          <Qr text={text} label={label} size={480} />
        </div>
        <div className="only-stickers" aria-hidden="true">
          {Array.from({ length: 12 }, (_, i) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: twelve times the same
            <span key={i}>
              <Qr text={text} label={label} size={96} />
              <span>
                <strong>Liked it? Order the next bag.</strong>
                <small>{plain}</small>
              </span>
            </span>
          ))}
        </div>
      </div>
    </>
  );
}

/** Once and for good, because it is printed. */
function ChooseName({
  shop,
  plain,
  suggestion,
}: {
  readonly shop: string;
  readonly plain: string;
  readonly suggestion: string;
}) {
  const router = useRouter();
  const [name, setName] = useState(suggestion);
  const { busy, wrong, setWrong, run } = useCall();
  const clean = name
    .toLowerCase()
    .normalize("NFD")
    .replace(/[^a-z0-9]/g, "");
  const save = () => {
    if (clean.length < 3 || clean.length > 30) return setWrong("Between 3 and 30 letters or digits, please.");
    void run(
      async () => {
        await askApi(chooseLinkName, { params: { shop }, body: { name: clean } });
        router.refresh();
      },
      (error) =>
        error.details.why === "taken"
          ? "Another shop has this one already."
          : error.details.why === "ours"
            ? "We need this word ourselves. Please choose another one."
            : null,
    );
  };
  return (
    <Stack gap={18} className="narrow-tool">
      <Title>Choose your short address</Title>
      <Muted as="p" size={16}>
        It stands on your counter card, your bags and your Instagram. Because it is printed, it stays the same
        for good, also when you change your name.
      </Muted>
      <Field
        label="Your short address"
        value={name}
        maxLength={30}
        autoCapitalize="none"
        spellCheck={false}
        onChange={(e) => {
          setName(e.target.value);
          setWrong("");
        }}
        help={`${plain}/${clean || "yourname"}`}
      />
      <Wrong>{wrong}</Wrong>
      <div>
        <Button busy={busy} onClick={save}>
          Take {clean ? `“${clean}”` : "it"} for good
        </Button>
      </div>
    </Stack>
  );
}

/** Pasted or from a file. Only the emails are read out of it. */
function OwnCustomers({ shop, onClose }: { readonly shop: string; readonly onClose: () => void }) {
  const router = useRouter();
  const [text, setText] = useState("");
  const [done, setDone] = useState<AnswerOf<typeof addOwnCustomers> | null>(null);
  const { busy, wrong, setWrong, run } = useCall();
  const found = (text.match(/[^\s,;<>"]+@[^\s,;<>"]+\.[a-z]{2,}/gi) ?? []).length;
  const add = () => {
    if (found === 0) return setWrong("We see no email address in it.");
    void run(async () => {
      setDone(await askApi(addOwnCustomers, { params: { shop }, body: { text } }));
      router.refresh();
    });
  };
  return (
    <Sheet title="Customers you already have" onClose={onClose}>
      {done ? (
        <Stack gap={18}>
          <Text as="p" size={17} role="status">
            {done.added > 0
              ? `${w.sentence(w.count(done.added, "customer"))} added. Their orders here cost you no commission.`
              : "They were all here already."}
          </Text>
          {done.known > 0 && done.added > 0 ? (
            <Muted as="p">
              {w.count(done.known, "address", "addresses")} {done.known === 1 ? "was" : "were"} known before.
              Whoever we brought to you first stays as it was.
            </Muted>
          ) : null}
          {done.unreadable > 0 ? (
            <Muted as="p">
              {w.sentence(w.count(done.unreadable, "line"))} had no email address, so nobody was added for{" "}
              {done.unreadable === 1 ? "it" : "them"}.
            </Muted>
          ) : null}
          <Button full onClick={onClose}>
            Done
          </Button>
        </Stack>
      ) : (
        <Stack gap={18}>
          <Muted as="p" size={16}>
            Paste a list, or choose the customer file of your shop system. We take only the emails out of it,
            to know them when they order. We never write to them, and nobody else ever sees the list.
          </Muted>
          <TextArea
            label="Emails"
            rows={6}
            value={text}
            placeholder={"dana@example.com\nlee@example.com"}
            onChange={(e) => {
              setText(e.target.value);
              setWrong("");
            }}
          />
          <label className="btn btn--second btn--small" style={{ alignSelf: "flex-start" }}>
            <Icon name="up" size={18} />
            Choose a file
            <input
              type="file"
              accept=".csv,.txt,text/csv,text/plain"
              className="sr-only"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file && file.size > 2_000_000) setWrong("This file is over 2 MB. Take a part of it.");
                else void file?.text().then(setText);
                e.target.value = "";
              }}
            />
          </label>
          <Wrong>{wrong}</Wrong>
          <Button full busy={busy} onClick={add}>
            {found > 0 ? `Add ${w.count(found, "customer")}` : "Add them"}
          </Button>
        </Stack>
      )}
    </Sheet>
  );
}
