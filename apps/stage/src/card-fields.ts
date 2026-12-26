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
  // "cards_<holder>_<number>_<number>": the cards that somebody keeps, as FakeCards says them. "kept_…": the page itself
  // says that a card is kept, so nobody is asked.
  const makeElements = (options = {}) => {
    const secret = options.customerSessionClientSecret;
    const kept = secret ? secret.split("_").slice(2) : [];
    const whole = document.createElement("div");
    whole.className = "stack";
    whole.style.gap = "14px";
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
    const tick = document.createElement("label");
    tick.className = "check";
    tick.innerHTML = '<input type="checkbox" name="keep-card"><span>Save for next time</span>';
    if (secret && !secret.startsWith("kept_")) form.append(tick);
    const listeners = {};
    let picked = kept[0] || null;
    if (kept.length > 0) {
      const list = document.createElement("fieldset");
      list.className = "plain-fieldset";
      list.innerHTML = '<legend class="sr-only">Card</legend>';
      const line = (value, text) => {
        const label = document.createElement("label");
        label.className = "choice";
        label.innerHTML = '<input type="radio" name="kept-card"><span></span>';
        label.querySelector("span").textContent = text;
        const input = label.querySelector("input");
        input.checked = value === picked;
        input.onchange = () => { picked = value; form.hidden = value !== null; form.style.display = value === null ? "" : "none"; };
        list.append(label);
      };
      for (const n of kept) line(n, "Visa ending " + n.slice(-4));
      line(null, "Another card");
      whole.append(list);
      form.style.display = "none";
    }
    // A bill can be paid from a bank account, too. The real fields let people pick their bank and sign in there.
    let isBank = false;
    if ((options.allowedPaymentMethodTypes || []).includes("us_bank_account")) {
      const ways = document.createElement("fieldset");
      ways.className = "plain-fieldset";
      ways.innerHTML = '<legend class="sr-only">Pay with</legend>';
      for (const [bank, text] of [[false, "Card"], [true, "US bank account"]]) {
        const label = document.createElement("label");
        label.className = "choice";
        label.innerHTML = '<input type="radio" name="pay-with"><span></span>';
        label.querySelector("span").textContent = text;
        const input = label.querySelector("input");
        input.checked = !bank;
        input.onchange = () => { isBank = bank; form.style.display = bank ? "none" : ""; };
        ways.append(label);
      }
      whole.append(ways);
    }
    whole.append(form);
    const typed = () => number.querySelector("input").value.replace(/\\D/g, "");
    const value = () => picked || typed();
    const token = () => isBank ? "bank_6789"
      : "card_" + value() + (picked ? "_kept" : tick.querySelector("input").checked ? "_keep" : "");
    const element = {
      mount(where) {
        const place = typeof where === "string" ? document.querySelector(where) : where;
        place.replaceChildren(whole);
        setTimeout(() => (listeners.ready || []).forEach((f) => f({})), 0);
        form.addEventListener("input", () =>
          (listeners.change || []).forEach((f) => f({ complete: value().length >= 15, empty: value() === "" })));
      },
      on(name, f) { (listeners[name] = listeners[name] || []).push(f); return element; },
      update() {}, unmount() { whole.remove(); }, destroy() { whole.remove(); },
    };
    return {
      create: () => element, getElement: () => element, update() {}, value, token,
      async submit() {
        return !isBank && value().length < 15
          ? { error: { type: "validation_error", message: "Your card number is incomplete." } }
          : {};
      },
    };
  };
  return {
    elements: makeElements,
    async createConfirmationToken({ elements }) {
      const { error } = await elements.submit();
      return error ? { error } : { confirmationToken: { id: elements.token() } };
    },
    // The window in which somebody signs in at their bank and picks an account, only to look at.
    collectFinancialConnectionsAccounts({ clientSecret }) {
      return new Promise((resolve) => {
        const dialog = document.createElement("dialog");
        dialog.setAttribute("aria-label", "Your bank");
        dialog.innerHTML = "<p>Not a real bank. First Bank, Business Checking, ending 4412</p><button>Connect this account</button> <button>Close</button>";
        document.body.append(dialog);
        const [yes, no] = dialog.querySelectorAll("button");
        const end = (accounts) => {
          dialog.close();
          dialog.remove();
          resolve({ financialConnectionsSession: { accounts } });
        };
        yes.onclick = async () => {
          await fetch("/test/bank-account", { method: "POST", body: JSON.stringify({ secret: clientSecret }) });
          end([{ id: "bank_1" }]);
        };
        no.onclick = () => end([]);
        dialog.showModal();
      });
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
          if (payment.startsWith("setup_") && how === "paid")
            return resolve({ setupIntent: { payment_method: "pm_" + payment.split("_")[2] } });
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
