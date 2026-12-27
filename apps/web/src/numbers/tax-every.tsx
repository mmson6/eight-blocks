"use client";

import { saveNumbersSetting } from "@eightblocks/contracts";
import { Button, Choices, P, Row, Sheet, Stack } from "@eightblocks/ui";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";
import { FILES, type FilesEvery } from "./tax-lines";

/** The state says how often a shop files. It stands on the letter with the tax number (Web 17.5). */
export function TaxEvery({ shop, every }: { readonly shop: string; readonly every: FilesEvery }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [now, setNow] = useState<FilesEvery>(every);
  const { busy, wrong, run } = useCall();
  return (
    <>
      <Button look="second" small onClick={() => setOpen(true)}>
        Change how often
      </Button>
      {open ? (
        <Sheet title="How often do you file?" onClose={() => setOpen(false)} width={480}>
          <Stack gap={18}>
            <P>It stands on the letter that came with your sales tax number, and on the state’s website.</P>
            <Choices
              name="every"
              legend="How often"
              hideLegend
              value={now}
              onChange={setNow}
              options={(Object.keys(FILES) as FilesEvery[]).map((e) => ({ value: e, title: FILES[e] }))}
            />
            <Wrong>{wrong}</Wrong>
            <Row>
              <Button
                busy={busy}
                onClick={() =>
                  void run(async () => {
                    await askApi(saveNumbersSetting, { params: { shop }, body: { salesTaxEvery: now } });
                    setOpen(false);
                    router.refresh();
                  })
                }
              >
                Save
              </Button>
            </Row>
          </Stack>
        </Sheet>
      ) : null}
    </>
  );
}
