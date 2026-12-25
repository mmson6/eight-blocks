/**
 * What Stripe's own script gives a page, as far as our pages use it: fields for a card, a token for it, and the question
 * of the bank. The real script loads from Stripe. No card number that is typed here goes anywhere.
 */
export const CARD_FIELDS = `
window.Stripe = function () {
  const field = (label, name, holder, attrs) => {
    const box = document.createElement("label");
    box.className = "field";
    box.innerHTML = '<span class="field__label"></span><input ' + attrs + '>';
    box.querySelector("span").textContent = label;
    box.querySelector("input").name = name;
    box.querySelector("input").placeholder = holder;
    return box;
  };
  const makeElements = () => {
    const form = document.createElement("div");
    form.className = "stack";
    form.style.gap = "14px";
    const number = field("Card number", "cardnumber", "1234 1234 1234 1234", 'inputmode="numeric" autocomplete="cc-number"');
    const row = document.createElement("div");
    row.style.cssText = "display:grid;grid-template-columns:1fr 1fr;gap:14px";
    row.append(
      field("Expires", "exp-date", "MM / YY", 'inputmode="numeric" autocomplete="cc-exp"'),
      field("CVC", "cvc", "CVC", 'inputmode="numeric" autocomplete="cc-csc"'),
    );
    form.append(number, row);
    const listeners = {};
    const value = () => number.querySelector("input").value.replace(/\\D/g, "");
    const element = {
      mount(where) {
        const place = typeof where === "string" ? document.querySelector(where) : where;
        place.replaceChildren(form);
        setTimeout(() => (listeners.ready || []).forEach((f) => f({})), 0);
        form.addEventListener("input", () =>
          (listeners.change || []).forEach((f) => f({ complete: value().length >= 15, empty: value() === "" })));
      },
      on(name, f) { (listeners[name] = listeners[name] || []).push(f); return element; },
      update() {}, unmount() { form.remove(); }, destroy() { form.remove(); },
    };
    return {
      create: () => element, getElement: () => element, update() {}, value,
      async submit() {
        return value().length < 15
          ? { error: { type: "validation_error", message: "Your card number is incomplete." } }
          : {};
      },
    };
  };
  return {
    elements: makeElements,
    async createConfirmationToken({ elements }) {
      const { error } = await elements.submit();
      return error ? { error } : { confirmationToken: { id: "card_" + elements.value() } };
    },
    handleNextAction({ clientSecret }) {
      const payment = clientSecret.replace(/_secret$/, "");
      return new Promise((resolve) => {
        const dialog = document.createElement("dialog");
        dialog.setAttribute("aria-label", "Your bank");
        dialog.innerHTML = "<p>Your bank asks: is it you?</p><button>Yes, it is me</button> <button>No</button>";
        document.body.append(dialog);
        const [yes, no] = dialog.querySelectorAll("button");
        const end = async (how) => {
          await fetch("/test/given/bank", { method: "POST", body: JSON.stringify({ payment, how }) });
          dialog.close();
          dialog.remove();
          resolve(how === "paid"
            ? { paymentIntent: { id: payment, status: "succeeded" } }
            : { error: { type: "card_error", code: "payment_intent_authentication_failure" } });
        };
        yes.onclick = () => end("paid");
        no.onclick = () => end("declined");
        dialog.showModal();
      });
    },
  };
};
`;
