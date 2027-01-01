import type { App } from "@eightblocks/backend";
import {
  addOurListing,
  addOurPhoto,
  answerSuggestion,
  bringInListingFile,
  decideOurClaim,
  decidePageChange,
  done,
  getListingActivity,
  getOurLead,
  getOurListing,
  getOurPlaces,
  getOurSuggestion,
  type ListingTyped,
  listOurListings,
  lookAtListingFile,
  noteContact,
  putBackOurListing,
  removeOurListing,
  removeOurPhoto,
  saveOurListing,
} from "@eightblocks/contracts";
import { cents, factsTyped, type PlainDate } from "@eightblocks/core";
import type { Open } from "../open";
import { iso, isoOrNull } from "../views";
import { oneOfUs } from "./ours-day";
import { fileIn } from "./shelf";

const typed = ({ prices, freeShippingFromCents, ...t }: ListingTyped) =>
  factsTyped({
    ...t,
    prices: prices && { from: cents(prices.fromCents), until: cents(prices.untilCents) },
    freeShippingFrom: freeShippingFromCents === null ? null : cents(freeShippingFromCents),
  });

/** The directory, for us (Web 10.9 to 10.12). */
export function oursListingRoutes(open: Open, app: App) {
  const pages = app.pages.oursListings;
  const desk = app.ourListings;

  open(listOurListings, async ({ query }) => {
    const p = await pages.list(query);
    return { ...p, now: iso(p.now), suggested: p.suggested.map((s) => ({ ...s, at: iso(s.at) })) };
  });

  open(getOurListing, async ({ params }) => {
    const p = await pages.one(params.slug);
    const { prices, freeShippingFrom, ...facts } = p.facts;
    return {
      ...p,
      now: iso(p.now),
      facts: {
        ...facts,
        prices: prices && { fromCents: prices.from, untilCents: prices.until },
        freeShippingFromCents: freeShippingFrom,
      },
      state: p.state.is === "down" ? { ...p.state, at: isoOrNull(p.state.at) } : p.state,
      photos: p.photos.map(({ key, ...photo }) => ({
        ...photo,
        url: /^https?:/.test(key) ? key : `${app.config.filesUrl}/${key}`,
      })),
      claims: await Promise.all(
        p.claims.map(async (c) => ({
          ...c,
          startedAt: iso(c.startedAt),
          provedAt: isoOrNull(c.provedAt),
          visitAt: isoOrNull(c.visitAt),
          // A paper of somebody is private. Its address ends after an hour.
          license: c.license && {
            number: c.license.number,
            url: await app.files.link(c.license.fileKey),
          },
        })),
      ),
      changes: p.changes.map((c) => ({ ...c, at: iso(c.at) })),
      reports: p.reports.map((r) => ({ ...r, at: iso(r.at) })),
      toldBy: p.toldBy.map((t) => ({ ...t, at: iso(t.at) })),
    };
  });

  open(addOurListing, async (call) => {
    const { facts, isChecked, suggestionId, evenIfKnown } = call.body;
    return desk.add(oneOfUs(call), typed(facts), {
      isChecked,
      suggestionId: suggestionId ?? null,
      evenIfKnown,
    });
  });
  open(saveOurListing, async (call) => {
    await desk.save(oneOfUs(call), call.params.slug, typed(call.body.facts), {
      isChecked: call.body.isChecked,
    });
    return done;
  });
  open(removeOurListing, async (call) => {
    await desk.remove(oneOfUs(call), call.params.slug, {
      because: call.body.because,
      tell: call.body.tell ?? null,
    });
    return done;
  });
  open(putBackOurListing, async (call) => {
    await desk.putBack(oneOfUs(call), call.params.slug, call.body.because);
    return done;
  });
  open(addOurPhoto, async (call) => {
    await desk.addPhoto(oneOfUs(call), call.params.slug, {
      bytes: fileIn(call.request.body, "photo"),
      source: call.query.source,
      note: call.query.note ?? null,
    });
    return done;
  });
  open(removeOurPhoto, async (call) => {
    await desk.removePhoto(oneOfUs(call), call.params.slug, call.params.id);
    return done;
  });

  open(decideOurClaim, async (call) => {
    await app.decideClaim(oneOfUs(call), call.params.id, call.body.yes, call.body.note || null);
    return done;
  });
  open(decidePageChange, async (call) => {
    await desk.decideChange(oneOfUs(call), call.params.id, {
      yes: call.body.yes,
      answer: call.body.answer ?? null,
    });
    return done;
  });

  open(getOurPlaces, () => pages.places());
  open(getOurSuggestion, async ({ params }) => {
    const s = await pages.suggestion(params.id);
    return { ...s, at: iso(s.at) };
  });
  open(answerSuggestion, async (call) => {
    const { body } = call;
    if ("is" in body) await desk.suggestionIs(oneOfUs(call), call.params.id, body.is);
    else await desk.refuseSuggestion(oneOfUs(call), call.params.id, body.no);
    return done;
  });

  open(lookAtListingFile, async (call) => ({
    rows: [...(await desk.lookAtFile(fileIn(call.request.body, "file")))],
  }));
  open(bringInListingFile, async (call) => desk.bringIn(oneOfUs(call), fileIn(call.request.body, "file")));

  open(getListingActivity, async ({ query }) =>
    pages.activity(query.days === "all" ? null : query.days === "90" ? 90 : 30),
  );
  open(getOurLead, async (call) => ({
    ...(await pages.lead(call.params.slug)),
    me: oneOfUs(call).name,
    postalAddress: app.config.postalAddress,
  }));
  open(noteContact, async (call) => {
    const { how, on, note } = call.body;
    await desk.contacted(oneOfUs(call), call.params.slug, { how, on: on as PlainDate, note: note ?? null });
    return done;
  });
}
