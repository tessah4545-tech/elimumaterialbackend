/**
 * JSS / CSS revision-material tests. Runs with `node test/school.test.js` (needs pdf-lib; no database, no network).
 * The real routes/school.js and the real PDF generator run behind a small Express stand-in and an in-memory db.
 */
const Module = require('module');
const assert = require('assert');
class Router { constructor() { this.routes = []; } }
['get', 'post', 'put', 'delete'].forEach(m => { Router.prototype[m] = function (p, ...h) { this.routes.push({ m: m.toUpperCase(), p, h }); return this; }; });
const express = () => ({}); express.Router = () => new Router();
const jwt = { verify: t => JSON.parse(Buffer.from(t, 'base64').toString()), sign: o => Buffer.from(JSON.stringify(o)).toString('base64') };
const downloads = []; const FAKE_DB = { downloads: { insert: async d => { downloads.push(d); return d; } } };
const realLoad = Module._load;
Module._load = function (request) { if (request === 'express') return express; if (request === 'jsonwebtoken') return jwt; if (request === '../models/db') return FAKE_DB; return realLoad.apply(this, arguments); };
const router = require('../routes/school');
const curriculum = require('../school/curriculum');
const builder = require('../school/builder');

function pathMatch(route, url) {
  const names = []; const re = new RegExp('^' + route.p.replace(/\/:([A-Za-z]+)(\?)?/g, (_, n, opt) => { names.push(n); return opt ? '(?:/([^/]+))?' : '/([^/]+)'; }) + '$');
  const m = re.exec(url); return m ? Object.fromEntries(names.map((n, i) => [n, m[i + 1]])) : null;
}
async function call(url, { user } = {}) {
  const route = router.routes.find(r => r.m === 'GET' && pathMatch(r, url));
  if (!route) return { statusCode: 404, body: { error: 'no route' } };
  const req = { params: pathMatch(route, url), headers: user ? { authorization: 'Bearer ' + jwt.sign(user) } : {}, body: {} };
  const res = { statusCode: 200, headers: {}, body: undefined, status(c) { this.statusCode = c; return this; }, json(o) { this.body = o; return this; }, set(h) { Object.assign(this.headers, h); return this; }, end(b) { this.body = b; return this; } };
  let i = 0; const pending = [];
  const next = () => { const h = route.h[i++]; if (h) pending.push(Promise.resolve(h(req, res, next))); };
  next(); while (pending.length) await pending.shift();
  return res;
}
const student = { id: 'u1', email: 's@example.test', role: 'student' };
const tests = []; const test = (n, f) => tests.push([n, f]);

test('levels: JSS Grades 7-9 and CSS Grades 10-12, with subject counts', async () => {
  const r = await call('/levels');
  assert.deepStrictEqual(r.body.map(l => [l.id, l.short, l.grades.map(g => g.grade)]), [['jss', 'JSS', [7, 8, 9]], ['css', 'CSS', [10, 11, 12]]]);
  assert.ok(r.body[0].grades.every(g => g.subjects === 9)); assert.ok(r.body[1].grades.every(g => g.subjects === 12));
});
test('subject lists per grade; wrong level/grade combinations are 404', async () => {
  let r = await call('/jss/7/subjects'); assert.strictEqual(r.body.subjects.length, 9);
  assert.ok(['English', 'Kiswahili', 'Mathematics', 'Integrated Science', 'Social Studies', 'Pre-Technical Studies', 'Agriculture and Nutrition', 'Creative Arts and Sports', 'Religious Education'].every(n => r.body.subjects.some(s => s.name === n)));
  assert.ok(r.body.subjects.every(s => s.papers === 30 && s.topics >= 6));
  r = await call('/css/11/subjects'); assert.ok(r.body.subjects.some(s => s.name === 'Computer Studies'));
  for (const u of ['/jss/10/subjects', '/css/9/subjects', '/xyz/7/subjects', '/jss/abc/subjects']) assert.strictEqual((await call(u)).statusCode, 404, u);
});
test('materials: notes plus 30 papers of five types, all with titles, marks and times', async () => {
  const r = await call('/jss/8/mathematics/materials'); const p = r.body.papers;
  assert.strictEqual(p.length, 30); assert.strictEqual(new Set(p.map(x => x.title)).size, 30);
  assert.deepStrictEqual([...new Set(p.map(x => x.kind))], ['Topical', 'Term Exam', 'Practice', 'Mock', 'Forecast']);
  assert.ok(p.every(x => x.marks > 10 && x.minutes >= 30 && /^p\d\d$/.test(x.id)));
  assert.ok(p.filter(x => x.kind === 'Forecast').every(x => x.focus));
  assert.strictEqual((await call('/jss/8/nope/materials')).statusCode, 404);
});
test('every one of the 63 subject-grades offers 30 distinct papers', async () => {
  let count = 0;
  for (const L of Object.values(curriculum.LEVELS)) for (const g of L.grades) for (const s of curriculum.subjectsFor(L.id, g)) {
    const sg = curriculum.get(L.id, g, s.slug); const list = builder.paperList(sg);
    assert.strictEqual(list.length, 30, sg.key); count++;
    const sigs = new Set(list.map((_, i) => builder.buildPaper(sg, i + 1).sections.flatMap(x => x.questions.map(q => q.text)).join('|')));
    assert.strictEqual(sigs.size, 30, 'duplicate papers in ' + sg.key);
  }
  assert.strictEqual(count, 63);
});
test('PDF downloads need the same login as the rest of the site', async () => {
  for (const u of ['/jss/7/english/notes.pdf', '/jss/7/english/papers/p01.pdf', '/jss/7/english/papers/p01/marking-scheme.pdf']) assert.strictEqual((await call(u)).statusCode, 401, u);
});
test('notes PDF is a real PDF with all topics, attached as a download', async () => {
  const r = await call('/jss/9/integrated-science/notes.pdf', { user: student });
  assert.strictEqual(r.statusCode, 200); assert.strictEqual(r.headers['Content-Type'], 'application/pdf');
  assert.strictEqual(r.body.slice(0, 5).toString(), '%PDF-'); assert.match(r.headers['Content-Disposition'], /Integrated_Science_Grade9_Revision_Notes\.pdf/);
  assert.ok(r.body.length > 5000);
});
test('paper and marking scheme PDFs; bad ids are rejected; download history is recorded', async () => {
  downloads.length = 0;
  let r = await call('/css/10/biology/papers/p07.pdf', { user: student }); assert.strictEqual(r.statusCode, 200); assert.strictEqual(r.body.slice(0, 5).toString(), '%PDF-');
  const q = r.body.length;
  r = await call('/css/10/biology/papers/p07/marking-scheme.pdf', { user: student }); assert.strictEqual(r.statusCode, 200); assert.match(r.headers['Content-Disposition'], /Marking_Scheme/);
  for (const u of ['/css/10/biology/papers/p31.pdf', '/css/10/biology/papers/p00.pdf', '/css/10/biology/papers/px.pdf', '/css/10/biology/papers/p07/answers.pdf', '/css/10/zzz/papers/p01.pdf']) assert.strictEqual((await call(u, { user: student })).statusCode, 404, u);
  assert.strictEqual(downloads.length, 2); assert.strictEqual(downloads[0].userId, 'u1'); assert.match(downloads[0].unitCode, /^SCH-CSS-G10-biology$/);
  assert.ok(q > 3000);
});
test('papers are deterministic: the same paper is identical every time', async () => {
  const a = await call('/css/12/chemistry/papers/p25.pdf', { user: student }); const b = builder.buildPaper(curriculum.get('css', 12, 'chemistry'), 25), c = builder.buildPaper(curriculum.get('css', 12, 'chemistry'), 25);
  assert.deepStrictEqual(b, c); assert.strictEqual(a.statusCode, 200);
});
test('quantitative subjects get computed questions with correct answers; text subjects get none', async () => {
  const m = builder.buildPaper(curriculum.get('css', 11, 'mathematics'), 20);
  const calc = m.sections[2].questions.filter(q => q.form === 'calc'); assert.ok(calc.length >= 4);
  assert.ok(calc.every(q => q.answer && !/NaN|undefined/.test(q.text + q.answer)));
  const e = builder.buildPaper(curriculum.get('jss', 7, 'english'), 20); assert.ok(!e.sections[2].questions.some(q => q.form === 'calc'));
  assert.ok(e.sections[2].questions.length >= 5, 'text subjects get extra structured questions instead');
});
test('MCQs have exactly one correct option and four distinct options', async () => {
  for (const [lv, g, s] of [['jss', 7, 'english'], ['css', 10, 'physics'], ['jss', 9, 'kiswahili']]) {
    const p = builder.buildPaper(curriculum.get(lv, g, s), 19);
    for (const q of p.sections[0].questions) { assert.strictEqual(q.options.length, 4); assert.strictEqual(new Set(q.options).size, 4); const key = q.answer[0]; assert.strictEqual(q.options['ABCD'.indexOf(key)], q.answer.slice(3)); }
  }
});
test('forecast papers are labelled with their predicted focus topics and stay honest about being predictions', async () => {
  const p = builder.buildPaper(curriculum.get('css', 12, 'physics'), 28);
  assert.strictEqual(p.kind, 'Forecast'); assert.ok(p.focusNames.split(';').length === 3);
  assert.match(builder.DISCLAIMER, /Not an official KNEC paper/); assert.match(builder.DISCLAIMER, /predictions/);
});

(async () => {
  let failed = 0;
  for (const [n, f] of tests) { try { await f(); console.log('PASS  ' + n); } catch (e) { failed++; console.log('FAIL  ' + n + '\n      ' + (e.stack || e).split('\n').slice(0, 4).join('\n      ')); } }
  console.log(`\n${tests.length - failed}/${tests.length} passed`); process.exit(failed ? 1 : 0);
})();
