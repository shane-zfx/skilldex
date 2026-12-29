#!/usr/bin/env node
// Keeps data/descriptions.json: every listed skill's description in both
// Chinese and English, so the site can switch descriptions with the rest of
// the interface. Whichever language a description is missing gets written:
//
//   original in English            -> needs "zh" ("en" is the original itself)
//   original contains any Chinese  -> needs "en", and a tidy "zh"
//
//   node scripts/translate.mjs pending          what still needs translating, as JSON (author submissions first)
//   node scripts/translate.mjs apply <file>     merge translations: { "<id>": { "zh": "…", "en": "…" } }
//   node scripts/translate.mjs check            exit 1 if anything is still pending
//
// Each record remembers the description it was made from. When a repository
// changes its description, the record shows up as pending again.
// data/submissions.json, the index of author-submitted skills, is brought up
// to date on every apply.
import path from 'node:path';
import { DATA, WATCH, DESCRIPTIONS, LIMITS, readJson, writeJson, hasChinese, syncSubmissions } from './lib.mjs';

const [command, arg] = process.argv.slice(2);
const entries = await readJson(DATA, []);
const records = await readJson(DESCRIPTIONS, {});
const sourceOf = (entry) => (entry.description || '').trim();

/** Which languages an entry's description still has to be written in. */
function needs(entry) {
  const source = sourceOf(entry);
  if (!source) return [];
  const record = records[entry.id];
  const want = hasChinese(source) ? ['zh', 'en'] : ['zh'];
  if (!record || record.source !== source) return want;
  return want.filter((lang) => !record[lang]);
}
const pending = entries
  .map((e) => ({ id: e.id, source: sourceOf(e), need: needs(e), ...(e.source === 'submitted' ? { submitted: true } : {}) }))
  .filter((p) => p.need.length)
  .sort((a, b) => Boolean(b.submitted) - Boolean(a.submitted));

if (command === 'pending') {
  console.log(JSON.stringify(pending, null, 2));
} else if (command === 'check') {
  console.error(pending.length ? `${pending.length} descriptions still need translating` : 'all descriptions are translated');
  process.exit(pending.length ? 1 : 0);
} else if (command === 'apply' && arg) {
  const incoming = await readJson(path.resolve(arg));
  const byId = new Map(entries.map((e) => [e.id, e]));
  const clean = (v) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '');
  let applied = 0;
  const rejected = [];
  for (const [id, text] of Object.entries(incoming)) {
    const entry = byId.get(id);
    const source = entry ? sourceOf(entry) : '';
    const kept = records[id]?.source === source ? records[id] : {};
    const zh = clean(text?.zh) || kept.zh || '';
    // An English original is its own English text; otherwise one must be supplied.
    const en = clean(text?.en) || kept.en || (hasChinese(source) ? '' : source);
    // Translations are plain one-line text; anything else is refused.
    if (!entry || !zh || !en || zh.length > LIMITS.zhChars || en.length > LIMITS.enChars || /[<>]/.test(zh + clean(text?.en))) { rejected.push(id); continue; }
    records[id] = { source, zh, en };
    applied += 1;
  }
  // Drop records for entries that are neither listed nor watched any more.
  // Records of watched repositories are kept: one that is listed again later has its translation ready.
  const watched = new Set((await readJson(WATCH, [])).map((e) => e.id));
  const next = Object.fromEntries(Object.entries(records).filter(([id]) => byId.has(id) || watched.has(id)).sort(([a], [b]) => a.localeCompare(b)));
  await writeJson(DESCRIPTIONS, next);
  const index = await syncSubmissions(entries, next);
  console.error(`applied ${applied}, rejected ${rejected.length}${rejected.length ? ': ' + rejected.join(', ') : ''}, records ${Object.keys(next).length}, submissions indexed ${index.length}`);
} else {
  console.error('usage: translate.mjs pending | apply <file> | check');
  process.exit(2);
}
