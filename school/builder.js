// Builds revision notes and 30 practice papers (with marking schemes) for every subject and grade.
// Everything is deterministic: paper N of a subject is always the same paper, and nothing is stored on disk.
const { rngFrom, hash32 } = require('./rng');
const gens = require('./generators');
const { Doc, C, clean } = require('./pdfdoc');

const DISCLAIMER = 'Practice material aligned to the Kenyan Competency Based Curriculum (KICD designs). Not an official KNEC paper. Forecast papers are study predictions, not real exam content.';
const PAPERS_PER_SUBJECT = 30;
const slugify = s => String(s).toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

// ---------------------------------------------------------------------------
// Question forms made from the notes (term :: explanation)
// ---------------------------------------------------------------------------
const lcFirst = s => s.charAt(0).toLowerCase() + s.slice(1);
function formsFor(fact, pool, rng) {
  const out = [];
  out.push({ form: 'define', marks: 2, text: `Explain what is meant by "${fact.term}".`, answer: fact.text });
  if (!fact.text.toLowerCase().includes(fact.term.toLowerCase().slice(0, Math.max(4, fact.term.length - 2)))) {
    out.push({ form: 'identify', marks: 1, text: `Name the term, idea or item described here: ${fact.text}`, answer: fact.term });
  }
  const others = rng.shuffle(pool.filter(f => f.text !== fact.text && f.text.length < 190)).slice(0, 3);
  if (others.length === 3 && fact.text.length < 190) {
    const opts = rng.shuffle([{ t: fact.text, ok: true }, ...others.map(f => ({ t: f.text, ok: false }))]);
    const L = ['A', 'B', 'C', 'D'], key = L[opts.findIndex(o => o.ok)];
    out.push({ form: 'mcq', marks: 1, text: `Which statement about "${fact.term}" is correct?`, options: opts.map(o => o.t), answer: `${key}. ${fact.text}` });
  }
  const other = pool.find(f => f.term !== fact.term && f.text !== fact.text);
  if (other) {
    const isTrue = rng.next() < 0.5;
    out.push({ form: 'tf', marks: 1, text: `True or False? ${fact.term}: ${isTrue ? fact.text : other.text}`, answer: isTrue ? 'True' : `False. Correct explanation: ${fact.text}` });
  }
  return out;
}

// ---------------------------------------------------------------------------
// The 30 papers of one subject in one grade
// ---------------------------------------------------------------------------
function paperPlan(n) {
  if (n <= 6) return { kind: 'Topical', k: n - 1 };
  if (n <= 12) return { kind: 'Term Exam', term: Math.floor((n - 7) / 2) + 1, set: (n - 7) % 2 ? 'B' : 'A' };
  if (n <= 18) return { kind: 'Practice', k: n - 12 };
  if (n <= 24) return { kind: 'Mock', k: n - 18 };
  return { kind: 'Forecast', k: n - 24 };
}
const SHAPE = {
  'Topical':   { a: 4,  b: 6,  desc: 1, gens: 3 },
  'Term Exam': { a: 10, b: 8,  desc: 2, gens: 4 },
  'Practice':  { a: 10, b: 10, desc: 2, gens: 4 },
  'Mock':      { a: 15, b: 12, desc: 3, gens: 5 },
  'Forecast':  { a: 15, b: 12, desc: 3, gens: 5 }
};

function hotTopics(sg) {
  const r = rngFrom('hot|' + sg.key);
  return sg.topics.map((t, i) => ({ i, w: t.facts.length + r.next() })).sort((x, y) => y.w - x.w).slice(0, 3).map(x => x.i);
}

function buildPaper(sg, n) {
  if (!Number.isInteger(n) || n < 1 || n > PAPERS_PER_SUBJECT) return null;
  const plan = paperPlan(n), shape = SHAPE[plan.kind], rng = rngFrom(`${sg.key}|paper|${n}`);
  const T = sg.topics.length, all = sg.topics.flatMap((t, ti) => t.facts.map(f => ({ ...f, ti })));
  let focus = null, title, focusNames = '';
  if (plan.kind === 'Topical') { focus = [plan.k % T]; title = `Topical Paper ${n}: ${sg.topics[focus[0]].name}`; }
  else if (plan.kind === 'Term Exam') { const b = ((plan.term - 1) * 2) % T; focus = [b, (b + 1) % T]; title = `Term ${plan.term} Examination, Set ${plan.set}`; }
  else if (plan.kind === 'Practice') { title = `Practice Paper ${plan.k}`; }
  else if (plan.kind === 'Mock') { title = `Mock Examination ${plan.k}`; }
  else { focus = hotTopics(sg); focusNames = focus.map(i => sg.topics[i].name).join('; '); title = `Forecast Paper ${plan.k}`; }

  const preferred = focus ? all.filter(f => focus.includes(f.ti)) : all;
  const used = new Set(), seen = new Set(), sections = [];
  const take = (count, form) => {
    const picked = [];
    const attempt = (pool) => {
      for (const f of rng.shuffle(pool)) {
        if (picked.length >= count) break;
        if (used.has(f.term + '|' + f.text)) continue;
        const opts = formsFor(f, all, rng).filter(q => form.includes(q.form)); if (!opts.length) continue;
        const q = rng.pick(opts); if (seen.has(q.text)) continue;
        seen.add(q.text); used.add(f.term + '|' + f.text); picked.push(q);
      }
    };
    attempt(plan.kind === 'Forecast' && rng.next() < 0.7 ? preferred : (plan.kind === 'Topical' ? preferred : all));
    if (picked.length < count) attempt(preferred);
    if (picked.length < count) attempt(all);
    if (picked.length < count) { used.clear(); attempt(all); }
    return picked;
  };
  const A = take(shape.a, ['mcq']), B = take(shape.b, ['define', 'identify', 'tf']);
  sections.push({ name: 'SECTION A: Multiple choice', instructions: 'Choose the correct answer A, B, C or D. Each question carries 1 mark.', questions: A });
  sections.push({ name: 'SECTION B: Short answers', instructions: 'Answer all questions in this section.', questions: B });
  // Section C: topic essays + calculations
  const C_ = [];
  const topicIdx = focus || rng.shuffle(sg.topics.map((_, i) => i));
  const hasGen = gens.generatorsFor(sg.subject, sg.grade).length > 0;
  const nDesc = shape.desc + (hasGen ? 0 : 2);
  const orderedTopics = (focus ? rng.shuffle(focus.concat(rng.shuffle(sg.topics.map((_, i) => i)))) : topicIdx).filter((v, i, a) => a.indexOf(v) === i);
  for (let i = 0; i < nDesc && i < orderedTopics.length; i++) {
    const t = sg.topics[orderedTopics[i]];
    C_.push({ form: 'describe', marks: t.facts.length * 2, text: `Write short notes on "${t.name}". Include at least ${t.facts.length} key points.`, answer: t.facts.map(f => `${f.term}: ${f.text}`).join('\n') });
  }
  if (hasGen) {
    const seenGen = new Set();
    for (let i = 0, guard = 0; i < shape.gens && guard < 60; guard++) { const g = gens.generate(sg.subject, sg.grade, rng); if (g && !seenGen.has(g.q) && !seen.has(g.q)) { seenGen.add(g.q); C_.push({ form: 'calc', marks: g.marks, text: g.q, answer: g.a }); i++; } }
  }
  sections.push({ name: 'SECTION C: Structured and calculation questions', instructions: 'Show all your working where calculations are required.', questions: C_ });

  let num = 0; sections.forEach(s => s.questions.forEach(q => { q.num = ++num; }));
  const totalMarks = sections.reduce((s, sec) => s + sec.questions.reduce((m, q) => m + q.marks, 0), 0);
  const minutes = Math.max(30, Math.ceil(totalMarks * 1.1 / 5) * 5);
  return { n, id: 'p' + String(n).padStart(2, '0'), kind: plan.kind, title, focusNames, totalMarks, minutes, questions: num, sections };
}

const metaCache = new Map();
function paperList(sg) {
  if (metaCache.has(sg.key)) return metaCache.get(sg.key);
  const list = [];
  for (let n = 1; n <= PAPERS_PER_SUBJECT; n++) { const p = buildPaper(sg, n); list.push({ n, id: p.id, title: p.title, kind: p.kind, focus: p.focusNames || null, marks: p.totalMarks, minutes: p.minutes, questions: p.questions }); }
  metaCache.set(sg.key, list); return list;
}

// ---------------------------------------------------------------------------
// PDFs
// ---------------------------------------------------------------------------
const headerFor = sg => `${sg.levelName} · Grade ${sg.grade} · ${sg.subject}`;
const gradeText = sg => `Grade ${sg.grade} (${sg.level === 'jss' ? 'Junior School' : 'Senior School'})`;

async function renderPaper(sg, paper, withAnswers) {
  const d = await Doc.create({ title: `${sg.subject} Grade ${sg.grade} - ${paper.title}${withAnswers ? ' - Marking Scheme' : ''}`, header: headerFor(sg), footer: DISCLAIMER });
  d.space(4);
  d.text(sg.subject.toUpperCase() + ' · ' + gradeText(sg), { size: 11, bold: true, color: C.muted, gap: 2 });
  d.text(paper.title + (withAnswers ? ' · MARKING SCHEME' : ''), { size: 19, bold: true, color: C.navy, gap: 4 });
  if (paper.focusNames) d.text('Predicted focus topics: ' + paper.focusNames, { size: 10, italic: true, color: C.amber, gap: 4 });
  d.box(`Time: ${paper.minutes} minutes     Total marks: ${paper.totalMarks}     Questions: ${paper.questions}     Type: ${paper.kind}`);
  if (!withAnswers) {
    d.text('Name: ____________________________   School: ______________________   Date: ____________', { size: 10, gap: 8 });
    d.text('Instructions: Answer ALL questions. Write your answers in the spaces provided. Show your working in calculations. Check your work before handing in.', { size: 10, italic: true, color: C.muted, gap: 6 });
  } else d.text('Award the marks shown. Accept any correct answer given in a learner\'s own words that carries the same meaning.', { size: 10, italic: true, color: C.muted, gap: 6 });
  for (const sec of paper.sections) {
    if (!sec.questions.length) continue;
    d.h2(sec.name); d.text(sec.instructions, { size: 9.5, italic: true, color: C.muted, gap: 6 });
    for (const q of sec.questions) {
      if (!withAnswers) {
        d.question(q.num, q.text, q.marks);
        if (q.options) q.options.forEach((o, i) => d.option('ABCD'[i], o));
        else d.answerLines(q.form === 'describe' ? Math.min(q.marks, 6) : q.form === 'calc' ? 3 : q.form === 'tf' ? 1 : q.marks > 1 ? 2 : 1);
        d.space(2);
      } else {
        d.question(q.num, q.text.length > 120 ? q.text.slice(0, 117) + '...' : q.text, q.marks);
        d.text('Answer: ' + q.answer, { size: 9.8, indent: 26, color: C.green, gap: 5 });
      }
    }
  }
  d.rule(); d.text(withAnswers ? `Total: ${paper.totalMarks} marks` : '*** END OF PAPER ***', { size: 10, bold: true, color: C.navy, gap: 2 });
  return d.finish();
}

async function renderNotes(sg) {
  const d = await Doc.create({ title: `${sg.subject} Grade ${sg.grade} - Revision Notes`, header: headerFor(sg), footer: DISCLAIMER });
  d.space(40);
  d.text(gradeText(sg).toUpperCase(), { size: 12, bold: true, color: C.muted, gap: 4 });
  d.text(sg.subject, { size: 30, bold: true, color: C.navy, gap: 4 });
  d.text('Summarised Revision Notes', { size: 16, color: C.amber, bold: true, gap: 14 });
  d.box(`Covers all ${sg.topics.length} topics of the ${sg.subject} syllabus for Grade ${sg.grade}. Use it with the ${PAPERS_PER_SUBJECT} practice papers for this subject.`);
  d.h2('Contents');
  sg.topics.forEach((t, i) => d.text(`${i + 1}.  ${t.name}`, { size: 11, gap: 1, indent: 8 }));
  d.space(4); d.text(`${sg.topics.length + 1}.  Key terms glossary`, { size: 11, gap: 1, indent: 8 }); d.text(`${sg.topics.length + 2}.  Revision checklist and exam tips`, { size: 11, gap: 10, indent: 8 });
  d.h2('How to revise with these notes');
  ['Read one topic at a time, then close the notes and say the key points aloud.', 'Answer the "Quick check" questions, then confirm your answers at the end of each topic.', 'Move to the practice papers: begin with the topical papers, then term exams, then mock papers.', 'Mark your work with the marking scheme and note the topics where you lose marks.'].forEach(s => d.point('', s));
  const checks = [];
  sg.topics.forEach((t, ti) => {
    d.ensure(170); d.space(8); d.h1(`Topic ${ti + 1}: ${t.name}`);
    if (t.intro) d.text(t.intro, { size: 10.5, italic: true, color: C.muted, gap: 6 });
    t.facts.forEach(f => d.point(f.term, f.text));
    const r = rngFrom(`${sg.key}|chk|${ti}`), qs = r.shuffle(t.facts).slice(0, 3);
    d.space(4); d.box('QUICK CHECK');
    qs.forEach((f, i) => { d.text(`${i + 1}.  Explain what is meant by "${f.term}".`, { size: 10, indent: 6, gap: 2 }); checks.push({ topic: ti + 1, f }); });
  });
  d.newPage(); d.h1('Key terms glossary');
  [...sg.topics.flatMap(t => t.facts)].sort((a, b) => a.term.localeCompare(b.term)).forEach(f => d.point(f.term, f.text.length > 150 ? f.text.slice(0, 147) + '...' : f.text, { size: 9.5 }));
  d.newPage(); d.h1('Revision checklist and exam tips');
  sg.topics.forEach((t, i) => d.text(`[  ]  Topic ${i + 1}: ${t.name}`, { size: 10.5, gap: 2 }));
  d.space(6); d.h2('Exam tips');
  ['Read every question twice and underline the command word (state, explain, calculate, describe).', 'Match your answer length to the marks: 2 marks usually means 2 clear points.', 'In calculations write the formula, substitute, then give the answer with its unit.', 'Leave time at the end to check your answers and spelling.', 'Practise under timed conditions using the mock and forecast papers.'].forEach(s => d.point('', s));
  d.newPage(); d.h1('Answers to the quick checks');
  checks.forEach((c, i) => d.point(`Topic ${c.topic}: ${c.f.term}`, c.f.text, { size: 9.8 }));
  return d.finish();
}

module.exports = { buildPaper, paperList, renderPaper, renderNotes, slugify, PAPERS_PER_SUBJECT, DISCLAIMER };
