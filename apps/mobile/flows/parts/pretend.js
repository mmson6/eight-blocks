// WHAT: "reset", or one of the wishes in apps/stage/src/given*.ts. WITH: its JSON. NUMBER: the order that it is about. It stands on its own,
// because Maestro reads from "${" to the last "}" of a line. CODE_FOR: the newest sign-in code to this address.
// The number of an order stands in `output.number` afterwards, the code in `output.code`. CODE: what a new tablet of a shop shows. DOWN: "yes" or
// "no", our server is gone. UNTIL: the status that an order should get, within a minute and a half. WAIT: so many milliseconds go by.
const shop = typeof SHOP === "undefined" ? "http://localhost:3000" : SHOP;
const askFor = (address, body) => {
  const answer = http.post(`${shop}${address}`, { body });
  if (!answer.ok) throw new Error(`${address}: ${answer.body}`);
  return json(answer.body);
};
/** Maestro has no clock to wait for. */
function pass(ms) {
  const end = Date.now() + ms;
  while (Date.now() < end);
}
if (typeof WHAT !== "undefined") {
  const wish = typeof WITH === "undefined" ? {} : json(WITH);
  if (typeof NUMBER !== "undefined") wish.number = NUMBER;
  if (typeof CODE !== "undefined") wish.code = CODE;
  const ask = () => askFor(WHAT === "reset" ? "/test/reset" : `/test/given/${WHAT}`, JSON.stringify(wish));
  let said = ask();
  const end = Date.now() + 90000;
  while (typeof UNTIL !== "undefined" && said.status !== UNTIL && Date.now() < end) {
    pass(2000);
    said = ask();
  }
  if (said.number) output.number = said.number;
  if (said.status) output.status = said.status;
}
if (typeof DOWN !== "undefined") askFor("/test/down", JSON.stringify({ on: DOWN === "yes", as: "gone" }));
if (typeof WAIT !== "undefined") pass(Number(WAIT));
if (typeof CODE_FOR !== "undefined") {
  const mails = askFor("/test/given/mails", JSON.stringify({ to: CODE_FOR }));
  output.code = mails[0].subject.replace(/\D/g, "");
}
