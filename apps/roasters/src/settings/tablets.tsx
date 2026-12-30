import {
  type DevicePlace,
  letItRing,
  listShopDevices,
  type ShopDevice,
  setShopDevice,
  signOutDevice,
  type WhenHere,
} from "@eightblocks/contracts";
import { ask } from "@eightblocks/phone/api/ask";
import { renew, useAsk } from "@eightblocks/phone/api/query";
import { usePress } from "@eightblocks/phone/api/use-press";
import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { Wrong } from "@eightblocks/phone/kit/field";
import { Icon } from "@eightblocks/phone/kit/icon";
import { Loaded } from "@eightblocks/phone/kit/loaded";
import { Press } from "@eightblocks/phone/kit/press";
import { Round } from "@eightblocks/phone/kit/round";
import { CARD_ROUND, Row } from "@eightblocks/phone/kit/rows";
import { say } from "@eightblocks/phone/kit/say";
import { T } from "@eightblocks/phone/kit/text";
import { Unfold } from "@eightblocks/phone/kit/unfold";
import { useLook } from "@eightblocks/phone/look/look";
import { byOs } from "@eightblocks/phone/look/os";
import * as w from "@eightblocks/words";
import { useState } from "react";
import { View } from "react-native";
import { Pane } from "../kit/pane";
import { Choice, Dot, Hint, Tile } from "../kit/parts";
import { useShape } from "../kit/shape";
import { paths } from "../paths";
import { useShop } from "../shop/shop";

/** What belongs to the shop and not to a person (8.10). */
export function TabletsPage() {
  const { shop, leads } = useShop();
  const isPhone = useShape() === "phone";
  const of = useAsk(listShopDevices, { params: { shop } }, { keep: true, fresh: 10, every: 30, when: leads });
  const [open, setOpen] = useState<string | null>(null);
  if (!leads)
    return (
      <Pane title="Tablets" home={paths.shop}>
        <T k="body" tone="soft">
          An owner or a manager adds a tablet for the shop, and signs it out.
        </T>
      </Pane>
    );
  const all = of.data?.devices ?? [];
  const shown = open ?? (all.length === 1 ? all[0]?.id : null);
  return (
    <Pane
      title="Tablets"
      home={paths.shop}
      gap={14}
      onRefresh={() => of.refetch()}
      right={
        isPhone ? (
          <Round icon="plus" label="Add a tablet" to={paths.addTablet} />
        ) : (
          <Button small narrow icon="plus" to={paths.addTablet}>
            Add a tablet
          </Button>
        )
      }
      {...(isPhone
        ? {
            footer: (
              <Button large icon="plus" to={paths.addTablet}>
                Add a tablet
              </Button>
            ),
          }
        : {})}
    >
      <T k="body" tone="soft">
        They belong to the shop, not to a person. They work as staff, and stay when somebody leaves. A phone
        can be one, too.
      </T>
      <Loaded of={of} needs="The tablets of the shop">
        {({ devices, now }) =>
          devices.length === 0 ? (
            <Hint icon="tablet">None yet. An iPad from 2017 is enough.</Hint>
          ) : (
            <>
              {devices.map((d) => (
                <Device
                  key={d.id}
                  device={d}
                  now={now}
                  isOpen={shown === d.id}
                  onPress={() => setOpen(shown === d.id ? "none" : d.id)}
                />
              ))}
              <Hint icon="bell">
                If the tablet at the counter is silent while you are open, the phones ring, and the owner and
                the managers get a notice.
              </Hint>
            </>
          )
        }
      </Loaded>
    </Pane>
  );
}

const JUST_NOW = 2 * 60_000;
const LOW = 20;
/** "iPad, charging. Heard from it a minute ago" */
export function howItIs(d: ShopDevice, now: string, timeZone: string, today: string): string {
  const power = d.isCharging
    ? "charging"
    : d.battery === null
      ? null
      : `${d.battery}% battery${d.battery <= LOW ? ", please charge it" : ""}`;
  const seen = !d.seenAt
    ? "Not heard from it yet"
    : Date.parse(now) - Date.parse(d.seenAt) < JUST_NOW
      ? "Heard from it a minute ago"
      : `Silent since ${w.dayAndTime(d.seenAt, timeZone, today)}`;
  return `${[d.model, power].filter(Boolean).join(", ")}. ${seen}`;
}
/** Why nobody would hear it. null: it is fine. */
function troubleOf(d: ShopDevice, now: string, timeZone: string): string | null {
  if (w.isSilent(d, now)) return "We do not reach it. Is it on, and does it have Wi-Fi?";
  if (d.canRing === false) return "Its sound is too low to hear a ring.";
  if (d.soundGoesTo) return `Its sound goes to “${d.soundGoesTo}”, and not to its own speaker.`;
  if (d.quietUntil && d.quietUntil > now) return `Quiet until ${w.time(d.quietUntil, timeZone)}.`;
  return null;
}

function Device({
  device: d,
  now,
  isOpen,
  onPress,
}: {
  readonly device: ShopDevice;
  readonly now: string;
  readonly isOpen: boolean;
  readonly onPress: () => void;
}) {
  const { shop, work } = useShop();
  const { c } = useLook();
  const { busy, wrong, run } = usePress();
  const [part, setPart] = useState<"place" | "here" | "out" | null>(null);
  const params = { shop, id: d.id };
  const trouble = troubleOf(d, now, work.timeZone);
  const set = (body: { readonly place?: DevicePlace; readonly whenHere?: WhenHere }) =>
    run(async () => {
      await ask(setShopDevice, { params, body });
      await renew(listShopDevices);
      setPart(null);
    });
  const turn = (which: typeof part) => () => setPart(part === which ? null : which);
  return (
    <View style={{ backgroundColor: c.card, borderRadius: CARD_ROUND, overflow: "hidden" }}>
      <Press feel="row" onPress={onPress} hint={isOpen ? "Closes it" : "Opens what it does"}>
        <Box row gap={14} p={16}>
          <Tile icon={d.kind === "phone" ? "phone" : "tablet"} shade={trouble ? "amber" : "blue"} size={46} />
          <Box flex gap={1}>
            <T k="card">{d.name}</T>
            <T k="small" tone="soft">
              {howItIs(d, now, work.timeZone, work.today)}
            </T>
          </Box>
          {trouble ? <Icon name="warning" size={20} color={c.onAmber} /> : <Dot color={c.green} size={12} />}
        </Box>
      </Press>
      {isOpen ? (
        <Box gap={10} px={12} pb={12}>
          {trouble ? (
            <T k="small" color={c.onAmber} style={{ paddingHorizontal: 6 }}>
              {trouble}
            </T>
          ) : null}
          <View style={{ backgroundColor: byOs(c.fill, c.page), borderRadius: 20, overflow: "hidden" }}>
            <Unfold
              title="Where it is"
              end={d.place ? w.DEVICE_PLACES[d.place] : "Not said yet"}
              isOpen={part === "place"}
              onPress={turn("place")}
              flush
            >
              {(Object.keys(w.DEVICE_PLACES) as DevicePlace[]).map((place) => (
                <Row
                  key={place}
                  title={w.DEVICE_PLACES[place]}
                  unmarked
                  picture={<Choice on={d.place === place} />}
                  on={d.place === place}
                  busy={busy}
                  onPress={() => void set({ place })}
                />
              ))}
            </Unfold>
            <Unfold
              title="When somebody is here"
              end={w.WHEN_HERE[d.whenHere]}
              isOpen={part === "here"}
              onPress={turn("here")}
              flush
            >
              {(Object.keys(w.WHEN_HERE) as WhenHere[]).map((whenHere) => (
                <Row
                  key={whenHere}
                  title={w.WHEN_HERE[whenHere]}
                  unmarked
                  picture={<Choice on={d.whenHere === whenHere} />}
                  on={d.whenHere === whenHere}
                  busy={busy}
                  onPress={() => void set({ whenHere })}
                />
              ))}
            </Unfold>
            <Row
              title="Let it ring now"
              busy={busy}
              onPress={() =>
                void run(async () => {
                  await ask(letItRing, { params });
                  say("It rings within ten seconds. Do you hear it?");
                })
              }
            />
            {part === "out" ? (
              <Box gap={10} p={14}>
                <T k="small" tone="soft">
                  It forgets every name on it, and has to be added again.
                </T>
                <Box row gap={8}>
                  <Button
                    kind="danger"
                    small
                    flex
                    busy={busy}
                    onPress={() =>
                      void run(async () => {
                        await ask(signOutDevice, { params });
                        await renew(listShopDevices);
                        say(`${d.name} is signed out.`);
                      })
                    }
                  >
                    Yes, sign it out
                  </Button>
                  <Button kind="soft" small flex onPress={() => setPart(null)}>
                    No
                  </Button>
                </Box>
              </Box>
            ) : (
              <Row title="Sign it out" tone="danger" onPress={turn("out")} />
            )}
          </View>
          <Wrong>{wrong}</Wrong>
        </Box>
      ) : null}
    </View>
  );
}
