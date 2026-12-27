"use client";

import { buyItAgain, type Note } from "@eightblocks/contracts";
import { Button, Muted, Row, Segments, Sheet, Stack, Text, TextArea, Title } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";
import { paths } from "../paths";
import { CoffeePhoto } from "../shop/picture";

const GROUPS = [
  ["What do you say?", (n: Note) => n.opinion === null],
  ["Would buy again", (n: Note) => n.opinion?.again === true],
  ["Not for me", (n: Note) => n.opinion?.again === false],
] as const;

/** Every coffee they have had, by what they think of it (Web 12.8). */
export function Notes({ coffees }: { readonly coffees: readonly Note[] }) {
  const [open, setOpen] = useState<Note | null>(null);
  return (
    <Stack gap={[32, 44]}>
      {GROUPS.map(([title, belongs]) => {
        const some = coffees.filter(belongs);
        return some.length === 0 ? null : (
          <Stack key={title} gap={12} as="section">
            <Title>{title}</Title>
            <ul className="tried">
              {some.map((n) => (
                <Tried key={n.coffeeId} note={n} onOpen={() => setOpen(n)} />
              ))}
            </ul>
          </Stack>
        );
      })}
      {open ? <NoteSheet note={open} onClose={() => setOpen(null)} /> : null}
    </Stack>
  );
}

function Tried({ note: n, onOpen }: { readonly note: Note; readonly onOpen: () => void }) {
  const says = n.note ?? w.insteadOfANote(n);
  return (
    <li>
      <CoffeePhoto photo={n.photo} name={n.name} className="tried__photo" />
      <Stack gap={0} className="grow">
        <Text strong size={17}>
          {n.page ? (
            <Link href={paths.coffee(n.page.market, n.page.shop, n.page.coffee)}>{n.name}</Link>
          ) : (
            n.name
          )}
        </Text>
        <Muted size={15}>{n.shop}</Muted>
        {says ? <Text size={15}>{says}</Text> : null}
      </Stack>
      <Button look="second" small aria-label={`${n.opinion ? "Edit" : "Say it"}: ${n.name}`} onClick={onOpen}>
        {n.opinion ? "Edit" : "Say it"}
      </Button>
    </li>
  );
}

function NoteSheet({ note: n, onClose }: { readonly note: Note; readonly onClose: () => void }) {
  const router = useRouter();
  const [again, setAgain] = useState<"yes" | "no" | "">(n.opinion ? (n.opinion.again ? "yes" : "no") : "");
  const [note, setNote] = useState(n.note ?? "");
  const { busy, wrong, setWrong, run } = useCall();
  const save = () => {
    if (again === "") return setWrong("Again, or not for you? One tap is enough.");
    void run(async () => {
      await askApi(buyItAgain, {
        params: { number: n.number },
        body: {
          item: n.item,
          again: again === "yes",
          because: again === "no" ? n.because : null,
          note: note.trim(),
        },
      });
      router.refresh();
      onClose();
    });
  };
  return (
    <Sheet title={n.name} onClose={onClose}>
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <Stack gap={18}>
          <Segments
            label="Would you buy it again?"
            value={again}
            onChange={(v) => {
              setAgain(v);
              setWrong("");
            }}
            options={[
              { value: "yes", label: "Would buy again" },
              { value: "no", label: "Not for me" },
            ]}
          />
          <TextArea
            label="Your note"
            rows={3}
            maxLength={500}
            help="Only you see your notes."
            placeholder="Peachy as pour-over. Too light for milk."
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
          <Wrong>{wrong}</Wrong>
          <Row gap={10} wrap>
            <Button type="submit" busy={busy}>
              Save
            </Button>
            <Button look="second" onClick={onClose}>
              Cancel
            </Button>
          </Row>
        </Stack>
      </form>
    </Sheet>
  );
}
