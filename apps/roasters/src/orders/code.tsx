import { type CodeFound, lookAtCode } from "@eightblocks/contracts";
import { ApiError, ask } from "@eightblocks/phone/api/ask";
import { usePress } from "@eightblocks/phone/api/use-press";
import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { Wrong } from "@eightblocks/phone/kit/field";
import { useGoInstead } from "@eightblocks/phone/kit/go";
import { Page } from "@eightblocks/phone/kit/page";
import { Row, Rows } from "@eightblocks/phone/kit/rows";
import { T } from "@eightblocks/phone/kit/text";
import { useLook } from "@eightblocks/phone/look/look";
import { byOs } from "@eightblocks/phone/look/os";
import { feel } from "@eightblocks/phone/platform/feel";
import * as w from "@eightblocks/words";
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { Linking, View } from "react-native";
import { Pane } from "../kit/pane";
import { Hint, Keys, Num, Tile } from "../kit/parts";
import { paths } from "../paths";
import { useShop } from "../shop/shop";
import { useWork } from "../today/work";
import { withTheirOthers } from "./people";

const LENGTH = 4;

/**
 * Whose bag a code is about. Without a signal nobody can say it, except for the picture: that one names the order. `asked`: these orders wait for
 * their code, so they come first.
 */
export function useCode(asked: readonly string[] = []) {
  const { shop } = useShop();
  const { pickups, toSetAside } = useWork();
  const instead = useGoInstead();
  const press = usePress();
  const here = [...pickups, ...toSetAside];
  /** Whoever has two bags on this shelf takes both, and nobody has to think of the other one. */
  const show = (number: string, code: string, proof: "code" | "qr") => {
    const all = withTheirOthers(here, number);
    instead(all.length > 1 ? paths.bothShown(all, code, proof) : paths.orderShown(number, code, proof));
  };
  const look = (code: string, number: string | null, proof: "code" | "qr") =>
    press.run(async () => {
      let found: readonly CodeFound[];
      try {
        found = (await ask(lookAtCode, { params: { shop }, body: { code, ...(number ? { number } : {}) } }))
          .found;
      } catch (error) {
        // All that wait for one code are the bags of one person.
        const only = number ?? asked.find((n) => here.some((l) => l.number === n));
        if (!only || !here.some((l) => l.number === only)) throw error;
        if (!(error instanceof ApiError) || error.status !== 0) throw error;
        return show(only, code, proof);
      }
      const theirs = found.flatMap((f) => (f.state === "here" && f.number ? [f.number] : []));
      const first = theirs.find((n) => asked.includes(n)) ?? theirs[0];
      // Two people may have the same four numbers. Then somebody has to ask for the name.
      if (first && (asked.includes(first) || theirs.every((n) => withTheirOthers(here, first).includes(n)))) {
        feel.done();
        return show(first, code, proof);
      }
      feel.no();
      instead(paths.notHere(code, number ?? undefined));
    });
  return { ...press, look };
}

/** The four boxes, and the keys below them. `asked`: the orders that wait for their code. */
export function CodeKeys({
  asked = [],
  h = 70,
}: {
  readonly asked?: readonly string[];
  readonly h?: number;
}) {
  const { c } = useLook();
  const [typed, setTyped] = useState("");
  const { busy, wrong, look, clear } = useCode(asked);
  const onKey = (key: string) => {
    if (busy) return;
    clear();
    const next = key === "back" ? typed.slice(0, -1) : `${typed}${key}`.slice(0, LENGTH);
    feel.tick();
    setTyped(next);
    if (next.length < LENGTH || key === "back") return;
    void look(next, null, "code").then(() => setTyped(""));
  };
  return (
    <Box gap={18}>
      <Box
        row
        gap={12}
        spread="center"
        accessible
        role="status"
        aria-label={`${typed.length} of ${LENGTH} numbers typed`}
      >
        {Array.from({ length: LENGTH }, (_, i) => i).map((i) => (
          <Box
            key={i}
            w={72}
            h={h + 14}
            round={byOs(20, 16)}
            bg={c.card}
            at="center"
            spread="center"
            style={i === typed.length ? { boxShadow: `inset 0px 0px 0px 2.5px ${c.blue}` } : {}}
          >
            <Num size={46}>{typed[i] ?? ""}</Num>
          </Box>
        ))}
      </Box>
      <Wrong>{wrong}</Wrong>
      <Keys whole onKey={onKey} h={h} />
    </Box>
  );
}

/** The four numbers from their phone, email or message (3.7). `number`: this shop asks for the code each time, and it is about these orders. */
export function CodePage() {
  const { number = "", why } = useLocalSearchParams<{ number?: string; why?: "off" | "beside" }>();
  const numbers = number.split(",").filter(Boolean);
  return (
    <Page
      title="Pickup code"
      sub="Four numbers, from their phone, email or message."
      leave="close"
      home={paths.orders}
      gap={20}
      tall
    >
      <View style={{ width: "100%", maxWidth: 440, alignSelf: "center" }}>
        <CodeKeys asked={numbers} />
      </View>
      {why ? (
        <Hint
          icon="camera"
          end={
            why === "off" ? (
              <Button kind="soft" small narrow onPress={() => void Linking.openSettings()}>
                Settings
              </Button>
            ) : undefined
          }
        >
          {why === "off"
            ? "The camera is off for this app. Turn it on, and their phone is enough."
            : "Beside another app the iPad keeps its camera for itself. As large as the screen, this app can scan."}
        </Hint>
      ) : null}
      <NoCode numbers={numbers} />
    </Page>
  );
}
export function NoCode({ numbers = [] }: { readonly numbers?: readonly string[] }) {
  return (
    <Button kind="soft" to={numbers.length > 0 ? paths.photoId(...numbers) : paths.find}>
      {numbers.length > 0 ? "No code? Check a photo ID" : "No code? Find the name"}
    </Button>
  );
}

const SAYS: Readonly<
  Record<
    CodeFound["state"],
    (f: CodeFound, o: { zone: string; today: string }) => readonly [title: string, sub: string]
  >
> = {
  here: (f) => [`It is for ${f.name}.`, f.coffees],
  waits: (f, o) => [
    "It is not roasted yet.",
    `${f.name} ordered ${f.coffees}. ${f.roastOn ? `It roasts ${w.when(f.roastOn, o.today)}` : "Its roast is still to come"}${f.pickupFrom ? `, and is ready ${w.dayAndTime(f.pickupFrom, o.zone, o.today)}` : ""}.`,
  ],
  elsewhere: (f) => [
    "This bag is not here.",
    `The code is good, and the coffee waits somewhere else: ${f.coffees}, for ${f.name}, at ${f.shop?.name ?? "another roastery"}${f.shop?.town ? ` in ${f.shop.town}` : ""}.`,
  ],
  picked_up: (f, o) => [
    "It was picked up already.",
    `${f.name} had ${f.coffees}${f.at ? `, ${w.deadline(f.at, o.zone, o.today)}` : ""}${f.by ? `, ${w.byWhom(f.by)}` : ""}.`,
  ],
  replaced: (f) => [
    "Another bag comes for this one.",
    `${f.name}’s ${f.coffees} stays here. The four numbers are good for the new bag, too.`,
  ],
  by_mail: (f) => ["It goes by mail.", `${f.name} gets ${f.coffees} in a box, and not here.`],
  cancelled: (f) => ["It was cancelled.", `The money for ${f.name}’s ${f.coffees} went back.`],
  stopped: (f) => [
    "Do not hand this one over.",
    `The batch of ${f.name}’s ${f.coffees} is stopped. ${w.firstName(f.name)} chooses a new bag or the money.`,
  ],
};

/** What a code says when its bag is not for this shelf now (3.8). */
export function NotHerePage({ code = "", number }: { readonly code?: string; readonly number?: string }) {
  const { shop, work } = useShop();
  const [found, setFound] = useState<readonly CodeFound[] | null>(null);
  const { busy, wrong, run } = usePress();
  const [isAsked, setIsAsked] = useState(false);
  if (!isAsked) {
    setIsAsked(true);
    void run(async () => {
      const { found: all } = await ask(lookAtCode, {
        params: { shop },
        body: { code, ...(number ? { number } : {}) },
      });
      setFound(all);
    });
  }
  const [first] = found ?? [];
  const several = (found ?? []).filter((f) => f.state === "here");
  const [title, sub] = first
    ? several.length > 1
      ? [
          "Whose bag is it?",
          `${w.sentence(w.numberWord(several.length))} people have this code. Ask for the name.`,
        ]
      : SAYS[first.state](first, { zone: work.timeZone, today: work.today })
    : found
      ? ["Nobody has this code.", "It was typed wrong. Try it once more, or ask for the name."]
      : ["One moment.", ""];
  return (
    <Pane
      title={title}
      sub={sub}
      home={paths.orders}
      footer={
        <Button icon="scan" large to={paths.scan} busy={busy}>
          Scan again
        </Button>
      }
    >
      <Wrong>{wrong}</Wrong>
      <Rows inset={62}>
        {several.length > 1 ? (
          several.map((f) => (
            <Row
              key={f.number}
              title={f.name}
              sub={f.coffees}
              picture={<Tile icon="orders" />}
              to={paths.orderShown(f.number ?? "", code, "code")}
            />
          ))
        ) : first?.number && first.state !== "elsewhere" ? (
          <Row
            title={`Open ${first.name}’s order`}
            sub={first.number}
            picture={<Tile icon="orders" />}
            to={paths.order(first.number)}
          />
        ) : null}
        <Row title="Type the four numbers" picture={<Tile icon="qr" />} to={paths.code} />
        <Row title="Find the name" picture={<Tile icon="search" />} to={paths.find} />
      </Rows>
      {first?.state === "elsewhere" ? (
        <T tone="soft">Tell them where it is. Their app and our email show the address, too.</T>
      ) : null}
    </Pane>
  );
}
