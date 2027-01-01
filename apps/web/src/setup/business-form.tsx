"use client";

import {
  type AnswerOf,
  type getSetup,
  type InputOf,
  type PaperNow,
  pathOf,
  saveBusiness,
  savePageOfShop,
  sendLicense,
  sendShopPaper,
} from "@eightblocks/contracts";
import {
  Button,
  ButtonLink,
  Field,
  Grid,
  Icon,
  Lined,
  Muted,
  Note,
  P,
  Row,
  Select,
  SmallTitle,
  Stack,
  Text,
} from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { type FormEvent, useState } from "react";
import { askApi } from "../browser/api";
import { Paper, type SentPaper } from "../browser/paper";
import { useCall, Wrong } from "../browser/use-call";
import { paths } from "../paths";

type Setup = AnswerOf<typeof getSetup>;
type Kind = Exclude<InputOf<typeof sendLicense>["body"]["kind"], "organic">;
const KINDS: readonly { readonly value: Kind; readonly label: string }[] = [
  { value: "retail_food", label: "Retail food license or permit" },
  { value: "wholesale_food", label: "Wholesale license only" },
  { value: "renewal_receipt", label: "Receipt for a renewal" },
];

/** Who the business is, its license, and its account at the tax office (Web 6.6). */
export function BusinessForm({
  shop,
  name,
  setup: s,
  today,
  back,
}: {
  readonly shop: string;
  readonly name: string;
  readonly setup: Setup;
  readonly today: string;
  readonly back: string;
}) {
  const router = useRouter();
  const { business: b } = s;
  const [newest] = s.papers;
  const [f, setF] = useState({
    legalName: b.legalName ?? "",
    name,
    address: b.address ?? "",
    taxAccount: b.taxAccount ?? "",
  });
  const [open, setOpen] = useState(!newest || newest.state.is === "refused");
  const [kind, setKind] = useState<Kind>("retail_food");
  const [number, setNumber] = useState("");
  const [until, setUntil] = useState("");
  const [paper, setPaper] = useState<SentPaper | null>(null);
  const { busy, wrong, setWrong, run } = useCall();
  const typed = (key: keyof typeof f) => ({
    value: f[key],
    onChange: (e: { readonly target: { readonly value: string } }) => {
      setF({ ...f, [key]: e.target.value });
      setWrong("");
    },
  });
  // Nothing typed and nothing sent: the license can come later, and the rest is saved.
  const withLicense = open && (number.trim() !== "" || paper !== null);
  const save = (event: FormEvent) => {
    event.preventDefault();
    if (f.legalName.trim().length < 2) return setWrong("Type the legal name, as it stands on the license.");
    if (f.address.trim().length < 5) return setWrong("Type the address of the business.");
    if (withLicense && number.trim().length < 2)
      return setWrong("Type the number that stands on the license.");
    if (withLicense && !paper) return setWrong("Add a photo of the license, or the PDF.");
    if (withLicense && kind === "renewal_receipt" && !until)
      return setWrong("Until when is the license valid that you renew?");
    void run(
      async () => {
        await askApi(saveBusiness, {
          params: { shop },
          body: {
            legalName: f.legalName.trim(),
            address: f.address.trim(),
            taxAccount: f.taxAccount.trim() || null,
          },
        });
        if (f.name.trim().length > 1 && f.name.trim() !== name) {
          await askApi(savePageOfShop, { params: { shop }, body: { name: f.name.trim() } });
        }
        if (withLicense && paper) {
          await askApi(sendLicense, {
            params: { shop },
            body: { kind, number: number.trim(), upload: paper.id, until: until || null },
          });
        }
        router.push(paths.shop(shop, back));
        router.refresh();
      },
      (error) =>
        error.details.why === "which_license" ? "Until when is the license valid that you renew?" : null,
    );
  };
  const state = w.stateName(b.region);
  return (
    <form onSubmit={save} noValidate>
      <Stack gap={24}>
        <Grid cols={[1, 2]} gap={16}>
          <Field
            label="Legal business name"
            autoComplete="organization"
            maxLength={120}
            {...typed("legalName")}
          />
          <Field label="Name customers see" maxLength={80} {...typed("name")} />
        </Grid>
        <Field
          label="Business address"
          autoComplete="street-address"
          maxLength={200}
          help="Shown at the bottom of your page. The law asks for this from larger sellers."
          {...typed("address")}
        />
        <Stack gap={10}>
          <SmallTitle as="h2">Food license</SmallTitle>
          <P>We work only with roasters in a licensed commercial space.</P>
          {newest ? <Newest paper={newest} today={today} open={open} onOpen={() => setOpen(true)} /> : null}
          {open ? (
            <Stack gap={16}>
              <Grid cols={[1, 2]} gap={16}>
                <Select
                  label="Which paper is it?"
                  value={kind}
                  onChange={(e) => setKind(e.target.value as Kind)}
                  options={KINDS}
                  help="People at home buy from you here, so it has to be the one for retail."
                />
                <Field
                  label="License number"
                  value={number}
                  maxLength={60}
                  onChange={(e) => {
                    setNumber(e.target.value);
                    setWrong("");
                  }}
                />
              </Grid>
              {kind === "wholesale_food" ? (
                <Note kind="look" title="With this one alone you cannot open yet" live={false}>
                  It lets you sell to shops and cafés, not to people at home. Send it anyway, and we tell you
                  which one you need where you are.
                </Note>
              ) : null}
              {kind === "renewal_receipt" ? (
                <Field
                  label="The license you renew is valid until"
                  type="date"
                  value={until}
                  onChange={(e) => {
                    setUntil(e.target.value);
                    setWrong("");
                  }}
                  help="With the receipt you can go on until the new license is here."
                />
              ) : null}
              <Paper
                to={pathOf(sendShopPaper, { params: { shop } })}
                label="Add the license"
                paper={paper}
                onChange={(p) => {
                  setPaper(p);
                  setWrong("");
                }}
              />
            </Stack>
          ) : null}
        </Stack>
        {b.needsTaxAccount ? (
          <div className="narrow-tool">
            <Field
              label={`${state} tax account`}
              maxLength={40}
              help="It stands on the certificate from the state’s tax office. While you file the sales tax for orders from here, you need one."
              {...typed("taxAccount")}
            />
          </div>
        ) : null}
        <Wrong>{wrong}</Wrong>
        <div className="row row--wrap" style={{ gap: 10 }}>
          <Button type="submit" full="phone" busy={busy}>
            Save
          </Button>
          <ButtonLink look="second" full="phone" to={paths.shop(shop, back)}>
            Back
          </ButtonLink>
        </div>
      </Stack>
    </form>
  );
}

const CALLED: Readonly<Record<Setup["papers"][number]["kind"], string>> = {
  retail_food: "Retail food license",
  wholesale_food: "Wholesale license",
  renewal_receipt: "Receipt for a renewal",
};

const PAPER: w.Says<
  PaperNow,
  [sentOn: string, today: string],
  readonly ["alert" | "check" | "clock", string]
> = {
  waits: (_, sentOn, today) => [
    "clock",
    `Sent ${w.when(sentOn, today)}. We look at it within one working day`,
  ],
  counts: ({ until }) => [
    "check",
    until ? `Valid until ${w.monthDayYear(until)}` : "Checked. The paper names no end",
  ],
  ran_out: ({ until }) => ["alert", `Ended ${w.monthDayYear(until)}`],
  refused: ({ note }) => ["alert", `We could not use this one. ${note ?? ""}`],
};
function Newest({
  paper: p,
  today,
  open,
  onOpen,
}: {
  readonly paper: Setup["papers"][number];
  readonly today: string;
  readonly open: boolean;
  readonly onOpen: () => void;
}) {
  const [icon, state] = w.say(PAPER, p.state, p.sentOn, today);
  return (
    <Lined>
      <Row between gap={16}>
        <Row gap={12} align="top">
          <Icon name={icon} />
          <Stack>
            <Text strong size={15}>
              {CALLED[p.kind]}, {p.number}
            </Text>
            <Muted size={14}>{state}</Muted>
            <a className="link" href={p.url} target="_blank" rel="noopener">
              Open the file
            </a>
          </Stack>
        </Row>
        {open ? null : (
          <Button look="second" small onClick={onOpen}>
            Replace
          </Button>
        )}
      </Row>
    </Lined>
  );
}
