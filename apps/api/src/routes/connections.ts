import type { App } from "@eightblocks/backend";
import * as c from "@eightblocks/contracts";
import { done } from "@eightblocks/contracts";
import { bankPage } from "@eightblocks/core";
import type { Open } from "../open";
import { isoOrNull } from "../views";
import { signedIn } from "./account";
import { atWork } from "./work";

/** Shop systems, registers and banks that hand in the numbers of a shop by themselves (Web 18.6, 18.9, 17.9). */
export function connectionRoutes(open: Open, app: App) {
  const { connections, ownCustomers } = app;

  open(c.connectShopify, async (call) => {
    await connections.withKey(atWork(call).member, call.body);
    return done;
  });
  open(c.askSquare, (call) => connections.ask(atWork(call).member, call.body.places));
  open(c.finishSquare, (call) => connections.finish(signedIn(call).userId, call.body.query));
  open(c.disconnect, async (call) => {
    await connections.end(atWork(call).member, call.params.id);
    return done;
  });

  open(c.whatIsKnown, async (call) => ({
    person: await ownCustomers.known(atWork(call).member, call.body.email),
  }));
  open(c.forgetCustomer, async (call) => {
    await ownCustomers.forget(atWork(call).member, call.body.email);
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
