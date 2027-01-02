import { howItWorks, type ShopStatus } from "@eightblocks/contracts";
import { useAsk } from "@eightblocks/phone/api/query";
import { Box } from "@eightblocks/phone/kit/box";
import { StillComing, TroubleCard } from "@eightblocks/phone/kit/loaded";
import { Page } from "@eightblocks/phone/kit/page";
import { Card, Row, Rows } from "@eightblocks/phone/kit/rows";
import { T } from "@eightblocks/phone/kit/text";
import * as w from "@eightblocks/words";
import { useLocalSearchParams } from "expo-router";
import { Linking } from "react-native";
import { paths } from "../paths";
import { usePromises } from "./use-promises";

/** App 8.29. */
export function LegalScreen() {
  return (
    <Page title="Terms and policies" home={paths.settings}>
      <Rows>
        {w.POLICIES.map((p) => (
          <Row key={p.id} title={p.title} to={paths.policy(p.id)} />
        ))}
        <Row title="Open-source parts" to={paths.licenses()} />
      </Rows>
    </Page>
  );
}

/** One of our policies, in the same words as on the website (App 8.28 and 8.30). */
export function PolicyScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { status, promises, market } = usePromises();
  const ships = useAsk(
    howItWorks,
    { query: { market } },
    { when: id === "shipping-and-pickup" && Boolean(market) },
  );
  const policy = w.POLICIES.find((p) => p.id === id);
  if (!policy)
    return (
      <Page home={paths.legal}>
        <TroubleCard trouble="gone" again={() => undefined} />
      </Page>
    );
  const s = status.data;
  const title = policy.id === "privacy" ? "Privacy policy" : policy.title;
  const isWaiting = !s || !promises || (policy.id === "shipping-and-pickup" && !ships.data);
  return (
    <Page
      title={title}
      sub={s ? `Applies from ${w.monthDayYear(s.terms.since ?? w.POLICIES_FROM)}` : undefined}
      home={paths.legal}
    >
      {isWaiting ? (
        <StillComing of={policy.id === "shipping-and-pickup" ? [status, ships] : [status]} />
      ) : (
        <>
          {s.terms.coming ? <Coming coming={s.terms.coming} /> : null}
          {policy.id === "refunds" ? (
            <Refunds promises={promises} />
          ) : policy.id === "terms" ? (
            <Parts parts={w.terms(promises)} />
          ) : policy.id === "privacy" ? (
            <Parts parts={w.PRIVACY} />
          ) : (
            <Parts parts={w.shippingAndPickup(promises, ships.data?.shipsTo ?? [])} />
          )}
          {policy.id === "terms" || policy.id === "privacy" ? <WhoWeAre company={s.company} /> : null}
        </>
      )}
    </Page>
  );
}

function Coming({ coming }: { readonly coming: NonNullable<ShopStatus["terms"]["coming"]> }) {
  return (
    <Card gap={6}>
      <T k="h3">{`Something changes on ${w.monthDayYear(coming.on)}`}</T>
      {coming.changes.map((c) => (
        <T key={c} tone="soft">
          {c}
        </T>
      ))}
    </Card>
  );
}

function Refunds({ promises }: { readonly promises: w.Promises }) {
  return (
    <>
      <T k="body" tone="soft">
        {w.REFUNDS_FIRST}
      </T>
      <Rows>
        {w.refunds(promises).map(([what, get]) => (
          <Row key={what} title={what} sub={get} />
        ))}
      </Rows>
      <T k="body" tone="soft">
        {w.refundsLast(promises)}
      </T>
    </>
  );
}

const Parts = ({ parts }: { readonly parts: readonly w.PolicyPart[] }) => (
  <Box gap={24}>
    {parts.map((part) => (
      <Box key={part.title} gap={8}>
        <T k="h2" accessibilityRole="header">
          {part.title}
        </T>
        {part.text.map((t) => (
          <T key={t} k="body" tone="soft" selectable>
            {t}
          </T>
        ))}
        {part.rows ? (
          <Rows>
            {part.rows.map(([what, rest]) => (
              <Row key={what} title={what} sub={rest} />
            ))}
          </Rows>
        ) : null}
      </Box>
    ))}
  </Box>
);

/** Whom to write to. The law wants it on both pages, and people want it, too. */
function WhoWeAre({ company }: { readonly company: ShopStatus["company"] }) {
  return (
    <Box gap={12}>
      <T k="h2" accessibilityRole="header">
        Who we are
      </T>
      <T k="body" tone="soft" selectable>
        {`${company.address}.`}
      </T>
      <Rows>
        <Row icon="talk" sign="green" title="Write to us" sub="A person answers" to={paths.contact()} />
        <Row
          icon="phone"
          sign="gray"
          title={w.phoneNumber(company.phone)}
          leaves
          onPress={() => void Linking.openURL(`tel:${company.phone}`)}
        />
      </Rows>
    </Box>
  );
}
