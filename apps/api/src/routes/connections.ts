import type { App } from "@hereabouts/backend";
import * as c from "@hereabouts/contracts";
import { done } from "@hereabouts/contracts";
import { bankPage } from "@hereabouts/core";
import type { Open } from "../open";
import { isoOrNull } from "../views";
import { signedIn } from "./account";
import { atWork } from "./work";

/** Shop systems, registers and banks that hand in the numbers of a shop by themselves (Web 18.6, 17.9). */
export function connectionRoutes(open: Open, app: App) {
  const { connections } = app;
  /** Fixed in the settings of our apps at Shopify and Square, so it never depends on what a page says. */
  const backTo = (source: c.StoreSource) => `${app.config.webUrl}/connected/${source}`;

  open(c.askToConnect, (call) =>
    connections.ask(atWork(call).member, { ...call.body, backTo: backTo(call.body.source) }),
  );
  open(c.finishConnecting, (call) =>
    connections.finish(
      signedIn(call).userId,
      call.params.source,
      call.body.query,
      backTo(call.params.source),
    ),
  );
  open(c.disconnect, async (call) => {
    await connections.end(atWork(call).member, call.params.id);
    return done;
  });

  open(c.askBank, async (call) => {
    const { browserSecret, pass } = await connections.askBank(atWork(call).member);
    const { browserKey, scriptUrl } = app.payments;
    return { browserKey, scriptUrl, browserSecret, pass };
  });
  open(c.finishBank, (call) => connections.finishBank(atWork(call).member, call.body.pass));
  open(c.getBankPage, async (call) => {
    const { at } = atWork(call);
    const page = await app.lookAtNumbers({ who: at.who, shopId: at.shopId }, bankPage);
    return { ...page, accounts: page.accounts.map((a) => ({ ...a, lastAt: isoOrNull(a.lastAt) })) };
  });
  open(c.explainPayment, (call) =>
    connections.explainPayment(atWork(call).member, call.params.id, call.body.as),
  );
}
