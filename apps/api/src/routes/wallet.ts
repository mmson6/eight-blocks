import type { App } from "@eightblocks/backend";
import { getApplePass, makeGooglePass } from "@eightblocks/contracts";
import { NotFound } from "@eightblocks/core";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import { addressOf } from "../address";
import type { Open } from "../open";

/** The pickup as a card in the wallet of a phone (App 5.10). */
export function walletRoutes(open: Open, server: FastifyInstance, app: App) {
  const { walletRoom, wallets, walletCards, log } = { ...app, log: server.log };

  open(getApplePass, async (call) => {
    if (!walletRoom.ready.apple) throw new NotFound("order");
    const file = await walletRoom.forApple(call.params.number);
    return { file: Buffer.from(file).toString("base64") };
  });
  open(makeGooglePass, async (call) => {
    if (!walletRoom.ready.google) throw new NotFound("order");
    return { opens: await walletRoom.forGoogle(call.params.number) };
  });

  // ---- What iPhones ask. Apple has laid down the addresses, the answers and the word in front
  // (https://developer.apple.com/documentation/walletpasses/adding-a-web-service-to-update-passes), so none of it is ours to describe.

  const HERE = "/v1/wallet/v1";
  const Device = z.string().min(1).max(200);
  const OfCard = z.object({ type: z.string().max(200), serial: z.uuid() });
  const quiet = { schema: { hide: true } } as const;
  /** Only whoever has this card knows its word. */
  const mayAsk = (request: FastifyRequest, serial: string): boolean => {
    const [, word = ""] = /^ApplePass (.+)$/.exec(request.headers.authorization ?? "") ?? [];
    return word !== "" && wallets.isWordOf(word, serial);
  };
  const read = <T>(shape: z.ZodType<T>, given: unknown, reply: FastifyReply): T | null => {
    const { data, success } = shape.safeParse(given);
    if (success) return data;
    void reply.code(404);
    return null;
  };
  /** The card, if the phone may ask for it. Otherwise the answer is written already. */
  const cardOf = (request: FastifyRequest, reply: FastifyReply): string | null => {
    const asked = read(OfCard, request.params, reply);
    if (!asked) return null;
    if (asked.type === walletCards.appleType && mayAsk(request, asked.serial)) return asked.serial;
    void reply.code(401);
    return null;
  };

  server.post(`${HERE}/devices/:device/registrations/:type/:serial`, quiet, async (request, reply) => {
    const serial = cardOf(request, reply);
    if (!serial) return reply.send();
    const device = read(z.object({ device: Device }), request.params, reply);
    const told = read(z.object({ pushToken: z.string().min(1).max(400) }), request.body, reply);
    if (!device || !told) return reply.send();
    const isNew = await wallets.keepPhone(serial, device.device, told.pushToken);
    return reply.code(isNew ? 201 : 200).send();
  });
  server.delete(`${HERE}/devices/:device/registrations/:type/:serial`, quiet, async (request, reply) => {
    const serial = cardOf(request, reply);
    const device = read(z.object({ device: Device }), request.params, reply);
    if (serial && device) await wallets.dropPhone(serial, device.device);
    return reply.send();
  });
  // Apple asks this one without a word. The name of the phone is long, and only this phone and we know it.
  server.get(`${HERE}/devices/:device/registrations/:type`, quiet, async (request, reply) => {
    const device = read(z.object({ device: Device, type: z.string() }), request.params, reply);
    const query = z
      .object({ passesUpdatedSince: z.coerce.number().int().optional() })
      .safeParse(request.query);
    if (!device || device.type !== walletCards.appleType) return reply.code(404).send();
    const since = query.data?.passesUpdatedSince;
    const changed = await wallets.changedOn(device.device, since === undefined ? null : new Date(since));
    if (!changed) return reply.code(404).send();
    if (changed.length === 0) return reply.code(204).send();
    return {
      serialNumbers: changed.map((c) => c.id),
      lastUpdated: String(Math.max(...changed.map((c) => c.changedAt.getTime()))),
    };
  });
  server.get(`${HERE}/passes/:type/:serial`, quiet, async (request, reply) => {
    const serial = cardOf(request, reply);
    if (!serial) return reply.send();
    const has = Date.parse(request.headers["if-modified-since"] ?? "");
    const newer = await walletRoom.again(serial, Number.isNaN(has) ? null : new Date(has));
    if (!newer) return reply.code(304).send();
    return reply
      .type("application/vnd.apple.pkpass")
      .header("last-modified", newer.at.toUTCString())
      .header("cache-control", "no-store")
      .send(Buffer.from(newer.file));
  });
  /** A phone could not use what we sent. Nobody else would ever tell us. */
  server.post(`${HERE}/log`, quiet, async (request, reply) => {
    // It needs no word, so anybody can write here. It counts like every other call from this address.
    if (app.config.callLimits && !app.limits.aMinute(addressOf(app.config, request), true))
      return reply.code(429).send();
    const said = z.object({ logs: z.array(z.string()).max(20) }).safeParse(request.body);
    for (const line of said.data?.logs ?? []) log.warn({ line: line.slice(0, 500) }, "A phone and its card");
    return reply.send();
  });
}
