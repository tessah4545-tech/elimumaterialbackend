/**
 * ELIMUmaterial — JSS (Grades 7-9) and CSS / Senior School (Grades 10-12) revision materials.
 * Lists are public; every PDF needs the same login as the rest of the site.
 * PDFs are generated on request and kept in a small in-memory cache, so nothing is stored on disk.
 */
const express = require('express');
const db = require('../models/db');
const { auth } = require('../middleware/auth');
const curriculum = require('../school/curriculum');
const { buildPaper, paperList, renderPaper, renderNotes, PAPERS_PER_SUBJECT } = require('../school/builder');

const router = express.Router();

// ---- tiny LRU cache of generated PDFs ----
const CACHE_MAX = 200, cache = new Map();
async function cached(key, make) {
  if (cache.has(key)) { const v = cache.get(key); cache.delete(key); cache.set(key, v); return v; }
  const v = await make(); cache.set(key, v);
  if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value);
  return v;
}

function resolve(req, res) {
  const grade = parseInt(req.params.grade, 10);
  const sg = curriculum.get(String(req.params.level).toLowerCase(), grade, String(req.params.slug || req.params.subject || '').toLowerCase());
  if (!sg) { res.status(404).json({ error: 'That grade or subject was not found.' }); return null; }
  return sg;
}
const safeName = s => String(s).replace(/[^a-z0-9]+/gi, '_').replace(/^_|_$/g, '');
async function sendPdf(req, res, filename, buf, title, sg) {
  try {
    await db.downloads.insert({ userId: req.user.id, unitCode: `SCH-${sg.level.toUpperCase()}-G${sg.grade}-${sg.slug}`, materialId: filename, title, downloadedAt: new Date().toISOString() });
  } catch (e) { /* history is best-effort */ }
  res.set({ 'Content-Type': 'application/pdf', 'Content-Length': buf.length, 'Content-Disposition': `attachment; filename="${filename}"`, 'Cache-Control': 'private, max-age=3600' });
  res.end(buf);
}

// GET /api/school/levels
router.get('/levels', (req, res) => {
  res.json(Object.values(curriculum.LEVELS).map(l => ({
    id: l.id, name: l.name, short: l.short,
    grades: l.grades.map(g => ({ grade: g, subjects: curriculum.subjectsFor(l.id, g).length }))
  })));
});

// GET /api/school/:level/:grade/subjects
router.get('/:level/:grade/subjects', (req, res) => {
  const grade = parseInt(req.params.grade, 10), level = String(req.params.level).toLowerCase();
  const subs = curriculum.subjectsFor(level, grade);
  if (!subs) return res.status(404).json({ error: 'That level or grade was not found.' });
  res.json({
    level, grade, levelName: curriculum.LEVELS[level].name,
    subjects: subs.map(s => { const sg = curriculum.get(level, grade, s.slug); return { name: s.name, slug: s.slug, topics: sg.topics.length, papers: PAPERS_PER_SUBJECT }; })
  });
});

// GET /api/school/:level/:grade/:slug/materials  — notes + the 30 papers
router.get('/:level/:grade/:slug/materials', (req, res) => {
  const sg = resolve(req, res); if (!sg) return;
  res.json({
    level: sg.level, grade: sg.grade, subject: sg.subject, slug: sg.slug,
    notes: { title: `${sg.subject} Grade ${sg.grade}: Summarised Revision Notes`, topics: sg.topics.map(t => t.name) },
    papers: paperList(sg)
  });
});

// GET /api/school/:level/:grade/:slug/notes.pdf
router.get('/:level/:grade/:slug/notes.pdf', auth, async (req, res) => {
  const sg = resolve(req, res); if (!sg) return;
  try {
    const buf = await cached(`${sg.key}|notes`, () => renderNotes(sg));
    await sendPdf(req, res, `${safeName(sg.subject)}_Grade${sg.grade}_Revision_Notes.pdf`, buf, `${sg.subject} Grade ${sg.grade} Revision Notes`, sg);
  } catch (e) { res.status(500).json({ error: 'Could not prepare the PDF. Please try again.' }); }
});

// GET /api/school/:level/:grade/:slug/papers/:id.pdf  and  .../:id/marking-scheme.pdf
router.get('/:level/:grade/:slug/papers/:id/:what?', auth, async (req, res) => {
  const sg = resolve(req, res); if (!sg) return;
  const m = /^p(\d{2})(?:\.pdf)?$/.exec(req.params.id);
  const n = m ? parseInt(m[1], 10) : 0;
  const paper = buildPaper(sg, n);
  if (!paper) return res.status(404).json({ error: 'Paper not found.' });
  const scheme = req.params.what === 'marking-scheme.pdf' || req.params.what === 'marking-scheme';
  if (req.params.what && !scheme) return res.status(404).json({ error: 'Not found.' });
  try {
    const buf = await cached(`${sg.key}|${paper.id}|${scheme ? 'ms' : 'q'}`, () => renderPaper(sg, paper, scheme));
    await sendPdf(req, res, `${safeName(sg.subject)}_Grade${sg.grade}_${paper.id.toUpperCase()}_${scheme ? 'Marking_Scheme' : 'Paper'}.pdf`, buf, `${sg.subject} Grade ${sg.grade}: ${paper.title}${scheme ? ' (Marking Scheme)' : ''}`, sg);
  } catch (e) { res.status(500).json({ error: 'Could not prepare the PDF. Please try again.' }); }
});

module.exports = router;
