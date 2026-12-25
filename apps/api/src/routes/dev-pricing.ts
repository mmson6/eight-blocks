import { CommissionQuoteQuery, CommissionQuoteResponse, ErrorResponse } from "@hereabouts/contracts";
import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";

/**
 * The fee simulator as a bare endpoint. It exists in M0 to prove the path
 * route → use case → port → Postgres. It moves behind admin sign-in in M5 and is
 * not mounted in production until then (see config.exposeDevRoutes).
 */
export const devPricingRoutes: FastifyPluginAsyncZod = async (app) => {
  const { quoteCommission } = app.diContainer.cradle;

  app.get(
    "/commission-quote",
    {
      schema: {
        tags: ["dev"],
        summary: "What commission would this order pay?",
        querystring: CommissionQuoteQuery,
        response: { 200: CommissionQuoteResponse, 400: ErrorResponse },
      },
    },
    async (request) => {
      const { roasteryId, acquisition, orderSeq, itemSubtotalCents, at } = request.query;

      const result = await quoteCommission({
        roasteryId,
        acquisition,
        orderSeq,
        itemSubtotalCents,
        at: at === undefined ? undefined : new Date(at),
      });

      return {
        planCode: result.quote.planCode,
        acquisition: result.quote.acquisition,
        orderSeq: result.quote.orderSeq,
        rateBps: result.quote.rateBps,
        at: result.at.toISOString(),
        itemSubtotalCents: result.itemSubtotalCents,
        commissionCents: result.commissionCents,
      };
    },
  );
};
