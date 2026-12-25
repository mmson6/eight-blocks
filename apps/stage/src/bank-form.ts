/**
 * What Stripe's own script for connected accounts gives a page, as far as our page uses it: their form for the business
 * and the bank. The real one loads from Stripe. Nothing that is typed here is an account of anybody.
 */
export const BANK_FORM = `
(() => {
  const make = async (fetchClientSecret) => {
    const secret = await fetchClientSecret();
    const form = document.createElement("form");
    form.className = "stack";
    form.style.gap = "14px";
    form.innerHTML =
      '<p>Not a real form. The one of Stripe stands here.</p>' +
      '<label class="field"><span class="field__label">Account number</span>' +
      '<input name="account" inputmode="numeric" autocomplete="off" placeholder="000123456789"></label>' +
      '<button class="btn btn--main" type="submit">Connect this bank</button>';
    form.onsubmit = async (event) => {
      event.preventDefault();
      const last4 = form.elements.account.value.replace(/\\D/g, "").slice(-4);
      if (last4.length < 4) return;
      await fetch("/test/bank", { method: "POST", body: JSON.stringify({ secret, last4 }) });
      form.dispatchEvent(new CustomEvent("left"));
    };
    return form;
  };
  window.StripeConnect = {
    init: ({ fetchClientSecret }) => ({
      create: () => {
        const place = document.createElement("div");
        let left = () => {};
        place.setOnExit = (f) => { left = f; };
        place.setOnLoaderStart = () => {};
        place.setOnLoadError = () => {};
        make(fetchClientSecret).then((form) => {
          form.addEventListener("left", () => left());
          place.append(form);
        });
        return place;
      },
    }),
  };
  window.StripeConnect.onLoad?.();
})();
`;
