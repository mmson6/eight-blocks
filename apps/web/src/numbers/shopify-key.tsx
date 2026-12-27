"use client";

import { type ApiError, connectShopify } from "@eightblocks/contracts";
import { Button, Check, Field, Grid, Muted, Note, Stack, Text } from "@eightblocks/ui";
import * as w from "@eightblocks/words";
import { useRouter } from "next/navigation";
import { type ReactNode, useState } from "react";
import { askApi } from "../browser/api";
import { useCall, Wrong } from "../browser/use-call";
import { paths } from "../paths";
import { CopyButton } from "../setup/copy-button";

/** Where Shopify makes such keys. */
const THEIR_PAGE = "https://dev.shopify.com/dashboard/";

/** In the words of their pages (https://shopify.dev/docs/apps/build/dev-dashboard/create-apps-using-dev-dashboard). */
const STEPS: readonly { readonly do: string; readonly how: ReactNode }[] = [
  {
    do: "Open the Dev Dashboard of Shopify",
    how: "Sign in there the way you do for your store. From your store you find it under Settings, Apps, “Develop apps”.",
  },
  {
    do: "Press “Create app”, then “Start from Dev Dashboard”",
    how: "Name it Eight Blocks, and press “Create”.",
  },
  {
    do: "Type read_orders under “Scopes”",
    how: "This is all it may do. Leave everything else as it is, and press “Release”.",
  },
  {
    do: "Press “Install app” and choose your store",
    how: "Shopify shows once more what it may do: read orders.",
  },
  {
    do: "Open “Settings” and copy two things into here",
    how: "The Client ID, and the Client secret below it. It is like a password, and we keep it like one.",
  },
];

/** The key of the shop's own app, step by step (Web 18.13). */
export function ShopifyKey({
  shop,
  store: before,
  taken,
}: {
  readonly shop: string;
  /** Connected already, and it wants a new key. */
  readonly store: string;
  /** Another source speaks for them already. */
  readonly taken: readonly w.SourcePlace[];
}) {
  const router = useRouter();
  const [store, setStore] = useState(before);
  const [id, setId] = useState("");
  const [secret, setSecret] = useState("");
  const [both, setBoth] = useState(false);
  const [people, setPeople] = useState(false);
  const [tried, setTried] = useState(false);
  const [why, setWhy] = useState<w.KeyProblem | null>(null);
  const { busy, wrong, run } = useCall();
  const empty = (text: string, says: string) => (tried && text.trim() === "" ? says : null);

  const says = (error: ApiError): string | null => {
    const known = w.keyProblem(error.details.why);
    if (known) {
      setWhy(known);
      return " ";
    }
    if (error.details.why === "place_is_taken")
      return `One place has one source, so no sale counts twice. Disconnect ${String(error.details.name ?? "the other one")} first.`;
    return error.code === "helper_silent"
      ? "Shopify does not answer. Nothing is connected yet. Please try it again in a few minutes."
      : null;
  };
  const connect = () => {
    setTried(true);
    setWhy(null);
    if ([store, id, secret].some((x) => x.trim() === "")) return;
    void run(async () => {
      await askApi(connectShopify, {
        params: { shop },
        body: { store, id, secret, places: both ? ["website", "counter"] : ["website"], people },
      });
      router.push(paths.shop(shop, "review/sources", { connected: "shopify" }));
      router.refresh();
    }, says);
  };

  if (taken.includes("website"))
    return (
      <Note kind="look" title="Your website is connected already">
        <span>One place has one source, so no sale counts twice. Disconnect the other one first.</span>
      </Note>
    );
  return (
    <Stack gap={[28, 36]}>
      <ol className="do-steps">
        {STEPS.map((s, i) => (
          <li key={s.do}>
            <span className="test-steps__mark" aria-hidden="true">
              {i + 1}
            </span>
            <Stack gap={10}>
              <Stack gap={2}>
                <Text strong size={17}>
                  {s.do}
                </Text>
                <Muted>{s.how}</Muted>
              </Stack>
              {i === 0 ? (
                <div>
                  <a
                    className="btn btn--second btn--small"
                    href={THEIR_PAGE}
                    target="_blank"
                    rel="noreferrer"
                  >
                    Open the Dev Dashboard
                  </a>
                </div>
              ) : i === 2 ? (
                <div>
                  <CopyButton text="read_orders">Copy “read_orders”</CopyButton>
                </div>
              ) : null}
            </Stack>
          </li>
        ))}
      </ol>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          connect();
        }}
      >
        <Stack gap={18}>
          <Field
            label="The address of your store at Shopify"
            placeholder="blue-door.myshopify.com"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            help="The address on which you work there is fine, too."
            value={store}
            onChange={(e) => setStore(e.target.value)}
            wrong={
              why === "no_store" ? w.KEY_PROBLEMS.no_store : empty(store, "Type the address of your store.")
            }
          />
          <Grid cols={[1, 2]} gap={16}>
            <Field
              label="Client ID"
              autoCapitalize="none"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              value={id}
              onChange={(e) => setId(e.target.value)}
              wrong={empty(id, "Copy it from “Settings” there.")}
            />
            <Field
              label="Client secret"
              autoCapitalize="none"
              autoComplete="off"
              autoCorrect="off"
              spellCheck={false}
              value={secret}
              onChange={(e) => setSecret(e.target.value)}
              wrong={empty(secret, "It stands below the Client ID.")}
            />
          </Grid>
          <Stack gap={12}>
            {taken.includes("counter") ? null : (
              <Check checked={both} onChange={(e) => setBoth(e.target.checked)}>
                It also runs my register
              </Check>
            )}
            <Check
              checked={people}
              onChange={(e) => setPeople(e.target.checked)}
              sub="Names and email addresses. Only you see them, and we never write to anybody on our own."
            >
              Also show me who comes back
            </Check>
          </Stack>
          {why && why !== "no_store" ? (
            <Note kind="look" title="It does not open yet" live>
              <span>{w.KEY_PROBLEMS[why]}</span>
            </Note>
          ) : null}
          <Wrong>{wrong.trim()}</Wrong>
          <div>
            <Button type="submit" busy={busy}>
              Connect my store
            </Button>
          </div>
        </Stack>
      </form>
    </Stack>
  );
}
