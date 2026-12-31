// The player's code runs here, off the page, so an infinite loop can be killed.
importScripts('../vendor/sql-wasm.js', 'levels.js', 'engine.js');

const ready = initSqlJs({ locateFile: (file) => `../vendor/${file}` });

self.onmessage = async ({ data }) => {
  const { id, levelId, code, args } = data;
  const SQL = await ready;
  const level = HMC.LEVELS.find((l) => l.id === levelId);
  const run = await HMC.runCall(SQL, level, code, args);
  try {
    self.postMessage({ id, run });
  } catch {
    self.postMessage({ id, run: { value: null, log: run.log, error: 'Return plain data (objects, arrays, strings).' } });
  }
};

ready.then(() => self.postMessage({ ready: true }));
