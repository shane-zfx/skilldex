#!/usr/bin/env node
// Keeps data/descriptions.json: a Chinese (and, for Chinese-only repositories,
// an English) version of every repository description, so the site can switch
// descriptions together with the rest of the interface.
//
//   node scripts/translate.mjs pending          list what still needs translating, as JSON
//   node scripts/translate.mjs apply <file>     merge translations: { "<id>": { "zh": "…", "en": "…" } }
//   node scripts/translate.mjs check            exit 1 if anything is still pending
//
// Each record remembers the description it was translated from. When a
// repository changes its description, the record shows up as pending again.
import path from 'node:path';
import { ROOT, DATA, readJson, writeJson } from './lib.mjs';

const FILE = path.join(ROOT, 'data', 'descriptions.json');
const [command, arg] = process.argv.slice(2);
const entries = await readJson(DATA, []);
const records = await readJson(FILE, {});

const cjkShare = (s) => (s.match(/[㐀-鿿]/g) || []).length / Math.max(1, s.replace(/\s/g, '').length);
/** Which languages an entry's description still has to be written in. */
function needs(entry) {
  const source = (entry.description || '').trim();
  if (!source) return [];
  const record = records[entry.id];
  const want = cjkShare(source) > 0.3 ? ['zh', 'en'] : ['zh'];
  if (!record || record.source !== source) return want;
  return want.filter((lang) => !record[lang]);
}
const pending = entries.map((e) => ({ id: e.id, source: (e.description || '').trim(), need: needs(e) })).filter((p) => p.need.length);

if (command === 'pending') {
  console.log(JSON.stringify(pending, null, 2));
} else if (command === 'check') {
  console.error(pending.length ? `${pending.length} descriptions still need translating` : 'all descriptions are translated');
  process.exit(pending.length ? 1 : 0);
} else if (command === 'apply' && arg) {
  const incoming = await readJson(path.resolve(arg));
  const byId = new Map(entries.map((e) => [e.id, e]));
  let applied = 0;
  const rejected = [];
  for (const [id, text] of Object.entries(incoming)) {
    const entry = byId.get(id);
    const clean = (v) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim() : '');
    const zh = clean(text?.zh), en = clean(text?.en);
    // Translations are plain one-line text; anything else is refused.
    if (!entry || !zh || zh.length > 300 || en.length > 400 || /[<>]/.test(zh + en)) { rejected.push(id); continue; }
    const source = (entry.description || '').trim();
    const same = records[id]?.source === source ? records[id] : {};
    records[id] = { source, zh, ...(en || same.en ? { en: en || same.en } : {}) };
    applied += 1;
  }
  // Drop records for entries that are no longer listed.
  const next = Object.fromEntries(Object.entries(records).filter(([id]) => byId.has(id)).sort(([a], [b]) => a.localeCompare(b)));
  await writeJson(FILE, next);
  console.error(`applied ${applied}, rejected ${rejected.length}${rejected.length ? ': ' + rejected.join(', ') : ''}, records ${Object.keys(next).length}`);
} else {
  console.error('usage: translate.mjs pending | apply <file> | check');
  process.exit(2);
}
