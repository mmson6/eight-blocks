import type { App } from "@eightblocks/backend";
import {
  answerShopOpening,
  decidePaper,
  doForShop,
  done,
  endWithShop,
  getOurShop,
  holdShop,
  listOurShops,
  releaseShop,
  ringAtShop,
  setShopPlan,
} from "@eightblocks/contracts";
import { NotFound, type PlainDate } from "@eightblocks/core";
import type { Open } from "../open";
import { iso, isoOrNull } from "../views";
import { deviceView } from "./floor";
import { oneOfUs } from "./ours-day";

/** The shops, for us (Web 10.7, 10.8). */
export function oursShopRoutes(open: Open, app: App) {
  const pages = app.pages.oursShops;
  const desk = app.ourShops;

  open(listOurShops, ({ query }) => pages.list(query.show));

  open(getOurShop, async ({ params }) => {
    const p = await pages.one(params.slug);
    const id = await pages.idOf(params.slug);
    return {
      ...p,
      devices: id ? (await app.pages.floor.devicesForUs(id)).map((d) => deviceView(d, "UTC")) : [],
      now: iso(p.now),
      held: p.held && { ...p.held, at: isoOrNull(p.held.at) },
      state: p.state.is === "paused" ? { ...p.state, since: isoOrNull(p.state.since) } : p.state,
      opening: p.opening && { ...p.opening, sentAt: iso(p.opening.sentAt) },
      // The papers of a shop are private. Their addresses end after an hour.
      papers: await Promise.all(
        p.papers.map(async ({ fileKey, ...paper }) => ({
          ...paper,
          url: await app.files.link(fileKey),
          isPdf: fileKey.endsWith(".pdf"),
        })),
      ),
      lookUntil: isoOrNull(p.lookUntil),
      history: p.history.map((h) => ({ ...h, at: iso(h.at) })),
    };
  });

  open(ringAtShop, async (call) => {
    oneOfUs(call);
    const id = await pages.idOf(call.params.slug);
    if (!id) throw new NotFound("roastery");
    await app.shopDevices.letRing(id, call.params.id);
    return done;
  });

  open(decidePaper, async (call) => {
    const { body } = call;
    await app.decidePaper(
      oneOfUs(call),
      call.params.id,
      body.yes
        ? { yes: true, kind: body.kind, validUntil: body.until as PlainDate | null, note: null }
        : { yes: false, kind: null, validUntil: null, note: body.note },
    );
    return done;
  });
  open(answerShopOpening, async (call) => {
    const id = await app.pages.oursShops.idOf(call.params.slug);
    if (!id) throw new NotFound("roastery");
    await app.answerOpening(oneOfUs(call), id, {
      yes: call.body.yes,
      whatToChange: call.body.yes ? null : call.body.change,
    });
    return done;
  });
  open(setShopPlan, async (call) => {
    const { plan, from, until } = call.body;
    await desk.setPlan(oneOfUs(call), call.params.slug, {
      plan,
      from: from as PlainDate,
      until: until as PlainDate | null,
    });
    return done;
  });
  open(holdShop, async (call) => {
    await desk.hold(oneOfUs(call), call.params.slug, call.body.note);
    return done;
  });
  open(releaseShop, async (call) => {
    const { stillHeld } = await desk.release(oneOfUs(call), call.params.slug, call.body.because);
    return { stillHeld };
  });
  open(endWithShop, (call) => desk.endWith(oneOfUs(call), call.params.slug, call.body));
  open(doForShop, async (call) => {
    const { what, because } = call.body;
    const us = oneOfUs(call);
    if (what === "notice_back") await desk.takeNoticeBack(us, call.params.slug, because);
    else if (what === "free_page") await desk.freePage(us, call.params.slug, because);
    else await desk.comeBack(us, call.params.slug, because);
    return done;
  });
}
