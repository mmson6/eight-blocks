import type { ListingNow, OurListingPage } from "@eightblocks/contracts";
import {
  ButtonLink,
  Facts,
  Inline,
  Muted,
  Note,
  Panel,
  SmallTitle,
  Split,
  Stack,
  Text,
} from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { paths } from "../../paths";
import { PlaceMap } from "../../shop/map";
import { ListingAsks } from "./asks";
import { inFields } from "./fields";
import { ListingForm } from "./form";
import { listingPath } from "./path";
import { ListingContacts, ListingPhotos, TakeDown } from "./side";
import { Visited } from "./visited";

/** Web 10.10 */
export function ListingPage({ page: p }: { readonly page: OurListingPage }) {
  const canEdit = p.state.is === "draft" || p.state.is === "ours";
  return (
    <Split width={340} gap={[32, 40]} side={<Side page={p} />}>
      <Stack gap={[24, 28]}>
        {p.state.is === "down" && p.state.at ? (
          <Note
            kind="look"
            title={`Taken down ${w.latelyInText(p.state.at, p.timeZone, p.today)}`}
            live={false}
          >
            {w.withDot(w.sentence(p.state.because.trim()))}{" "}
            {p.state.by === "owner" ? "" : `By ${p.state.by.split("@")[0]}. `}Nobody sees it, and it is not
            brought in again.
          </Note>
        ) : null}
        <ListingAsks page={p} />
        {canEdit ? (
          <ListingForm
            // Whatever came in from outside, a change that was decided for example, starts the fields anew.
            key={JSON.stringify([p.facts, p.checked])}
            slug={p.slug}
            start={inFields(p.facts)}
            areas={p.areas}
            isDraft={p.state.is === "draft"}
            next={p.next}
          />
        ) : (
          <FactsOnly page={p} />
        )}
        <TakeDown page={p} />
      </Stack>
    </Split>
  );
}

/** "Checked Apr 2, by us" */
const SUB: w.Says<ListingNow, [OurListingPage], string> = {
  down: () => "Taken down",
  draft: () => "Not public yet. Compare it with their website, and it is.",
  theirs: ({ takesOrders }) =>
    takesOrders ? "Takes orders" : "They have their page, and do not take orders",
  ours: (_, { checked }) =>
    checked ? `Checked ${w.checkedWhen(checked, w.monthDay)}` : "Nobody has looked at it yet",
};
export const listingSub = (p: OurListingPage): string => w.say(SUB, p.state, p);

const FactsOnly = ({ page: { facts: f, shop } }: { readonly page: OurListingPage }) => (
  <Stack gap={14}>
    {shop ? (
      <Text>
        The owner says what stands here. You see their shop under{" "}
        <Inline to={paths.admin(`roasteries/${shop.slug}`)}>Roasteries</Inline>.
      </Text>
    ) : null}
    <Facts
      rows={[
        ["Name", f.name],
        f.street !== null && ["Address", `${f.street}, ${f.town ?? ""}, ${f.region} ${f.postalCode ?? ""}`],
        f.phone !== null && ["Phone", w.phoneNumber(f.phone)],
        f.website !== null && ["Website", f.website.replace(/^https?:\/\//, "")],
        f.hours.length > 0 && ["Hours", w.openingHours(f.hours).join("; ")],
        f.contactEmail !== null && ["Their public email", f.contactEmail],
        f.sourceNote !== null && ["Where we read it", f.sourceNote],
        f.ourNote !== null && ["A note for us", f.ourNote],
      ]}
    />
  </Stack>
);

const Side = ({ page: p }: { readonly page: OurListingPage }) => (
  <Stack gap={16}>
    {p.at ? (
      <PlaceMap
        pins={[{ id: p.slug, at: p.at, name: p.facts.name, label: w.shortShop(p.facts.name) }]}
        label={`Where ${p.facts.name} is`}
        className="map--side"
      />
    ) : (
      <Muted size={14}>No point on the map yet. It comes with the street and the ZIP code.</Muted>
    )}
    <Visited page={p} />
    <ListingPhotos page={p} />
    <Panel>
      <Stack gap={4}>
        <SmallTitle as="h2">People</SmallTitle>
        <Facts
          rows={[
            ["Want to hear when they sell", String(p.asked)],
            ...p.toldBy.map((t): [string, string] => ["Told us about it", `${t.person}, ${t.email}`]),
          ]}
        />
      </Stack>
    </Panel>
    <ListingContacts page={p} />
    <Stack gap={10}>
      {p.facts.website ? (
        <a className="btn btn--second btn--full" href={p.facts.website} target="_blank" rel="noopener">
          Open their website
        </a>
      ) : null}
      {p.state.is === "draft" || p.state.is === "down" ? null : (
        <ButtonLink look="second" full to={paths.roaster(p.market, p.slug)}>
          See the page
        </ButtonLink>
      )}
      {p.state.is === "ours" ? (
        <ButtonLink look="second" full to={paths.admin(`activity/${p.slug}`)}>
          Draft an email to them
        </ButtonLink>
      ) : null}
      {p.next ? (
        <ButtonLink look="quiet" full to={listingPath(p.next)}>
          The next one to check
        </ButtonLink>
      ) : null}
    </Stack>
  </Stack>
);
