"use client";

import { type OurShopPage, ringAtShop } from "@eightblocks/contracts";
import { Button, Line, Lines, Muted, Stack, Text, Title } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useState } from "react";
import { askApi } from "../../browser/api";
import { useCall, Wrong } from "../../browser/use-call";

type Device = OurShopPage["devices"][number];
const PLACE = {
  counter: "at the counter",
  roaster: "beside the roaster",
  packing: "at the packing table",
  all: "for everything",
} as const;

/** Why one of them does not ring, in the words that we need when somebody calls. */
const troubles = (d: Device, now: string, timeZone: string): string[] =>
  [
    w.isSilent(d, now) ? "off, or without internet" : null,
    d.canRing === false ? "too quiet, or without leave to make a sound" : null,
    d.soundGoesTo ? `its sound goes to “${d.soundGoesTo}”` : null,
    d.whenHere === "nothing" || d.whenHere === "show" ? "set to stay quiet" : null,
    // It stays written down after that hour.
    d.quietUntil && d.quietUntil > now ? `quiet until ${w.time(d.quietUntil, timeZone)}` : null,
    d.battery !== null && d.battery <= 20 && !d.isCharging ? `${d.battery}% battery` : null,
  ].filter((x) => x !== null);

/** The tablets and phones of a shop (Web 10.8). Somebody calls and says that it does not ring: here is why, and a button that lets it ring. */
export function ShopDevices({
  slug,
  devices,
  now,
  timeZone,
  today,
}: {
  readonly slug: string;
  readonly devices: readonly Device[];
  readonly now: string;
  readonly timeZone: string;
  readonly today: string;
}) {
  return (
    <Stack gap={10} as="section">
      <Title>Its tablets and phones</Title>
      {devices.length === 0 ? (
        <Muted as="p">None. “I am here” rings on the phones of the team, or on Today in a browser.</Muted>
      ) : (
        <Lines label="Its tablets and phones" className="rows--lined">
          {devices.map((d) => {
            const bad = troubles(d, now, timeZone);
            return (
              <Line
                key={d.id}
                title={`${d.name}, ${d.model}`}
                sub={[
                  d.place ? w.sentence(PLACE[d.place]) : "Nobody has said where it is",
                  d.seenAt ? `heard from ${w.latelyInText(d.seenAt, timeZone, today)}` : "never heard from",
                  d.version ? `version ${d.version}` : null,
                  bad.length > 0 ? `It may not ring: ${w.list(bad)}` : null,
                ]
                  .filter((x) => x !== null)
                  .map(w.sentence)
                  .join(". ")}
              >
                <Ring slug={slug} id={d.id} name={d.name} />
              </Line>
            );
          })}
        </Lines>
      )}
    </Stack>
  );
}

function Ring({ slug, id, name }: { readonly slug: string; readonly id: string; readonly name: string }) {
  const [asked, setAsked] = useState(false);
  const { busy, wrong, run } = useCall();
  return (
    <>
      {asked ? (
        <Text role="status" size={15}>
          It rings in ten seconds
        </Text>
      ) : (
        <Button
          look="second"
          small
          busy={busy}
          aria-label={`Let it ring, ${name}`}
          onClick={() =>
            run(async () => {
              await askApi(ringAtShop, { params: { slug, id } });
              setAsked(true);
            })
          }
        >
          Let it ring
        </Button>
      )}
      <Wrong>{wrong}</Wrong>
    </>
  );
}
