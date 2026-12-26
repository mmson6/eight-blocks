import { connect, createServer, type Socket } from "node:net";

/**
 * The line between a program and its database, for a test that cuts it. `through` gives the address that the program uses; from then on
 * everything it says goes through here.
 */
export function openLine() {
  const open = new Set<Socket>();
  let state: "well" | "cut" | "silent" = "well";
  let there = { host: "127.0.0.1", port: 5432 };
  const server = createServer((near) => {
    if (state === "cut") return void near.destroy();
    open.add(near);
    near.on("error", () => near.destroy()).on("close", () => open.delete(near));
    // Somebody picks up and says nothing: a machine that hangs, a wall that swallows everything.
    if (state === "silent") return;
    const far = connect(there.port, there.host);
    far.on("error", () => near.destroy()).on("close", () => near.destroy());
    near.on("close", () => far.destroy());
    near.pipe(far).pipe(near);
  });
  const hangUp = () => {
    for (const socket of open) socket.destroy();
  };
  // The port is known at once, because nobody has to wait for `listen` on this machine.
  server.listen(0, "127.0.0.1");
  const ready = new Promise<number>((done) =>
    server.once("listening", () => done((server.address() as { port: number }).port)),
  );
  return {
    async ready(): Promise<(databaseUrl: string) => string> {
      const port = await ready;
      return (databaseUrl) => {
        const url = new URL(databaseUrl);
        there = { host: url.hostname, port: Number(url.port || 5432) };
        url.hostname = "127.0.0.1";
        url.port = String(port);
        return url.href;
      };
    },
    /** Every connection breaks, and no new one opens. */
    cut() {
      state = "cut";
      hangUp();
    },
    /** Every connection breaks, and a new one opens and never answers. */
    fallSilent() {
      state = "silent";
      hangUp();
    },
    mend() {
      state = "well";
      hangUp();
    },
    async close() {
      hangUp();
      await new Promise((done) => server.close(done));
    },
  };
}
export type Line = ReturnType<typeof openLine>;
