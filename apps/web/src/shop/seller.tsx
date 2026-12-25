import type { CoffeePage } from "@hereabouts/contracts";
import { Muted, Stack, TextLink } from "@hereabouts/ui";
import * as w from "@hereabouts/words";

/** Who sells it, as the law wants it on the page, and the way to say that something is wrong. */
export function Seller({
  seller,
  name,
  concern,
}: {
  readonly seller: CoffeePage["seller"];
  readonly name: string;
  readonly concern: string;
}) {
  return (
    <Stack gap={2}>
      <Muted size={14}>
        Sold by{" "}
        {[seller.legalName ?? name, seller.address, seller.phone && w.phoneNumber(seller.phone)]
          .filter(Boolean)
          .join(", ")}
      </Muted>
      <div>
        <TextLink to={concern} size={14}>
          Report a concern about this roastery
        </TextLink>
      </div>
    </Stack>
  );
}
