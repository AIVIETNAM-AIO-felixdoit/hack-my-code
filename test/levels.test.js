// Proves every level is honest: the starter code is hackable, the fix is not.
import test from 'node:test';
import assert from 'node:assert/strict';
import initSqlJs from 'sql.js';
import '../public/js/levels.js';
import '../public/js/engine.js';

const { LEVELS, runCall, runLevel } = globalThis.HMC;
const SQL = await initSqlJs();

// Node has no browser, so this stands in for the sandboxed iframe used on the page.
const render = async (html) => ({
  executed: /<(img|svg|script)\b/i.test(html),
  text: html.replace(/<[^>]*>/g, ' ')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&'),
});

const run = (level, code) => runLevel(level, (args) => runCall(SQL, level, code, args), render);

for (const level of LEVELS) {
  test(`${level.id}: every attack breaks the starter code`, async () => {
    const report = await run(level, level.starter);
    for (const attack of report.attacks) assert.ok(attack.breached, `${attack.id} did not breach`);
    assert.equal(report.beaten, false);
  });

  test(`${level.id}: the solution blocks attacks and keeps users working`, async () => {
    const report = await run(level, level.solution);
    for (const attack of report.attacks) assert.ok(!attack.breached, `${attack.id} still breaches`);
    for (const check of report.legit) assert.ok(check.ok, `legit failed: ${check.label} ${check.error ?? ''}`);
    assert.ok(report.beaten);
  });
}

test('returning nothing does not win', async () => {
  const report = await run(LEVELS[0], 'function login() { return null; }');
  assert.equal(report.beaten, false);
});

test('deleting quotes does not win', async () => {
  const code = `async function login(db, u, p) {
    const c = (s) => s.replace(/'/g, '');
    return db.get("SELECT * FROM users WHERE username='" + c(u) + "' AND password='" + c(p) + "'");
  }`;
  const report = await run(LEVELS[0], code);
  assert.equal(report.beaten, false);
});
