import { Button } from "@eightblocks/phone/kit/button";
import { Page } from "@eightblocks/phone/kit/page";
import { Card } from "@eightblocks/phone/kit/rows";
import { T } from "@eightblocks/phone/kit/text";
import { usePathname } from "expo-router";
import { paths } from "../paths";

/** A page of the account, opened by somebody who is not signed in: from an old link, or signed out somewhere else (App 10.8). */
export function NeedsAccount({ title, text }: { readonly title: string; readonly text?: string }) {
  const here = usePathname();
  return (
    <Page title={title} home={paths.you}>
      <Card p={20} gap={14}>
        <T k="coffee">Sign in to see this.</T>
        <T k="body" tone="soft">
          {text ?? "Your orders, points and settings are in your account."}
        </T>
        <Button to={paths.signin(here)}>Sign in or join</Button>
      </Card>
    </Page>
  );
}
