import type { Order } from "@eightblocks/contracts";
import { Box } from "@eightblocks/phone/kit/box";
import { Button } from "@eightblocks/phone/kit/button";
import { Thumb } from "@eightblocks/phone/kit/coffee";
import { Field, Fields, Wrong } from "@eightblocks/phone/kit/field";
import { useBack } from "@eightblocks/phone/kit/go";
import { Loaded } from "@eightblocks/phone/kit/loaded";
import { Page } from "@eightblocks/phone/kit/page";
import { Row, Rows } from "@eightblocks/phone/kit/rows";
import { T } from "@eightblocks/phone/kit/text";
import { useMe } from "@eightblocks/phone/me/me";
import * as w from "@eightblocks/words";
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { paths } from "../paths";
import { RoastDaysRow } from "../roaster/roast-days";
import { useTasteAnswer } from "./again";
import { useOrder } from "./use-order";

/** "Kept" (App 5.29): what somebody wants to remember about a coffee they like. */
export function KeptScreen() {
  const { number = "", item } = useLocalSearchParams<{ number: string; item?: string }>();
  const page = useOrder(number);
  const about = page.data?.items.find((i) => i.id === item) ?? page.data?.items[0];
  if (!page.data || !about)
    return (
      <Page leave="close" home={paths.order(number)}>
        <Loaded of={page}>{() => null}</Loaded>
      </Page>
    );
  return <Kept order={page.data} item={about} />;
}

function Kept({ order: o, item }: { readonly order: Order; readonly item: Order["items"][number] }) {
  const me = useMe();
  const back = useBack(paths.order(o.number));
  const [note, setNote] = useState("");
  const { busy, wrong, save } = useTasteAnswer({ order: o, item });
  const typed = note.trim();
  const done = async () => {
    if (!typed || (await save({ again: true, note: typed }))) back();
  };
  return (
    <Page
      title="Kept"
      sub="Only you see this"
      leave="close"
      home={paths.order(o.number)}
      footer={
        <>
          <Wrong>{wrong}</Wrong>
          <Button onPress={() => void done()} busy={busy}>
            {typed ? "Save" : "Done"}
          </Button>
        </>
      }
    >
      <Box row gap={14}>
        <Thumb look={item.look} size={56} />
        <Box flex>
          <T k="row" w={600}>
            {w.shortCoffee(item.name)}
          </T>
          <T k="small" tone="link" w={600}>
            Would buy again
          </T>
        </Box>
      </Box>
      <Fields>
        <Field
          name="A note for yourself"
          value={note}
          onChange={setNote}
          placeholder="A note for yourself"
          maxLength={500}
          tall
        />
      </Fields>
      {me ? (
        <Rows>
          <RoastDaysRow shop={o.shop} />
          {o.gift || !item.slug ? null : (
            <Row
              icon="repeat"
              sign="brown"
              title="Send it regularly"
              to={paths.startRegular(o.shop.slug, item.slug)}
            />
          )}
        </Rows>
      ) : null}
      <T k="note" tone="soft">
        {`${w.shortShop(o.shop.name)} sees how many people would buy it again, never who.`}
      </T>
    </Page>
  );
}
