import type { RoasterPage } from "@eightblocks/contracts";
import { fileAt } from "@eightblocks/phone/api/site";
import { Loaded } from "@eightblocks/phone/kit/loaded";
import { Page } from "@eightblocks/phone/kit/page";
import { Photo } from "@eightblocks/phone/kit/photo";
import { Row, Rows } from "@eightblocks/phone/kit/rows";
import { T } from "@eightblocks/phone/kit/text";
import { byOs } from "@eightblocks/phone/look/os";
import { now } from "@eightblocks/phone/platform/now";
import * as w from "@eightblocks/words";
import { useLocalSearchParams } from "expo-router";
import { Linking } from "react-native";
import { paths } from "../paths";
import { useRoaster } from "./use-roaster";

/** Everything that somebody wants to know once (App 3.34): their story, hours, shipping, who sells. */
export function AboutRoasterScreen() {
  const { shop = "" } = useLocalSearchParams<{ shop: string }>();
  const page = useRoaster(shop);
  return (
    <Page title={page.data?.name ?? " "} home={paths.roaster(shop)} onRefresh={page.refetch}>
      <Loaded of={page}>{(r) => <Facts roaster={r} />}</Loaded>
    </Page>
  );
}

const shippingSays = (r: RoasterPage): string =>
  !r.ships
    ? "Pickup only"
    : [
        r.shippingCents === null ? "Yes" : r.shippingCents === 0 ? "Free" : w.usd(r.shippingCents),
        r.freeShippingFromCents ? `free over ${w.price(r.freeShippingFromCents)}` : null,
      ]
        .filter(Boolean)
        .join(", ");

function Facts({ roaster: r }: { readonly roaster: RoasterPage }) {
  const photo = r.photos[1] ?? r.photos[0];
  const otherDays = w.singleDayLines(r.otherDays, w.dayAt(now(), r.timeZone));
  return (
    <>
      {photo ? (
        <Photo
          source={{ uri: fileAt(photo.url) }}
          style={{ width: "100%", height: 190, borderRadius: byOs(28, 24) }}
          alt={photo.alt ?? ""}
        />
      ) : null}
      {r.story ? (
        <T k="body" tone="soft">
          {r.story}
        </T>
      ) : null}
      <Rows>
        {r.week.length > 0 ? <Row title="Open" sub={w.openingHours(r.week).join("\n")} /> : null}
        {otherDays.length > 0 ? <Row title="Other hours" sub={otherDays.join("\n")} /> : null}
        {r.closedDays.length > 0 ? (
          <Row
            title="Closed"
            sub={r.closedDays
              .map((d) => (d.from === d.until ? w.day(d.from) : w.days(d.from, d.until)))
              .join(", ")}
          />
        ) : null}
        {r.street ? (
          <Row title={r.street} sub={r.pickupNote ?? r.town ?? undefined} to={paths.directions(r.slug)} />
        ) : null}
        <Row title="Shipping" end={shippingSays(r)} />
        {r.phone ? (
          <Row
            title="Phone"
            end={w.phoneNumber(r.phone)}
            onPress={() => void Linking.openURL(`tel:${r.phone}`)}
          />
        ) : null}
        {r.website ? (
          <Row title="Their website" leaves onPress={() => void Linking.openURL(r.website ?? "")} />
        ) : null}
        {r.instagram ? (
          <Row
            title="Instagram"
            end={`@${r.instagram.replace(/^@/, "")}`}
            leaves
            onPress={() =>
              void Linking.openURL(`https://www.instagram.com/${r.instagram?.replace(/^@/, "")}`)
            }
          />
        ) : null}
      </Rows>
      <Rows>
        <Row
          title="Sold by"
          sub={[
            r.seller.legalName ?? r.name,
            r.seller.address,
            r.seller.phone ? w.phoneNumber(r.seller.phone) : null,
          ]
            .filter(Boolean)
            .join(", ")}
        />
        <Row title="Report a concern" to={paths.concern({ shop: r.slug, name: r.name })} />
      </Rows>
    </>
  );
}
