module.exports = async () => {
  for (const { pid } of globalThis.stages) process.kill(-pid, "SIGTERM");
};
