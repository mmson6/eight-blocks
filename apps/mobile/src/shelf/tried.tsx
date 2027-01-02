import { type CoffeeLook, listNotes } from "@eightblocks/contracts";
import { useAsk } from "@eightblocks/phone/api/query";
import { Button } from "@eightblocks/phone/kit/button";
import { Thumb } from "@eightblocks/phone/kit/coffee";
import { Loaded, TroubleCard } from "@eightblocks/phone/kit/loaded";
import { Page } from "@eightblocks/phone/kit/page";
import { Card, Row, Rows } from "@eightblocks/phone/kit/rows";
import { T } from "@eightblocks/phone/kit/text";
import { useMe } from "@eightblocks/phone/me/me";
import * as w from "@eightblocks/words";
import type { Href } from "expo-router";
import { paths } from "../paths";
import { useShelf } from "./use-shelf";
import type { Shelf } from "./words";

interface Line {
  readonly key: string;
  readonly name: string;
  readonly shop: string;
  readonly look: CoffeeLook;
  readonly again: boolean | null;
  readonly says: string;
  readonly to: Href;
}

const GROUPS = [
  ["What do you say?", null],
  ["Again", true],
  ["Not for me", false],
] as const;

/** Every coffee somebody has had, by what they think of it (App 6.16): from here, and from anywhere else. */
export function TriedScreen() {
  const me = useMe();
  const page = useAsk(listNotes, {}, { keep: true, when: Boolean(me) });
  const { data: shelf } = useShelf();
  const byHand = onceEach(shelf?.byHand ?? []);
  const here = page.data?.coffees ?? [];
  const lines: readonly Line[] = [
    ...here.map((n) => ({
      key: n.coffeeId,
      name: n.name,
      shop: n.shop,
      look: n.look,
      again: n.opinion?.again ?? null,
      says: n.note ?? (w.insteadOfANote(n) || (n.opinion?.again ? "Would buy again" : n.shop)),
      to: paths.noteOn(n.number, n.item),
    })),
    ...byHand.map((b) => ({
      key: b.id,
      name: b.name,
      shop: b.roaster,
      look: b.look,
      again: b.again,
      says: b.note ?? (b.again ? "Would buy again" : b.roaster),
      to: paths.noteOnBag(b.id),
    })),
  ];
  const elsewhere = new Set(
    byHand.map((b) => b.roaster).filter((shop) => !here.some((n) => n.shop === shop)),
  );
  return (
    <Page
      title="Tried"
      home={paths.shelf}
      sub={
        page.data && lines.length > 0
          ? w.triedSay({
              coffees: lines.length,
              shops: page.data.shops + elsewhere.size,
              shopsHere: elsewhere.size > 0 ? 0 : page.data.shopsHere,
            })
          : undefined
      }
      onRefresh={me ? page.refetch : undefined}
    >
      {me === null ? (
        <TroubleCard trouble="sign_in" again={() => undefined} />
      ) : (
        <Loaded of={page}>
          {() =>
            lines.length === 0 ? (
              <Card gap={14}>
                <T k="heroSmall">Nothing yet.</T>
                <T k="body" tone="soft">
                  What you buy stands here once you have it, and you can write down what you think of it.
                </T>
                <Button to={paths.shop}>See coffee near you</Button>
              </Card>
            ) : (
              <>
                {GROUPS.map(([title, again]) => (
                  <Rows key={title} title={title} inset={80}>
                    {lines
                      .filter((l) => l.again === again)
                      .map((l) => (
                        <Row
                          key={l.key}
                          strong
                          picture={<Thumb look={l.look} />}
                          title={w.shortCoffee(l.name)}
                          sub={l.says}
                          to={l.to}
                        />
                      ))}
                  </Rows>
                ))}
                <T k="note" tone="soft" style={{ paddingHorizontal: 16 }}>
                  Only you see your notes.
                </T>
              </>
            )
          }
        </Loaded>
      )}
    </Page>
  );
}

/** Two bags of the same coffee are one that somebody has tried. The newest one with an answer stands for it. */
function onceEach(bags: Shelf["byHand"]): Shelf["byHand"] {
  const names = new Map<string, Shelf["byHand"][number]>();
  for (const b of bags) {
    const name = `${b.name}, ${b.roaster}`;
    const there = names.get(name);
    if (!there || (there.again === null && b.again !== null)) names.set(name, b);
  }
  return [...names.values()];
}
