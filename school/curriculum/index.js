// JSS (Grades 7-9) and Senior School "CSS" (Grades 10-12) curriculum used for revision notes and practice papers.
const { slugify } = require('../slug');
const DATA = { 7: require('./g7'), 8: require('./g8'), 9: require('./g9'), 10: require('./g10'), 11: require('./g11'), 12: require('./g12') };
const LEVELS = {
  jss: { id: 'jss', name: 'Junior School', short: 'JSS', grades: [7, 8, 9] },
  css: { id: 'css', name: 'Senior School', short: 'CSS', grades: [10, 11, 12] }
};
const cache = new Map();
function subjectsFor(level, grade) {
  const L = LEVELS[level]; if (!L || !L.grades.includes(grade)) return null;
  return Object.keys(DATA[grade]).map(name => ({ name, slug: slugify(name) }));
}
function get(level, grade, slug) {
  const subs = subjectsFor(level, grade); if (!subs) return null;
  const s = subs.find(x => x.slug === slug); if (!s) return null;
  const key = `${level}|${grade}|${slug}`;
  if (!cache.has(key)) cache.set(key, { key, level, levelName: LEVELS[level].name, grade, subject: s.name, slug, topics: DATA[grade][s.name] });
  return cache.get(key);
}
module.exports = { LEVELS, subjectsFor, get };
