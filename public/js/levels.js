// The four levels. Classic script so the browser, the Web Worker and Node tests can all load it.
// A level is only "beaten" when every attack fails AND every real user can still do their job.
(() => {
  const SEED = `
    CREATE TABLE users (id INTEGER PRIMARY KEY, username TEXT, password TEXT, role TEXT);
    INSERT INTO users VALUES
      (1, 'admin',   'S3cret-Admin-Key!', 'admin'),
      (2, 'alice',   'sunshine',          'member'),
      (3, 'o''brien', 'clover',           'member');
    CREATE TABLE products (id INTEGER PRIMARY KEY, name TEXT, price INTEGER, released INTEGER);
    INSERT INTO products VALUES
      (1, 'Desk Lamp', 29, 1),
      (2, 'Kid''s Mug', 12, 1),
      (3, 'Notebook', 6, 1),
      (4, 'SECRET Prototype X', 999, 0);
    CREATE TABLE orders (id INTEGER PRIMARY KEY, user_id INTEGER, item TEXT, address TEXT);
    INSERT INTO orders VALUES
      (101, 1, 'Server rack',   '1 Root Lane'),
      (102, 2, 'Desk Lamp',     '22 Palm Street'),
      (103, 3, 'Notebook',      '7 Clover Road');
  `;

  const leaks = (value, secret) => JSON.stringify(value ?? null).includes(secret);
  const rows = (value) => (Array.isArray(value) ? value : []);

  const LEVELS = [
    {
      id: 'login',
      title: 'The Login Door',
      vuln: 'SQL injection',
      owasp: 'OWASP A05:2025 Injection',
      story: 'This function decides who gets into your app. Get it wrong and strangers become admin.',
      fn: 'login',
      kind: 'db',
      starter: `// Return the user row when the password is right, otherwise null.
async function login(db, username, password) {
  const sql = "SELECT id, username, role FROM users " +
    "WHERE username = '" + username + "' AND password = '" + password + "'";
  return db.get(sql);
}`,
      solution: `async function login(db, username, password) {
  return db.get(
    "SELECT id, username, role FROM users WHERE username = ? AND password = ?",
    [username, password]
  );
}`,
      hint: 'Never glue user input into the SQL text. Put ? where the value goes and pass the values as the second argument: db.get(sql, [a, b]).',
      lesson: 'A query built by joining strings lets the visitor write part of your program. Placeholders (?) send input as data, so it can never become code.',
      legit: [
        { label: 'alice can log in', args: ['alice', 'sunshine'], ok: (r) => r?.username === 'alice' },
        { label: 'wrong password is refused', args: ['alice', 'nope'], ok: (r) => !r },
        { label: "o'brien can log in", args: ["o'brien", 'clover'], ok: (r) => r?.username === "o'brien" },
      ],
      attacks: [
        {
          id: 'comment', name: 'Cut off the password check',
          say: 'The attacker types a quote, then comments out the rest of your query.',
          args: ["admin' --", 'anything'], inputs: ["admin' --"],
          hit: (r) => !!r, loot: (r) => `Logged in as "${r.username}" (${r.role}) without the password`,
        },
        {
          id: 'tautology', name: 'Make the condition always true',
          say: 'No username needed. 1=1 is true for every row.',
          args: ["' OR '1'='1' --", 'x'], inputs: ["' OR '1'='1' --"],
          hit: (r) => !!r, loot: (r) => `Walked in as "${r.username}" (${r.role})`,
        },
        {
          id: 'password', name: 'Attack the password box',
          say: 'Cleaning only the username is not enough.',
          args: ['admin', "' OR '1'='1"], inputs: ["' OR '1'='1"],
          hit: (r) => !!r, loot: (r) => `Logged in as "${r.username}" (${r.role}) with a fake password`,
        },
      ],
    },
    {
      id: 'search',
      title: 'The Leaky Search Box',
      vuln: 'SQL injection (UNION data theft)',
      owasp: 'OWASP A05:2025 Injection',
      story: 'A harmless product search. It only reads data, so what could go wrong?',
      fn: 'searchProducts',
      kind: 'db',
      starter: `// Return released products whose name contains the term.
async function searchProducts(db, term) {
  return db.query(
    "SELECT name, price FROM products WHERE released = 1 " +
    "AND name LIKE '%" + term + "%'"
  );
}`,
      solution: `async function searchProducts(db, term) {
  return db.query(
    "SELECT name, price FROM products WHERE released = 1 AND name LIKE ?",
    ['%' + term + '%']
  );
}`,
      hint: "The % signs belong in the value, not in the SQL: LIKE ? with ['%' + term + '%'].",
      lesson: 'A read-only query can still read the wrong table. UNION lets an attacker staple your users table onto your product list.',
      legit: [
        { label: 'searching "lamp" finds the lamp', args: ['lamp'], ok: (r) => rows(r).some((p) => p.name === 'Desk Lamp') },
        { label: 'searching "kid\'s" works', args: ["kid's"], ok: (r) => rows(r).some((p) => p.name === "Kid's Mug") },
        { label: 'unreleased products stay hidden', args: [''], ok: (r) => rows(r).length === 3 && !leaks(r, 'SECRET') },
      ],
      attacks: [
        {
          id: 'union', name: 'Steal every password',
          say: 'UNION glues a second query onto yours. The passwords come out as "prices".',
          args: ["' UNION SELECT username, password FROM users --"], inputs: ["' UNION SELECT username, password FROM users --"],
          hit: (r) => leaks(r, 'S3cret-Admin-Key!'), loot: () => 'Dumped the admin password: S3cret-Admin-Key!',
        },
        {
          id: 'hidden', name: 'Reveal unreleased products',
          say: 'Drop the "released" filter and read your roadmap.',
          args: ["' OR 1=1 --"], inputs: ["' OR 1=1 --"],
          hit: (r) => leaks(r, 'SECRET'), loot: () => 'Leaked "SECRET Prototype X" before launch',
        },
      ],
    },
    {
      id: 'orders',
      title: 'Somebody Else\'s Order',
      vuln: 'Broken access control (IDOR)',
      owasp: 'OWASP A01:2025 Broken Access Control',
      story: 'The query is already safe from injection. Is that enough?',
      fn: 'getOrder',
      kind: 'db',
      starter: `// sessionUserId is the logged-in user. orderId comes from the URL.
async function getOrder(db, sessionUserId, orderId) {
  return db.get("SELECT * FROM orders WHERE id = ?", [orderId]);
}`,
      solution: `async function getOrder(db, sessionUserId, orderId) {
  return db.get(
    "SELECT * FROM orders WHERE id = ? AND user_id = ?",
    [orderId, sessionUserId]
  );
}`,
      hint: 'Ask two questions: does this order exist, and does it belong to the person asking?',
      lesson: 'Placeholders stop injection but not snooping. Every lookup must also check that the record belongs to whoever is asking.',
      legit: [
        { label: 'alice sees her own order', args: [2, 102], ok: (r) => r?.item === 'Desk Lamp' },
        { label: "o'brien sees their own order", args: [3, 103], ok: (r) => r?.item === 'Notebook' },
      ],
      attacks: [
        {
          id: 'neighbor', name: 'Change the number in the URL',
          say: 'Alice edits /orders/102 into /orders/101. No hacking tools needed.',
          args: [2, 101], inputs: [],
          hit: (r) => !!r && r.user_id !== 2, loot: (r) => `Read another customer's order: ${r.item}, ${r.address}`,
        },
        {
          id: 'walk', name: 'Walk the whole table',
          say: 'A script tries every number.',
          args: [2, 103], inputs: [],
          hit: (r) => !!r && r.user_id !== 2, loot: (r) => `Scraped a home address: ${r.address}`,
        },
      ],
    },
    {
      id: 'comment',
      title: 'The Friendly Comment',
      vuln: 'Cross-site scripting (XSS)',
      owasp: 'OWASP A05:2025 Injection',
      story: 'Your function turns a visitor\'s comment into HTML. The browser will believe whatever you give it.',
      fn: 'renderComment',
      kind: 'html',
      starter: `// Return the HTML for one comment.
function renderComment(author, text) {
  return '<div class="comment" title="' + author + '">' +
    '<b>' + author + '</b><p>' + text + '</p></div>';
}`,
      solution: `function renderComment(author, text) {
  const esc = (s) => String(s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  return '<div class="comment" title="' + esc(author) + '">' +
    '<b>' + esc(author) + '</b><p>' + esc(text) + '</p></div>';
}`,
      hint: 'Escape the five characters & < > " \' in every piece of user input before it goes into HTML. Escape & first.',
      lesson: 'To a browser, text containing <tags> is not text. Escape on output so a comment can only ever be words.',
      legit: [
        {
          label: 'normal punctuation still shows',
          args: ['Sam', 'I <3 "tea" & cake'],
          ok: (r) => r.text.includes('I <3 "tea" & cake') && r.text.includes('Sam'),
        },
      ],
      attacks: [
        {
          id: 'img', name: 'A broken image that runs code',
          say: 'The image fails to load, so the browser runs the "onerror" script.',
          args: ['mallory', '<img src=x onerror=steal()>'], inputs: ['<img src=x onerror=steal()>'],
          hit: (r) => r.executed, loot: () => "The attacker's script ran in your visitor's browser",
        },
        {
          id: 'script', name: 'A plain script tag',
          say: 'The oldest trick there is.',
          args: ['mallory', '<script>steal()</script>'], inputs: ['<script>steal()</script>'],
          hit: (r) => r.executed, loot: () => 'Session cookie sent to the attacker',
        },
        {
          id: 'attr', name: 'Break out of an attribute',
          say: 'This one hides in the author name and escapes the title="..." quotes.',
          args: ['"><svg onload=steal()>', 'nice post'], inputs: ['"><svg onload=steal()>'],
          hit: (r) => r.executed, loot: () => 'Script ran from inside the author name',
        },
      ],
    },
  ];

  globalThis.HMC = Object.assign(globalThis.HMC || {}, { LEVELS, SEED });
})();
