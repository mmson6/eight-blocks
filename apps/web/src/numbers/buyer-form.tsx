"use client";

import { deleteBuyer, pathOf, saveBuyer, sendNumbersPaper, setBought } from "@eightblocks/contracts";
import { CERTIFICATE_YEARS } from "@eightblocks/core/live";
import { Button, ButtonLink, Choices, Field, Muted, Row, Stack } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { askApi } from "../browser/api";
import { Paper, type SentPaper } from "../browser/paper";
import { useCall, Wrong } from "../browser/use-call";
import type { TaxSheet } from "./tax-lines";
import { centsOf, inField } from "./typed";

type Buyer = TaxSheet["buyers"][number];

/** A café with its certificate, or an office that drinks the coffee itself (Web 17.5). */
export function BuyerForm({
  shop,
  today,
  buyer,
  paperIsHere,
  resaleForm,
  period,
  back,
}: {
  readonly shop: string;
  readonly today: string;
  readonly buyer: Buyer | null;
  /** Whoever pressed "It is here" has answered this already. */
  readonly paperIsHere: boolean;
  readonly resaleForm: string;
  readonly period: { readonly from: string; readonly until: string };
  readonly back: string;
}) {
  const router = useRouter();
  const [name, setName] = useState(buyer?.name ?? "");
  const [email, setEmail] = useState(buyer?.email ?? "");
  const [does, setDoes] = useState<"sells" | "drinks">(buyer && !buyer.sellsItOn ? "drinks" : "sells");
  const [has, setHas] = useState<"have" | "missing">(
    paperIsHere || buyer?.certificate === "have" ? "have" : "missing",
  );
  const [from, setFrom] = useState(buyer?.certificateFrom ?? "");
  const [paper, setPaper] = useState<SentPaper | null>(null);
  const [bought, setBoughtText] = useState(inField(buyer?.bought));
  const [tried, setTried] = useState(false);
  const { busy, wrong, run } = useCall();
  const sells = does === "sells";
  const cents = bought.trim() === "" ? null : centsOf(bought);
  const wrongs = {
    name: name.trim() === "" ? "What are they called?" : null,
    email: email.trim() !== "" && !w.isEmail(email) ? "This is no email address." : null,
    from: sells && has === "have" && from > today ? "This day is still to come." : null,
    bought: !sells && bought.trim() !== "" && cents === null ? "Type an amount, like $372." : null,
  };
  const leave = () => {
    router.push(back);
    router.refresh();
  };
  return (
    <form
      style={{ maxWidth: 600 }}
      onSubmit={(e) => {
        e.preventDefault();
        setTried(true);
        if (Object.values(wrongs).some(Boolean)) return;
        void run(
          async () => {
            const { id } = await askApi(saveBuyer, {
              params: { shop },
              body: {
                id: buyer?.id ?? null,
                name: name.trim(),
                email: email.trim() || null,
                sellsItOn: sells,
                certificate:
                  sells && has === "have" ? "have" : buyer?.certificate === "asked" ? "asked" : "missing",
                certificateFrom: sells && has === "have" ? from || null : null,
                uploadId: sells && has === "have" ? (paper?.id ?? null) : null,
              },
            });
            if (!sells && cents !== null) {
              await askApi(setBought, { params: { shop, id }, body: { period: period.from, cents } });
            }
            leave();
          },
          (error) =>
            error.code === "invalid_request" && error.details.field === "name"
              ? "Somebody with this name is on your list already."
              : null,
        );
      }}
    >
      <Stack gap={18}>
        <Field
          label="Who"
          maxLength={120}
          placeholder="Corner Table Cafe"
          value={name}
          onChange={(e) => setName(e.target.value)}
          wrong={tried ? wrongs.name : null}
        />
        <Field
          label="Email"
          optional
          type="email"
          autoComplete="off"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          wrong={tried ? wrongs.email : null}
        />
        <Choices
          name="does"
          legend="What do they do with your coffee?"
          value={does}
          onChange={setDoes}
          options={[
            {
              value: "sells",
              title: "They sell it on",
              detail: "A café or a shop. No tax, if you hold their certificate",
            },
            {
              value: "drinks",
              title: "They drink it",
              detail: "An office. It is taxed like a sale at your counter",
            },
          ]}
        />
        {sells ? (
          <>
            <Choices
              name="has"
              legend={`Do you have their ${resaleForm}?`}
              value={has}
              onChange={setHas}
              options={[
                { value: "have", title: "Yes, it is here" },
                { value: "missing", title: "Not yet", detail: "We keep it on your list until it comes" },
              ]}
            />
            {has === "have" ? (
              <>
                <Field
                  label="Signed on"
                  type="date"
                  optional
                  max={today}
                  help={`It counts for ${w.numberWord(CERTIFICATE_YEARS)} years. We tell you before it runs out.`}
                  value={from}
                  onChange={(e) => setFrom(e.target.value)}
                  wrong={tried ? wrongs.from : null}
                />
                <Paper
                  to={pathOf(sendNumbersPaper, { params: { shop } })}
                  label={buyer?.hasPaper ? "Send a newer one" : "Add a photo or the PDF"}
                  note="So you find it when the state asks. Only you and your accountant see it."
                  paper={paper}
                  onChange={setPaper}
                />
              </>
            ) : null}
          </>
        ) : (
          <Field
            label={`What they bought, ${w.periodShort(period.from, period.until)}`}
            optional
            inputMode="decimal"
            help="Without the tax. Your invoices say it."
            value={bought}
            onChange={(e) => setBoughtText(e.target.value)}
            wrong={tried ? wrongs.bought : null}
          />
        )}
        <Wrong>{wrong}</Wrong>
        <Row gap={10} wrap>
          <Button type="submit" busy={busy}>
            Save
          </Button>
          <ButtonLink look="second" to={back}>
            Cancel
          </ButtonLink>
          {buyer ? (
            <Button
              look="danger"
              busy={busy}
              onClick={() =>
                void run(async () => {
                  await askApi(deleteBuyer, { params: { shop, id: buyer.id } });
                  leave();
                })
              }
            >
              Does not buy anymore
            </Button>
          ) : null}
        </Row>
        {sells ? null : <Muted size={14}>Put the tax on their invoice, and hand it on with the rest.</Muted>}
      </Stack>
    </form>
  );
}
