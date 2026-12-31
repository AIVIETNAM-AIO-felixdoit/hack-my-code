(() => {
  const $ = (id) => document.getElementById(id);
  const { LEVELS } = HMC;
  const store = {
    get: (key, fallback) => { try { return JSON.parse(localStorage.getItem(`hmc.${key}`)) ?? fallback; } catch { return fallback; } },
    set: (key, value) => { try { localStorage.setItem(`hmc.${key}`, JSON.stringify(value)); } catch { /* private mode */ } },
  };

  let level = LEVELS.find((l) => l.id === store.get('level')) || LEVELS[0];
  let lastReport = null;
  let busy = false;
  let skip = false;
  const beaten = new Set(store.get('beaten', []));

  // Everything that came from the player or an attacker goes in with textContent, never innerHTML.
  function el(tag, attrs = {}, ...children) {
    const node = document.createElement(tag);
    for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, value);
    node.append(...children.filter((c) => c !== null && c !== undefined && c !== false));
    return node;
  }

  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, skip || reduceMotion ? 0 : ms));

  function drawGutter() {
    const lines = $('code').value.split('\n').length;
    $('gutter').textContent = Array.from({ length: lines }, (_, i) => i + 1).join('\n');
    $('code').rows = Math.max(lines, 10);
  }

  function setCode(code) {
    $('code').value = code;
    store.set(`code.${level.id}`, code);
    drawGutter();
  }

  function drawNav() {
    $('levels').replaceChildren(...LEVELS.map((l, i) => {
      const button = el('button', { type: 'button' },
        el('span', { class: 'num' }, String(i + 1)),
        el('span', {}, l.title),
        beaten.has(l.id) ? el('span', { class: 'done' }, 'SECURED') : null);
      if (l === level) button.setAttribute('aria-current', 'true');
      button.onclick = () => { if (!busy) open(l); };
      return button;
    }));
    $('score').textContent = `${beaten.size} / ${LEVELS.length} secured`;
  }

  function clearStage() {
    lastReport = null;
    $('empty').hidden = false;
    $('verdict').hidden = true;
    $('legit').hidden = true;
    $('coach').hidden = true;
    $('attacks').replaceChildren();
    $('coach-out').replaceChildren();
  }

  function open(next) {
    level = next;
    store.set('level', level.id);
    $('owasp').textContent = `${level.vuln} · ${level.owasp}`;
    $('title').textContent = level.title;
    $('story').textContent = level.story;
    $('filename').textContent = `${level.fn}.js`;
    $('note').hidden = true;
    setCode(store.get(`code.${level.id}`, level.starter));
    drawNav();
    clearStage();
  }

  const callText = (args) => `${level.fn}(${(level.kind === 'db' ? ['db', ...args.map((a) => JSON.stringify(a))] : args.map((a) => JSON.stringify(a))).join(', ')})`;

  // SQL with the attacker's characters painted red wherever they became part of the program.
  function sqlView(entry, inputs) {
    const pre = el('pre', { class: 'sql' });
    let rest = entry.sql;
    let injected = false;
    for (const input of inputs) {
      const at = rest.indexOf(input);
      if (at < 0) continue;
      pre.append(rest.slice(0, at), el('mark', {}, input));
      rest = rest.slice(at + input.length);
      injected = true;
    }
    pre.append(rest);
    const box = el('div', {}, el('p', { class: 'label' }, injected ? 'Your database received this (red was typed by the attacker)' : 'Your database received'), pre);
    if (entry.params.length) {
      box.append(el('p', { class: 'params' }, 'Sent separately, as plain data: ', el('code', {}, JSON.stringify(entry.params))));
    }
    return box;
  }

  async function type(node, text) {
    const step = Math.max(1, Math.ceil(text.length / 40));
    for (let i = step; i < text.length + step; i += step) {
      node.textContent = text.slice(0, i);
      await wait(16);
    }
  }

  async function showAttack(attack, index) {
    const call = el('code', {});
    const card = el('li', { class: 'card' },
      el('p', { class: 'kicker' }, `Attack ${index + 1} of ${level.attacks.length}`),
      el('h3', {}, attack.name),
      el('p', { class: 'say' }, attack.say),
      el('pre', { class: 'call' }, call));
    $('attacks').append(card);
    card.scrollIntoView({ block: 'nearest', behavior: reduceMotion ? 'auto' : 'smooth' });
    await type(call, callText(attack.args));
    await wait(250);

    if (attack.log.length) card.append(sqlView(attack.log.at(-1), attack.inputs));
    if (attack.html !== null) card.append(el('p', { class: 'label' }, 'Your function produced this HTML'), el('pre', { class: 'sql' }, attack.html));
    await wait(450);

    card.classList.add(attack.breached ? 'breached' : 'blocked');
    card.append(el('div', { class: 'stamp' }, attack.breached ? 'BREACHED' : 'BLOCKED'));
    if (attack.loot) card.append(el('p', { class: 'loot' }, attack.loot));
    if (attack.error) card.append(el('p', { class: 'error' }, `Your code threw: ${attack.error}`));
    if (attack.breached && !skip && !reduceMotion) {
      document.body.classList.add('shake');
      setTimeout(() => document.body.classList.remove('shake'), 400);
    }
    await wait(700);
  }

  function showVerdict(report) {
    const breached = report.attacks.filter((a) => a.breached).length;
    const broken = report.legit.filter((t) => !t.ok).length;
    const verdict = $('verdict');
    let headline;
    let detail;
    if (report.beaten) {
      headline = 'Secured.';
      detail = level.lesson;
    } else if (breached) {
      headline = `Hacked ${breached} of ${report.attacks.length} ways.`;
      detail = 'Edit your code on the left, then attack again. The same attacks will replay.';
    } else {
      headline = 'Safe, but broken.';
      detail = `No attack got through, yet ${broken} thing${broken === 1 ? '' : 's'} your real users need stopped working.`;
    }
    verdict.className = `verdict ${report.beaten ? 'good' : 'bad'}`;
    verdict.replaceChildren(el('h2', {}, headline), el('p', {}, detail));
    verdict.hidden = false;
    verdict.scrollIntoView({ block: 'start', behavior: reduceMotion ? 'auto' : 'smooth' });
  }

  async function attack() {
    if (busy) return;
    busy = true;
    skip = false;
    $('attack').textContent = 'Skip animation';
    clearStage();
    $('empty').hidden = true;
    const code = $('code').value;
    try {
      const report = await HMC.run(level, code);
      for (const [index, result] of report.attacks.entries()) await showAttack(result, index);
      $('legit').replaceChildren(
        el('h3', {}, 'Can your real users still use it?'),
        el('ul', {}, ...report.legit.map((t) => el('li', { class: t.ok ? 'ok' : 'no' }, `${t.ok ? 'Yes' : 'No'}: ${t.label}${t.error ? ` (${t.error})` : ''}`))));
      $('legit').hidden = false;
      lastReport = { ...report, code };
      if (report.beaten) beaten.add(level.id); else beaten.delete(level.id);
      store.set('beaten', [...beaten]);
      drawNav();
      showVerdict(report);
      $('coach').hidden = false;
    } catch (error) {
      $('empty').hidden = false;
      note(error.message);
    } finally {
      busy = false;
      $('attack').textContent = lastReport && !lastReport.beaten ? 'Replay the attacks' : 'Attack my code';
    }
  }

  function note(text, target = 'note') {
    $(target).textContent = text;
    $(target).hidden = false;
  }

  async function ask(path, body) {
    const response = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || `Request failed (${response.status}).`);
    return data;
  }

  const summary = () => ({
    levelId: level.id,
    code: lastReport.code,
    attacks: lastReport.attacks.map((a) => ({ name: a.name, input: a.args, breached: a.breached })),
    legit: lastReport.legit.map((t) => ({ label: t.label, ok: t.ok })),
  });

  async function coach(path, button, source) {
    if (!lastReport) return;
    const out = $('coach-out');
    button.disabled = true;
    out.replaceChildren(el('p', { class: 'label' }, `Asking ${source}...`));
    try {
      const { text } = await ask(path, summary());
      out.replaceChildren(el('p', { class: 'label' }, `${source} says`), el('p', { class: 'answer' }, text));
    } catch (error) {
      out.replaceChildren(
        el('p', { class: 'label' }, `${source} is unavailable: ${error.message}`),
        el('p', { class: 'label' }, 'Built-in lesson for this level'),
        el('p', { class: 'answer' }, level.lesson));
    } finally {
      button.disabled = false;
    }
  }

  $('attack').onclick = () => { if (busy) skip = true; else attack(); };
  $('hint').onclick = () => note(level.hint);
  $('fix').onclick = () => { setCode(level.solution); note('This is one correct fix. Attack it and see.'); };
  $('reset').onclick = () => { setCode(level.starter); $('note').hidden = true; clearStage(); $('attack').textContent = 'Attack my code'; };
  $('explain').onclick = (e) => coach('/api/explain', e.currentTarget, 'Gemma');
  $('debrief').onclick = (e) => coach('/api/debrief', e.currentTarget, 'Snowflake Cortex');
  $('own').onclick = () => { $('own-note').hidden = true; $('own-dialog').showModal(); };
  $('own-go').onclick = async () => {
    const source = $('own-code').value.trim();
    if (!source) return note('Paste some code first.', 'own-note');
    $('own-go').disabled = true;
    note('Gemma is converting your code...', 'own-note');
    try {
      const { code } = await ask('/api/adapt', { levelId: level.id, source });
      setCode(code);
      clearStage();
      $('own-dialog').close();
      note('Converted by Gemma. Check that it still matches what your original does, then attack it.');
    } catch (error) {
      note(error.message, 'own-note');
    } finally {
      $('own-go').disabled = false;
    }
  };

  $('code').addEventListener('input', () => { store.set(`code.${level.id}`, $('code').value); drawGutter(); });
  $('code').addEventListener('keydown', (event) => {
    if (event.key === 'Tab' && !event.shiftKey) {
      event.preventDefault();
      const box = event.currentTarget;
      box.setRangeText('  ', box.selectionStart, box.selectionEnd, 'end');
      box.dispatchEvent(new Event('input'));
    }
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) attack();
  });

  open(level);
})();
