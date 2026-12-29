import type { Order } from "@eightblocks/contracts";
import { ButtonLink, IconButton, Muted, P, Stack, ToolTitle } from "@eightblocks/ui";
import { paths } from "../paths";
import { Qr } from "../shop/qr";

/** "Show my code" (Web 3.6). The name is usually enough. */
export function PickupCode({ order: o, site }: { readonly order: Order; readonly site: string }) {
  if (!o.pickup) return null;
  const link = `${site}${paths.shop(o.shop.slug, `orders/${o.number}`)}?code=${o.pickup.code}`;
  return (
    <main id="main" className="code-page">
      <div className="row" style={{ justifyContent: "flex-end" }}>
        <IconButton icon="x" label="Close" to={paths.order(o.number)} />
      </div>
      <div className="code-page__middle">
        <Stack gap={4}>
          <Muted size={16}>{o.shop.name}</Muted>
          <ToolTitle>{o.pickup.name}</ToolTitle>
          <P size={16}>
            <strong>{o.isTest ? "A test order" : "Paid"}</strong>. {o.number}
          </P>
        </Stack>
        <Qr text={link} label="The same code for the shop’s camera" />
        <Stack gap={4}>
          <Muted size={14}>Pickup code</Muted>
          <span className="code-page__code">{o.pickup.code}</span>
        </Stack>
        <P size={15} style={{ maxWidth: 300 }}>
          Your name is usually enough. Show this if they ask.
        </P>
      </div>
      <ButtonLink look="second" full to={paths.order(o.number, "friend")}>
        A friend picks it up
      </ButtonLink>
    </main>
  );
}
