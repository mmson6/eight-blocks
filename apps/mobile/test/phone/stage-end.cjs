module.exports = () => {
  for (const { pid } of globalThis.stages) {
    try {
      process.kill(-pid);
    } catch {
      // It has gone by itself, for example because one of an interrupted run still stood at its address.
    }
  }
};
