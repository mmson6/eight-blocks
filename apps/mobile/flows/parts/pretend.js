// WHAT: "reset", or one of the wishes in apps/stage/src/given*.ts. WITH: its JSON. NUMBER: the order that it is about. It stands on its own,
// because Maestro reads from "${" to the last "}" of a line. CODE_FOR: the newest sign-in code to this address.
// The number of an order stands in `output.number` afterwards, the code in `output.code`.
const shop = typeof SHOP === "undefined" ? "http://localhost:3000" : SHOP;
const askFor = (address, body) => {
  const answer = http.post(`${shop}${address}`, { body });
  if (!answer.ok) throw new Error(`${address}: ${answer.body}`);
  return json(answer.body);
};
if (typeof WHAT !== "undefined") {
  const wish = typeof WITH === "undefined" ? {} : json(WITH);
  if (typeof NUMBER !== "undefined") wish.number = NUMBER;
  const said = askFor(WHAT === "reset" ? "/test/reset" : `/test/given/${WHAT}`, JSON.stringify(wish));
  if (said.number) output.number = said.number;
}
if (typeof CODE_FOR !== "undefined") {
  const mails = askFor("/test/given/mails", JSON.stringify({ to: CODE_FOR }));
  output.code = mails[0].subject.replace(/\D/g, "");
}
