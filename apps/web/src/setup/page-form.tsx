"use client";

import { type PageOfShop, pathOf, savePageOfShop, sendShopPicture } from "@eightblocks/contracts";
import { LARGEST_FILE_MB } from "@eightblocks/core/live";
import {
  Button,
  ButtonLink,
  Field,
  Grid,
  Icon,
  IconButton,
  Lined,
  Muted,
  Note,
  Row,
  SmallTitle,
  Split,
  Stack,
  Text,
  TextArea,
} from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { askApi } from "../browser/api";
import { sendPicture } from "../browser/photos";
import { useCall, Wrong } from "../browser/use-call";
import { centsFrom, inField } from "../shelf/shelf-words";
import { CopyButton } from "./copy-button";

const MOST = 12;
const FIELD = { name: "name", address: "address", phone: "phone number" } as const;

/** The words and pictures of the public page (Web 8.8). Pictures save at once, words with "Save". */
export function PageForm({
  shop,
  site,
  page: p,
  sells,
  free,
}: {
  readonly shop: string;
  readonly site: string;
  readonly page: PageOfShop;
  readonly sells: boolean;
  /** The page takes no orders. Then it says what a bag costs in the shop. */
  readonly free: boolean;
}) {
  const router = useRouter();
  const [f, setF] = useState({
    name: p.name,
    story: p.story ?? "",
    phone: p.phone ? w.phoneNumber(p.phone) : "",
    website: p.website?.replace(/^https?:\/\//, "").replace(/\/$/, "") ?? "",
    instagram: p.instagram ? `@${p.instagram}` : "",
    from: p.prices ? inField(p.prices.fromCents) : "",
    until: p.prices ? inField(p.prices.untilCents) : "",
  });
  const [saved, setSaved] = useState<"" | "now" | "waits">("");
  const { busy, wrong, setWrong, run } = useCall();
  const [sending, setSending] = useState(false);
  const typed = (key: keyof typeof f) => ({
    value: f[key],
    onChange: (e: { readonly target: { readonly value: string } }) => {
      setF({ ...f, [key]: e.target.value });
      setSaved("");
      setWrong("");
    },
  });
  const save = () => {
    if (f.name.trim().length < 2) return setWrong("The page needs a name.");
    if (sells && f.phone.trim() === "")
      return setWrong("Shops that sell here need a phone number for customers.");
    const [from, until] = [centsFrom(f.from), centsFrom(f.until)];
    if (free && (f.from.trim() || f.until.trim())) {
      if (!from || !until) return setWrong("Write both prices, like 18.00 and 24.00, or leave both empty.");
      if (from > until) return setWrong("The lower price comes first.");
    }
    void run(async () => {
      const { waits } = await askApi(savePageOfShop, {
        params: { shop },
        body: {
          name: f.name.trim(),
          story: f.story.trim() || null,
          phone: f.phone.trim() || null,
          website: f.website.trim() || null,
          instagram: f.instagram.trim() || null,
          ...(free ? { prices: from && until ? { fromCents: from, untilCents: until } : null } : {}),
        },
      });
      setSaved(waits ? "waits" : "now");
      router.refresh();
    });
  };
  const put = (photos: readonly { readonly id?: string; readonly upload?: string }[]) =>
    askApi(savePageOfShop, { params: { shop }, body: { photos: [...photos] } });
  const order = (ids: readonly string[]) =>
    run(async () => {
      await put(ids.map((id) => ({ id })));
      router.refresh();
    });
  const add = (file: File | undefined, first: boolean) => {
    if (!file) return;
    setSending(true);
    void run(
      async () => {
        const { id } = await sendPicture(pathOf(sendShopPicture, { params: { shop, what: "shop" } }), file);
        const rest = p.photos.map((x) => ({ id: x.id }));
        await put(first ? [{ upload: id }, ...rest] : [...rest, { upload: id }]);
        router.refresh();
      },
      (error) =>
        error.code === "invalid_request"
          ? `We cannot read this file. Please send a photo, JPG or PNG, up to ${LARGEST_FILE_MB} MB.`
          : null,
    ).finally(() => setSending(false));
  };
  const [cover, ...more] = p.photos;
  const ids = p.photos.map((x) => x.id);
  const picker = (words: string, first: boolean, box = false) => (
    <label
      className={box ? "small-photos__add" : "btn btn--second btn--small"}
      aria-busy={sending || undefined}
    >
      <Icon name={box ? "plus" : "cam"} size={18} />
      {sending ? "Sending…" : words}
      <input
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="sr-only"
        onChange={(e) => {
          add(e.target.files?.[0], first);
          e.target.value = "";
        }}
      />
    </label>
  );
  return (
    <Split
      width={320}
      gap={[28, 48]}
      side={
        <Stack gap={14}>
          {p.path ? (
            <Lined>
              <Stack gap={8}>
                <SmallTitle as="h2">Your address on Eight Blocks</SmallTitle>
                <Muted as="p" size={14} className="t--break">
                  {site.replace(/^https?:\/\//, "")}
                  {p.path}
                </Muted>
                <div>
                  <CopyButton text={`${site}${p.path}`} />
                </div>
              </Stack>
            </Lined>
          ) : null}
          <Wrong>{wrong}</Wrong>
          <Button full busy={busy} onClick={save}>
            Save
          </Button>
          <Text as="p" tone="muted" align="center" role="status">
            {saved === "waits"
              ? "Saved. The part we look at first shows after our yes."
              : saved === "now"
                ? p.path
                  ? "Saved. Your page has it now."
                  : "Saved. Nobody else sees it yet."
                : ""}
          </Text>
          {p.path ? (
            <ButtonLink look="second" full to={p.path}>
              See it as a customer
            </ButtonLink>
          ) : null}
        </Stack>
      }
    >
      <Stack gap={22}>
        {p.waits.map((c) => (
          <Note key={c.field} title={`Your new ${FIELD[c.field]} waits for our look`} live={false}>
            “{c.after}”.{" "}
            {p.protected
              ? "In the first week we check it before it shows, so nobody can take your page over."
              : "We look up the sales tax of its town first."}
          </Note>
        ))}
        <Stack gap={8} as="section">
          <Text strong size={14}>
            Cover photo
          </Text>
          {cover ? (
            <img src={cover.url} alt={cover.alt} className="photo cover-photo" />
          ) : (
            <span className="cover-photo cover-photo--none">
              <Muted>Your shop from the street is the best one: people find the door.</Muted>
            </span>
          )}
          <Row gap={8} wrap>
            {picker(cover ? "Replace" : "Add a cover photo", true)}
            {more.length > 0 ? (
              <Button
                look="second"
                small
                busy={busy}
                onClick={() => order([...ids.slice(1), ...ids.slice(0, 1)])}
              >
                Take the next one
              </Button>
            ) : null}
          </Row>
        </Stack>
        <Field label="Name" maxLength={80} {...typed("name")} />
        <TextArea
          label="About you"
          rows={4}
          maxLength={400}
          help={`${f.story.length} of 400 characters. Your words, not ours.`}
          {...typed("story")}
        />
        <Stack gap={8} as="section">
          <Text strong size={14}>
            More photos
          </Text>
          <ul className="small-photos" aria-label="More photos">
            {more.map((x, i) => (
              <li key={x.id}>
                <img src={x.url} alt={x.alt} className="photo" />
                <span className="row">
                  <IconButton
                    icon="up"
                    size={18}
                    label={`Make photo ${i + 2} the cover`}
                    disabled={busy}
                    onClick={() => order([x.id, ...ids.filter((id) => id !== x.id)])}
                  />
                  <IconButton
                    icon="x"
                    size={18}
                    label={`Remove photo ${i + 2}`}
                    disabled={busy}
                    onClick={() => order(ids.filter((id) => id !== x.id))}
                  />
                </span>
              </li>
            ))}
            {p.photos.length > 0 && p.photos.length < MOST ? <li>{picker("Add", false, true)}</li> : null}
          </ul>
          <Muted size={14}>You, the roaster at work, the counter.</Muted>
        </Stack>
        {free ? (
          <Stack gap={8}>
            <Grid cols={2} gap={14}>
              <Field
                label="A bag costs from"
                optional
                inputMode="decimal"
                placeholder="18.00"
                {...typed("from")}
              />
              <Field label="To" optional inputMode="decimal" placeholder="24.00" {...typed("until")} />
            </Grid>
            <Muted size={14}>What people pay in the shop. They like to know before they walk in.</Muted>
          </Stack>
        ) : null}
        <Field
          label="Website"
          optional
          inputMode="url"
          autoCapitalize="none"
          autoComplete="url"
          placeholder="yourshop.com"
          maxLength={200}
          {...typed("website")}
        />
        <Grid cols={[1, 2]} gap={14}>
          <Field label="Instagram" optional placeholder="@yourname" maxLength={60} {...typed("instagram")} />
          <Field
            label="Phone for customers"
            type="tel"
            autoComplete="tel"
            maxLength={30}
            help="Next to your name on every coffee. Shops that sell need one."
            {...typed("phone")}
          />
        </Grid>
      </Stack>
    </Split>
  );
}
