// Compact authoring helper: T('Topic name', 'Term :: explanation', ...)
module.exports = (name, ...facts) => ({ name, facts: facts.map(f => { const i = f.indexOf('::'); return { term: f.slice(0, i).trim(), text: f.slice(i + 2).trim() }; }) });
