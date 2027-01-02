import { getRoast, setExtra } from "@eightblocks/contracts";
import { ask } from "@eightblocks/phone/api/ask";
import { renew } from "@eightblocks/phone/api/query";
import { usePress } from "@eightblocks/phone/api/use-press";
import { Button } from "@eightblocks/phone/kit/button";
import { Wrong } from "@eightblocks/phone/kit/field";
import { Loaded } from "@eightblocks/phone/kit/loaded";
import { Row, Rows } from "@eightblocks/phone/kit/rows";
import { say } from "@eightblocks/phone/kit/say";
import { On, T } from "@eightblocks/phone/kit/text";
import { fieldOf } from "@eightblocks/phone/look/colors";
import * as w from "@eightblocks/words";
import { View } from "react-native";
import { useLeave } from "../kit/beside";
import { Pane } from "../kit/pane";
import { Tick, Tile } from "../kit/parts";
import { BigName } from "../orders/names";
import { paths } from "../paths";
import { useShop } from "../shop/shop";
import { useRoast } from "./day";
import { batchesNow, inPounds, lbOf, type Part, shareOut, shortOf } from "./plan";

const WHO: Readonly<Record<Part["who"], (bags: number) => string>> = {
  here: (n) => `${w.count(n, "bag")} for people here`,
  business: () => "Bags for cafés",
  website: (n) => `${w.count(n, "bag")} for your website`,
  wholesale: () => "Bags for your other cafés",
  shelf: (n) => `${w.count(n, "bag")} for your shelf`,
};

/** Less came out than the plan says: who gets it anyway, and who has to wait (4.18). */
export function ShortPage({
  on = "next",
  coffee: id = "",
}: {
  readonly on?: string;
  readonly coffee?: string;
}) {
  const { shop } = useShop();
  const { of, plan } = useRoast(on);
  const { busy, wrong, run } = usePress();
  const c = plan?.coffees.find((x) => x.id === id);
  const short = c ? shortOf(c) : null;
  const leave = useLeave(paths.roast);
  if (!plan || !c || !short)
    return (
      <Pane title={c ? `There is enough ${w.shortCoffee(c.name)}.` : "What came out"} home={paths.roast}>
        <Loaded of={of} needs="The roast plan">
          {() => <T tone="soft">Everybody gets their bags.</T>}
        </Loaded>
      </Pane>
    );
  const parts = shareOut(c, short.outGrams);
  const shelf = parts.find((p) => p.who === "shelf");
  const website = parts.find((p) => p.who === "website");
  const others = parts.find((p) => p.who === "wholesale");
  const people = parts.find((p) => p.who === "here");
  const waits = people ? people.getsGrams < people.wantsGrams : false;
  const like = () =>
    run(async () => {
      await ask(setExtra, {
        params: { shop, id: plan.id },
        body: {
          product: c.id,
          website: Math.round(website?.getsGrams ?? 0),
          wholesale: Math.round(others?.getsGrams ?? 0),
          shelf: Math.round(shelf?.getsGrams ?? 0),
        },
      });
      await renew(getRoast);
      say("The plan says it like this now.");
      leave();
    });
  const name = w.shortCoffee(c.name);
  const missing = lbOf(short.missingGrams);
  const more = batchesNow(c).of + 1;
  return (
    <Pane
      field={fieldOf(c.look.color)}
      home={paths.roast}
      gap={14}
      tall
      footer={
        <>
          {waits ? null : (
            <Button kind="dark" large busy={busy} onPress={like}>
              Pack it like this
            </Button>
          )}
          <Button kind={waits ? "dark" : "pale"} large to={paths.weigh(plan.on, c.id, more)}>
            Roast one more batch
          </Button>
        </>
      }
    >
      <BigName most={0.66}>
        {`${name} is ${missing < 1 ? `${Math.max(1, Math.round(missing * 16))} oz` : `${missing.toFixed(1)} lb`} short.`}
      </BigName>
      <T k="body" tone="soft">
        {`${inPounds(short.outGrams)} came out, and the plan says ${inPounds(c.grams)}.${shelf ? " Your own shelf gives up its bags first." : ""}`}
      </T>
      <Wrong>{wrong}</Wrong>
      <On field={null}>
        <View style={{ maxWidth: 640 }}>
          <Rows inset={62}>
            {parts.map((p) => {
              const bags = (grams: number) => Math.max(0, Math.round(grams / Math.max(1, c.stepGrams)));
              const [gets, wants] = [bags(p.getsGrams), bags(p.wantsGrams)];
              const isAll = p.getsGrams >= p.wantsGrams;
              return (
                <Row
                  key={p.who}
                  strong
                  title={
                    isAll
                      ? WHO[p.who](p.who === "here" ? c.bags : wants)
                      : p.who === "shelf"
                        ? `Your shelf gets ${w.count(gets, "bag")}, not ${wants}`
                        : p.who === "here"
                          ? "Not enough for everybody here"
                          : p.who === "website"
                            ? `${WHO.website(gets)}, not ${wants}`
                            : `${p.who === "business" ? "Cafés get" : "Your other cafés get"} ${inPounds(p.getsGrams)}, not ${inPounds(p.wantsGrams)}`
                  }
                  sub={
                    isAll
                      ? p.who === "here"
                        ? "Nobody has to wait"
                        : "It fits, too"
                      : p.who === "shelf"
                        ? `${w.sentence(w.count(wants - gets, "ready bag"))} less to sell`
                        : p.who === "here"
                          ? "Roast one more batch, or say in “Everything is roasted” who waits"
                          : "Tell them, or roast one more batch"
                  }
                  end={inPounds(p.getsGrams)}
                  picture={isAll ? <Tick on size={34} /> : <Tile icon="minus" shade="amber" />}
                />
              );
            })}
          </Rows>
        </View>
      </On>
    </Pane>
  );
}
