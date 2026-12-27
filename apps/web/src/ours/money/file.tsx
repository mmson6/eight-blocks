"use client";

import { Button, Icon, Muted, Select, Sheet, Stack } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useState } from "react";
import { paths } from "../../paths";

/** "Export for the accountant": every line of one month, with debit and credit (Web 10.15). */
export function MoneyFile({ months }: { readonly months: readonly string[] }) {
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState(months[0] ?? "");
  return (
    <>
      <Button look="second" small onClick={() => setOpen(true)}>
        <Icon name="down" size={18} />
        Export for the accountant
      </Button>
      {open ? (
        <Sheet title="Export for the accountant" onClose={() => setOpen(false)}>
          <Stack gap={18}>
            <Select
              label="Month"
              value={month}
              onChange={(e) => setMonth(e.target.value)}
              options={months.map((m) => ({ value: m, label: w.monthName(`${m}-01`, "0001-01-01") }))}
            />
            <Muted size={15}>
              Every line of the books with its account, debit and credit. It opens in Excel, Numbers and
              Sheets.
            </Muted>
            <div>
              <a
                className="btn btn--full-phone"
                href={`${paths.admin("money")}/csv?month=${month}`}
                onClick={() => setOpen(false)}
              >
                <Icon name="down" size={18} />
                Download the file
              </a>
            </div>
          </Stack>
        </Sheet>
      ) : null}
    </>
  );
}
