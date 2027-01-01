// The pretend world (apps/stage), once for each worker of Jest. A worker plays one file at a time, and each file begins with a fresh world, so no
// two of them meet, however many run at once.
const { spawn } = require("node:child_process");
const path = require("node:path");

const portOf = (worker) => 4389 + Number(worker);
const addressOf = (worker) => `http://127.0.0.1:${portOf(worker)}`;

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

module.exports = async ({ maxWorkers }) => {
  const workers = Array.from({ length: maxWorkers }, (_, i) => i + 1);
  globalThis.stages = workers.map((worker) =>
    spawn("pnpm", ["exec", "tsx", "src/main.ts"], {
      cwd: path.join(__dirname, "../../../stage"),
      stdio: "ignore",
      detached: true,
      env: { ...process.env, PORT: String(portOf(worker)) },
    }),
  );
  await Promise.all(workers.map((worker) => answers(addressOf(worker))));
};
module.exports.addressOf = addressOf;
