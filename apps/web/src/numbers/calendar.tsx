"use client";

import { makeCalendar } from "@eightblocks/contracts";
import { Button, ButtonLink, Icon, P, Row, Sheet, Stack, Text } from "@eightblocks/ui";
import { useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";
import { CopyButton } from "../setup/copy-button";

/** The days of the plan in the calendar somebody uses anyway (Web 16.1). It holds dates and names, never an amount. */
export function CalendarButton({ shop }: { readonly shop: string }) {
  const [open, setOpen] = useState(false);
  const [address, setAddress] = useState("");
  const { busy, wrong, run } = useCall();
  const make = () =>
    run(async () => {
      const { token } = await askApi(makeCalendar, { params: { shop } });
      setAddress(`${window.location.origin}/calendar/${token}.ics`);
    });
  return (
    <>
      <Button look="second" small onClick={() => setOpen(true)}>
        Put it in my calendar
      </Button>
      {open ? (
        <Sheet title="Put it in my calendar" onClose={() => setOpen(false)} width={520}>
          <Stack gap={18}>
            <P>
              Your calendar then shows when to order green, when taxes are due, and your events. It looks for
              new dates by itself. No amounts are in it, so nobody who sees your calendar sees your numbers.
            </P>
            {address ? (
              <>
                <span className="address" data-testid="calendar-address">
                  {address}
                </span>
                <Row gap={10} wrap>
                  <ButtonLink outside to={address.replace(/^https?:/, "webcal:")}>
                    Open in my calendar
                  </ButtonLink>
                  <CopyButton text={address}>Copy the address</CopyButton>
                </Row>
                <Text tone="muted" size={15}>
                  In Google Calendar choose “Other calendars”, then “From URL”, and paste the address. Whoever
                  has it sees the dates, so keep it to yourself. A new address ends this one.
                </Text>
              </>
            ) : (
              <Row gap={10} wrap>
                <Button busy={busy} onClick={() => void make()}>
                  <Icon name="cal" size={18} />
                  Make an address
                </Button>
              </Row>
            )}
            <Wrong>{wrong}</Wrong>
          </Stack>
        </Sheet>
      ) : null}
    </>
  );
}
