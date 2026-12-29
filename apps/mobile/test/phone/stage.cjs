// The pretend world (apps/stage), once for each kind of phone, so the two never meet.
const { spawn } = require("node:child_process");
const path = require("node:path");

const PORTS = { ios: 4390, android: 4391 };
const addressOf = (os) => `http://127.0.0.1:${PORTS[os]}`;

const answers = async (address) => {
  for (let i = 0; i < 240; i++) {
    if (
      await fetch(`${address}/test/problems`).then(
        (r) => r.ok,
        () => false,
      )
    )
      return;
    await new Promise((later) => setTimeout(later, 250));
  }
  throw new Error(`The stage at ${address} does not open. It needs DATABASE_URL, like all tests.`);
};

module.exports = async () => {
  globalThis.stages = Object.values(PORTS).map((port) =>
    spawn("pnpm", ["exec", "tsx", "src/main.ts"], {
      cwd: path.join(__dirname, "../../../stage"),
      stdio: "ignore",
      detached: true,
      env: { ...process.env, PORT: String(port) },
    }),
  );
  await Promise.all(Object.keys(PORTS).map((os) => answers(addressOf(os))));
};
module.exports.addressOf = addressOf;
