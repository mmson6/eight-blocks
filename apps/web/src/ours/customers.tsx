"use client";

import type { FoundCustomers } from "@eightblocks/contracts";
import { Field, Line, Lines, Muted, Stack } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useTyped } from "../browser/use-typed";
import { paths } from "../paths";

export const FindCustomer = ({ q }: { readonly q: string }) => {
  const { typed, setTyped } = useTyped(q, (words) => paths.admin("customers", { q: words || undefined }));
  return (
    <Field
      label="Find a customer"
      type="search"
      placeholder="Name, email or order"
      value={typed}
      onChange={(e) => setTyped(e.target.value)}
    />
  );
};

/** Everybody who bought, with an account or without one. */
export const CustomerList = ({ q, found }: { readonly q: string; readonly found: FoundCustomers }) => (
  <Stack gap={24}>
    <div style={{ maxWidth: 480 }}>
      <FindCustomer q={q} />
    </div>
    {found.people.length === 0 ? (
      <Muted as="p" size={16}>
        {q
          ? "Nobody found. Try only the first name, or the number on the receipt."
          : "Nobody has bought yet."}
      </Muted>
    ) : (
      <Lines label="Customers">
        {found.people.map((p) => (
          <Line
            key={p.id}
            title={p.name || p.email}
            sub={[
              p.name ? p.email : null,
              w.count(p.orders, "order"),
              p.lastOn ? `last on ${w.monthDay(p.lastOn, found.today)}` : null,
              p.hasAccount ? null : "no account",
            ]
              .filter(Boolean)
              .join(", ")}
            to={paths.admin(`customers/${p.id}`)}
          />
        ))}
      </Lines>
    )}
  </Stack>
);
