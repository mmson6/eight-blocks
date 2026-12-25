import type { Order } from "@hereabouts/contracts";
import { IconButton, Muted, P, Stack, ToolTitle } from "@hereabouts/ui";
import { encode } from "uqr";
import { paths } from "../paths";
import { SendToFriend } from "./act";

/** The code as a drawing. The shop's phone reads it with its camera and opens this order there. */
function Qr({ text }: { readonly text: string }) {
  const { data, size } = encode(text, { ecc: "M", border: 0 });
  const cells = data.flatMap((row, y) => row.flatMap((on, x) => (on ? [`M${x} ${y}h1v1h-1z`] : [])));
  return (
    <svg
      viewBox={`-2 -2 ${size + 4} ${size + 4}`}
      width={220}
      height={220}
      role="img"
      aria-label="The same code for the shop’s camera"
      shapeRendering="crispEdges"
    >
      <rect x={-2} y={-2} width={size + 4} height={size + 4} fill="#fff" />
      <path d={cells.join("")} fill="#1E2226" />
    </svg>
  );
}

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
        </Stack>
        <Qr text={link} />
        <Stack gap={4}>
          <Muted size={14}>Pickup code</Muted>
          <span className="code-page__code">{o.pickup.code}</span>
        </Stack>
        <P size={15} style={{ maxWidth: 300 }}>
          Your name is usually enough. Show this if they ask, or send it to a friend who is picking up for
          you.
        </P>
      </div>
      <SendToFriend order={o} />
    </main>
  );
}
