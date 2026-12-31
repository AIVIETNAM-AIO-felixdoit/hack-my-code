// Main-thread side: talks to the worker, and runs HTML output in a locked-down iframe.
(() => {
  const TIMEOUT_MS = 3000;
  let worker = null;
  let workerReady = null;
  let nextId = 0;

  function start() {
    worker = new Worker('js/worker.js');
    workerReady = new Promise((resolve, reject) => {
      worker.addEventListener('message', function onReady({ data }) {
        if (!data.ready) return;
        worker.removeEventListener('message', onReady);
        resolve();
      });
      worker.addEventListener('error', () => reject(new Error('The sandbox failed to load.')), { once: true });
    });
  }

  async function execute(levelId, code, args) {
    if (!worker) start();
    await workerReady;
    const id = ++nextId;
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        worker.terminate();
        worker = null;
        resolve({ value: null, log: [], timedOut: true, error: 'Your code took too long (infinite loop?).' });
      }, TIMEOUT_MS);
      const listener = ({ data }) => {
        if (data.id !== id) return;
        clearTimeout(timer);
        worker.removeEventListener('message', listener);
        resolve(data.run);
      };
      worker.addEventListener('message', listener);
      worker.postMessage({ id, levelId, code, args });
    });
  }

  // allow-scripts WITHOUT allow-same-origin: injected scripts really run, but cannot touch this page,
  // and the CSP stops them from reaching the network.
  function render(html) {
    return new Promise((resolve) => {
      const token = `t${Date.now()}${Math.random().toString(36).slice(2)}`;
      const frame = document.createElement('iframe');
      frame.setAttribute('sandbox', 'allow-scripts');
      frame.hidden = true;
      let executed = false;
      let text = '';
      const listener = ({ data, source }) => {
        if (source !== frame.contentWindow || data?.token !== token) return;
        if (data.type === 'hit') executed = true;
        if (data.type === 'text') text = data.text;
      };
      window.addEventListener('message', listener);
      const probe = `
        const say = (m) => parent.postMessage({ token: '${token}', ...m }, '*');
        window.steal = window.alert = () => say({ type: 'hit' });
        window.addEventListener('load', () => say({ type: 'text', text: document.getElementById('out').innerText || document.getElementById('out').textContent }));
      `;
      frame.srcdoc = `<!doctype html><meta charset="utf-8">
        <meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'">
        <script>${probe}<\/script><div id="out">${html}</div>`;
      document.body.appendChild(frame);
      setTimeout(() => {
        window.removeEventListener('message', listener);
        frame.remove();
        resolve({ executed, text });
      }, 350);
    });
  }

  globalThis.HMC = Object.assign(globalThis.HMC || {}, {
    run: (level, code) => {
      // One timeout is enough: do not make the player wait for every remaining attack.
      let stuck = null;
      return globalThis.HMC.runLevel(level, async (args) => {
        if (stuck) return stuck;
        const run = await execute(level.id, code, args);
        if (run.timedOut) stuck = run;
        return run;
      }, render);
    },
  });
})();
