import type { Order } from "@eightblocks/contracts";
import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { Thumb } from "@eightblocks/phone/kit/coffee";
import { Field, Fields, Wrong } from "@eightblocks/phone/kit/field";
import { Loaded } from "@eightblocks/phone/kit/loaded";
import { Page } from "@eightblocks/phone/kit/page";
import { Photo } from "@eightblocks/phone/kit/photo";
import { Stepper } from "@eightblocks/phone/kit/pick";
import { Row, Rows } from "@eightblocks/phone/kit/rows";
import { T } from "@eightblocks/phone/kit/text";
import { feel } from "@eightblocks/phone/platform/feel";
import { shortCoffee } from "@eightblocks/words";
import { useState } from "react";
import { coffeesOf } from "../orders/words";
import { paths } from "../paths";
import { TooLate } from "./cannot";
import { BAG_KINDS } from "./kinds";
import { useLookAt } from "./look-at";
import { Photos, usePhotos } from "./photos";
import { useReport } from "./use-report";
import { PersonFirst, type Wants, WantsRows, wantsLines, wantsNow } from "./wants";

type Item = Order["items"][number];
const NOTE = {
  wrong: "What did you get?",
  bag: "What does it look like?",
} as const;

/** Everything about the bag or the box: what it is, a photo, how many, and how we fix it (App 5.25). */
export function BagProblem({
  order: o,
  item,
  what,
}: {
  readonly order: Order;
  readonly item: Item;
  readonly what: "wrong" | "bag";
}) {
  const kinds = BAG_KINDS[what].filter((k) => k.kind !== "damaged_box" || o.get === "shipping");
  const [at, setAt] = useState(0);
  const [bags, setBags] = useState(1);
  const [wants, setWants] = useState<Wants | null>(null);
  const [note, setNote] = useState("");
  const chosen = kinds[at] ?? kinds[0];
  const kind = chosen?.kind ?? "wrong_coffee";
  // The box itself is about no coffee.
  const about = kind === "damaged_box" ? undefined : item.id;
  const look = useLookAt(o, kind, about);
  const photos = usePhotos(`${o.number}/${item.id}/${what}`);
  const { busy, wrong, send } = useReport(o);
  const page = look.data;
  if (page && !page.possible && at === 0) return <TooLate order={o} until={page.until} />;
  const lines = page ? wantsLines(o, page, bags) : [];
  const now = wantsNow(lines, wants);
  const isNeeded = page?.photo === "needed" && photos.count === 0;
  return (
    <Page
      title="How should we fix it?"
      home={paths.problem(o.number)}
      footer={
        <>
          <Wrong>{wrong}</Wrong>
          <Button
            busy={busy || photos.isSending}
            off={isNeeded || !page?.possible}
            onPress={() =>
              void send({ kind, item: about ?? null, bags, wants: now, note, photos: photos.ids })
            }
          >
            Send
          </Button>
          {isNeeded ? (
            <T k="note" tone="soft" center>
              One photo is enough. With it we sort it out in the same minute.
            </T>
          ) : null}
        </>
      }
    >
      <Box row gap={12}>
        {photos.first ? (
          <Photo
            source={{ uri: photos.first }}
            style={{ width: 84, height: 84, borderRadius: 20, backgroundColor: "#4A4A48" }}
            alt=""
          />
        ) : (
          <Thumb look={item.look} size={84} />
        )}
        <Box flex>
          <T k="row" w={600}>
            {shortCoffee(item.name)}
          </T>
          <T k="small" tone="soft">
            {`${o.shop.name}, ${o.number}`}
          </T>
        </Box>
      </Box>
      <Rows title="What is it?">
        {kinds.map((k, i) => (
          <Row
            key={k.kind}
            title={k.name}
            on={i === at}
            onPress={() => {
              feel.tick();
              setAt(i);
            }}
          />
        ))}
      </Rows>
      {page?.photo === "no" ? null : (
        <Photos
          number={o.number}
          about={photos.about}
          title={page?.photo === "needed" ? "Add a photo" : "A photo helps"}
          help={chosen?.help}
        />
      )}
      <Loaded of={look}>
        {(p) =>
          p.possible ? (
            <WantsRows lines={lines} value={now} onChange={setWants} />
          ) : (
            <T tone="soft">This does not fit how the order stands. Write to us, and a person looks at it.</T>
          )
        }
      </Loaded>
      {item.quantity > 1 && about ? (
        <Rows>
          <Row
            title="How many bags"
            sub={`You bought ${item.quantity}`}
            control={
              <Stepper value={bags} most={item.quantity} onChange={setBags} what={coffeesOf([item])} />
            }
          />
        </Rows>
      ) : null}
      <Fields>
        <Field
          name="Note"
          value={note}
          onChange={setNote}
          placeholder={kind === "old_date" ? "Which date stands on the bag?" : NOTE[what]}
          maxLength={2000}
          tall
        />
      </Fields>
      {page ? <PersonFirst page={page} order={o} /> : null}
    </Page>
  );
}
