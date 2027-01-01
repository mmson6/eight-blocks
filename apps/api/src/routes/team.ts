import type { App } from "@eightblocks/backend";
import {
  acceptInvite,
  answerAccessRequest,
  answerDetails,
  askForInvite,
  cancelHandOver,
  changePerson,
  confirmHandOver,
  deleteInvite,
  done,
  getAccessRequest,
  getDetailsCheck,
  getLeaving,
  getTeam,
  giveNotice,
  handOverRoastery,
  invitePerson,
  invitePersonAgain,
  lookAtInvite,
  removePerson,
  setAlerts,
  takeNoticeBack,
} from "@eightblocks/contracts";
import { paths } from "@eightblocks/contracts/paths";
import { type AlertTopic, linkOf, Refused } from "@eightblocks/core";
import type { Open } from "../open";
import { iso } from "../views";
import { atWork } from "./work";

// The team of a shop, leaving, and the yearly question (Web 9.4, 9.6, 9.7, 9.9, 6.15, 6.22).

export function teamRoutes(open: Open, app: App) {
  const { team } = app.pages;

  open(getTeam, async (call) => {
    const t = await team.team(atWork(call).at);
    return { ...t, requests: t.requests.map((r) => ({ ...r, answerBy: iso(r.answerBy) })) };
  });
  const withAddress = ({ id }: { readonly id: string }) => ({
    id,
    url: `${app.config.webUrl}${paths.join(linkOf(app.secrets, { kind: "invite", id }))}`,
  });
  open(invitePerson, async (call) => withAddress(await app.invite(atWork(call).member, call.body)));
  open(invitePersonAgain, async (call) =>
    withAddress(await app.inviteAgain(atWork(call).member, call.params.id)),
  );
  open(deleteInvite, async (call) => {
    await app.takeInviteBack(atWork(call).member, call.params.id);
    return done;
  });
  open(changePerson, async (call) => {
    const { role, seesReview, answersCustomers } = call.body;
    await app.changeMember(atWork(call).member, call.params.person, {
      ...(role === undefined ? {} : { role }),
      ...(seesReview === undefined ? {} : { seesReview }),
      ...(answersCustomers === undefined ? {} : { answersCustomers }),
    });
    return done;
  });
  open(removePerson, async (call) => {
    await app.removeMember(atWork(call).member, call.params.person);
    return done;
  });
  open(setAlerts, async (call) => {
    await app.setAlerts(
      atWork(call).member,
      call.body.alerts as Readonly<Partial<Record<AlertTopic, boolean>>>,
    );
    return done;
  });

  open(getAccessRequest, async (call) => {
    const r = await team.request(atWork(call).at, call.params.id);
    return { ...r, askedAt: iso(r.askedAt), answerBy: iso(r.answerBy) };
  });
  open(answerAccessRequest, async (call) => {
    await app.answerAccessRequest(atWork(call).member, call.params.id, call.body.answer);
    return done;
  });

  open(handOverRoastery, async (call) => {
    await app.handOverRoastery(atWork(call).member, call.body.email);
    return done;
  });
  open(confirmHandOver, async (call) => {
    await app.confirmHandOver(atWork(call).member);
    return done;
  });
  open(cancelHandOver, async (call) => {
    await app.cancelHandOver(atWork(call).member);
    return done;
  });

  open(lookAtInvite, async ({ params }) => {
    const seen = await app.lookAtWelcome(params.link);
    return { ...seen, shop: { slug: seen.shop.slug, name: seen.shop.name } };
  });
  open(askForInvite, async ({ params }) => {
    await app.askForInvite(params.link);
    return done;
  });
  open(acceptInvite, async ({ me, params, body }) => {
    if (!me) throw new Refused("sign_in");
    if (body.name) await app.people.rename(me.userId, body.name);
    return app.acceptWelcome({ userId: me.userId, email: me.email }, params.link);
  });

  open(getLeaving, async (call) => team.leaving(atWork(call).at));
  open(giveNotice, async (call) =>
    app.giveNotice(atWork(call).member, {
      removePage: call.body.removePage,
      sendFiles: call.body.sendFiles,
      feedback: call.body.feedback || null,
    }),
  );
  open(takeNoticeBack, async (call) => {
    await app.takeNoticeBack(atWork(call).member);
    return done;
  });
  open(getDetailsCheck, async (call) => team.details(atWork(call).at));
  open(answerDetails, async (call) => {
    await app.answerDetails(atWork(call).member);
    return done;
  });
}
