import type { Order } from "@eightblocks/contracts";
import { Crumbs, P, Stack, Text, ToolTitle } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import type { ReactNode } from "react";
import { paths } from "../paths";

/** The beginning of every page about one order: which order, a title, a sentence. */
export const Top = ({
  small,
  title,
  children,
}: {
  readonly small?: ReactNode;
  readonly title: ReactNode;
  readonly children?: ReactNode;
}) => (
  <Stack gap={[12, 16]}>
    {small ? (
      <Text as="p" tone="muted" size={[16, 17]}>
        {small}
      </Text>
    ) : null}
    <ToolTitle>{title}</ToolTitle>
    {children ? <P size={[17, 18]}>{children}</P> : null}
  </Stack>
);

/** "Blue Door Roasters, EB-1042-A" */
export const nameOf = (o: Pick<Order, "shop" | "number">): string => `${o.shop.name}, ${o.number}`;

/** The way back. A guest has no list of orders. */
export const OrderCrumbs = ({ order: o, here }: { readonly order: Order; readonly here?: string }) => {
  const name = `${o.shop.name}, ${w.monthDay(w.dayAt(o.placedAt, o.shop.timeZone), o.today)}`;
  return (
    <div className={here ? "" : "on-computer"}>
      <Crumbs
        path={[
          o.isGuest ? { name: "Your order" } : { name: "Orders", to: paths.orders },
          here ? { name, to: paths.order(o.number) } : { name },
          ...(here ? [{ name: here }] : []),
        ]}
      />
    </div>
  );
};
