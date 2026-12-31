// Runs one call of the player's function against a fresh database.
(() => {
  function compile(code, fnName) {
    const factory = new Function(
      `"use strict";\n${code}\n;return typeof ${fnName} === "function" ? ${fnName} : null;`,
    );
    const fn = factory();
    if (!fn) throw new Error(`Your code needs a function called ${fnName}.`);
    return fn;
  }

  function makeDb(SQL, log) {
    const db = new SQL.Database();
    db.run(globalThis.HMC.SEED);
    const query = async (sql, params = []) => {
      log.push({ sql: String(sql), params: [...params] });
      const statement = db.prepare(String(sql));
      try {
        statement.bind(params);
        const out = [];
        while (statement.step()) out.push(statement.getAsObject());
        return out;
      } finally {
        statement.free();
      }
    };
    return {
      api: { query, get: async (sql, params) => (await query(sql, params))[0] ?? null },
      close: () => db.close(),
    };
  }

  async function runCall(SQL, level, code, args) {
    const log = [];
    let database;
    try {
      const fn = compile(code, level.fn);
      if (level.kind === 'html') {
        return { value: String(await fn(...args)), log };
      }
      database = makeDb(SQL, log);
      return { value: (await fn(database.api, ...args)) ?? null, log };
    } catch (error) {
      return { value: null, log, error: String(error?.message || error) };
    } finally {
      database?.close();
    }
  }

  // `execute` performs one call; `render` (HTML levels only) turns markup into { executed, text }.
  async function runLevel(level, execute, render) {
    const attempt = async (test) => {
      const run = await execute(test.args);
      let result = run.value;
      if (level.kind === 'html' && !run.error) result = await render(run.value);
      return { run, result };
    };

    const attacks = [];
    for (const attack of level.attacks) {
      const { run, result } = await attempt(attack);
      const breached = !run.error && attack.hit(result);
      attacks.push({
        id: attack.id, name: attack.name, say: attack.say, args: attack.args, inputs: attack.inputs,
        breached, loot: breached ? attack.loot(result) : null,
        log: run.log, html: level.kind === 'html' ? run.value : null, error: run.error || null,
      });
    }

    const legit = [];
    for (const test of level.legit) {
      const { run, result } = await attempt(test);
      legit.push({ label: test.label, ok: !run.error && !!test.ok(result), error: run.error || null });
    }

    return {
      attacks,
      legit,
      beaten: attacks.every((a) => !a.breached) && legit.every((t) => t.ok),
    };
  }

  globalThis.HMC = Object.assign(globalThis.HMC || {}, { compile, runCall, runLevel });
})();
