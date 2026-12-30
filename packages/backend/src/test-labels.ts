import { cents, type ShippingLabels, TEST_LABEL } from "@eightblocks/core";

const isOurs = (ref: string): boolean => ref.startsWith(TEST_LABEL);

/**
 * The label of a test order: a picture with "Test" on it, which lies on our website. It shows whether the printer and the paper are right. It costs
 * nothing, and the company that sells postage never hears of it.
 */
export const withTestLabels = (labels: ShippingLabels, webUrl: string): ShippingLabels => ({
  checkAddress: (address) => labels.checkAddress(address),
  price: (box) => labels.price(box),
  prepare: (box) => labels.prepare(box),
  buy: async (ref) =>
    isOurs(ref)
      ? {
          ref,
          trackingNumber: `TEST-${ref.slice(TEST_LABEL.length)}`,
          price: cents(0),
          expectedOn: null,
          url: `${webUrl}/test-label.png`,
        }
      : labels.buy(ref),
  cancel: async (ref) => (isOurs(ref) ? undefined : labels.cancel(ref)),
  look: async (ref) => (isOurs(ref) ? null : labels.look(ref)),
  askToCollect: async (ask) => {
    const refs = ask.refs.filter((ref) => !isOurs(ref));
    return refs.length > 0 ? labels.askToCollect({ ...ask, refs }) : { confirmation: "TEST" };
  },
  readNews: (body, signed) => labels.readNews(body, signed),
});
