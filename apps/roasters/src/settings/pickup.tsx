import { getPlace, type Place, savePlace } from "@eightblocks/contracts";
import { ask } from "@eightblocks/phone/api/ask";
import { know, renew, useAsk } from "@eightblocks/phone/api/query";
import { useAtOnce } from "@eightblocks/phone/api/use-at-once";
import { usePress } from "@eightblocks/phone/api/use-press";
import { Button } from "@eightblocks/phone/kit/button";
import { Field, Fields, Wrong } from "@eightblocks/phone/kit/field";
import { Loaded } from "@eightblocks/phone/kit/loaded";
import { Switch } from "@eightblocks/phone/kit/pick";
import { Row, Rows } from "@eightblocks/phone/kit/rows";
import { say } from "@eightblocks/phone/kit/say";
import { T } from "@eightblocks/phone/kit/text";
import { useTyped } from "@eightblocks/phone/platform/typed";
import * as w from "@eightblocks/words";
import { Pane } from "../kit/pane";
import { Hint, Tile } from "../kit/parts";
import { paths } from "../paths";
import { printPlaceSign } from "../print/sign";
import { askPulse } from "../shop/pulse";
import { useShop } from "../shop/shop";

/** When people pick up, where they go, and how somebody knows whose bag it is (8.4). */
export function PickupPage() {
  const { shop } = useShop();
  const of = useAsk(getPlace, { params: { shop } }, { keep: true, fresh: 30 });
  const { busy, wrong, run } = usePress();
  const [note, setNote] = useTyped<string | null>("pickup", null);
  const was = of.data?.note ?? "";
  const isNew = note !== null && note.trim() !== was;
  const save = () =>
    run(async () => {
      await ask(savePlace, { params: { shop }, body: { note: note?.trim() || null } });
      await renew(getPlace);
      setNote(null);
      say("Saved. Your page has it now.");
    });
  return (
    <Pane
      title="Pickup"
      home={paths.shop}
      gap={14}
      right={
        isNew ? (
          <Button small narrow busy={busy} onPress={() => void save()}>
            Save
          </Button>
        ) : undefined
      }
    >
      <Loaded of={of} needs="Your hours">
        {(p) =>
          p.pickup ? (
            <>
              <Hours hours={p.hours} />
              <Fields>
                <Field
                  name="What people see before they come"
                  value={note ?? was}
                  onChange={setNote}
                  placeholder="At the end of the bar. No need to stand in line."
                  maxLength={300}
                  named
                  tall={70}
                />
              </Fields>
              <Wrong>{wrong}</Wrong>
              <Rules place={p} />
              <Where place={p} />
            </>
          ) : (
            <>
              <T k="body" tone="soft">
                You do not offer pickup. All orders leave by mail.
              </T>
              <Button kind="soft" to={paths.web("/pickup")}>
                Offer pickup
              </Button>
            </>
          )
        }
      </Loaded>
    </Pane>
  );
}

function Hours({ hours }: { readonly hours: Place["hours"] }) {
  return (
    <Rows>
      {w.hourGroups(hours).map((g) => (
        <Row key={g.name} title={g.name} end={g.says} to={paths.hours(g.days.join(","))} />
      ))}
    </Rows>
  );
}

/** Two switches that count at once. */
function Rules({ place: p }: { readonly place: Place }) {
  const { shop } = useShop();
  const { wrong, save } = useAtOnce();
  const change = (some: Partial<Pick<Place, "ringsHere" | "proof">>) => {
    know(getPlace, { params: { shop } }, { ...p, ...some });
    save(
      async () => {
        await ask(savePlace, { params: { shop }, body: some });
        void askPulse(shop);
      },
      () => void renew(getPlace),
    );
  };
  return (
    <>
      <Rows inset={62}>
        <Row
          title="“I am here” rings"
          sub="On the tablet at the counter, or on the phones of your team"
          picture={<Tile icon="people" />}
          control={
            <Switch
              label="“I am here” rings"
              on={p.ringsHere}
              onChange={(ringsHere) => change({ ringsHere })}
            />
          }
        />
        <Row
          title="Ask for the code each time"
          sub="Otherwise the name is enough"
          picture={<Tile icon="qr" />}
          control={
            <Switch
              label="Ask for the code each time"
              on={p.proof === "code"}
              onChange={(yes) => change({ proof: yes ? "code" : "name" })}
            />
          }
        />
      </Rows>
      <Wrong>{wrong}</Wrong>
    </>
  );
}

function Where({ place: p }: { readonly place: Place }) {
  const { work } = useShop();
  return (
    <>
      <Rows inset={62}>
        <Row
          title="Print a sign for this place"
          sub={`“Eight Blocks pickup. ${p.proof === "code" ? "Show us your code" : "Say your first name"}”`}
          picture={<Tile icon="printer" />}
          onPress={() =>
            void printPlaceSign({
              shop: w.shortShop(work.name),
              asksForCode: p.proof === "code",
              rings: p.ringsHere,
            })
          }
        />
        <Row
          title={p.street ?? "Your address"}
          sub="We check a new address first"
          picture={<Tile icon="pin" />}
          to={paths.web("/pickup")}
        />
      </Rows>
      {p.addressWaits ? (
        <Hint icon="clock">{`${p.addressWaits} waits for our look. In the first week we check a new address, so nobody can send your customers somewhere else.`}</Hint>
      ) : null}
    </>
  );
}
