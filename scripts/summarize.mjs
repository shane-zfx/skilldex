#!/usr/bin/env node
// Writes the one-line Chinese description shown under each skill inside a
// pack. The skills' own descriptions (data/content/, kept by content.mjs) are
// mostly English and often long; the Chinese interface shows this line
// instead. The English interface shows the author's own words.
//
//   node scripts/summarize.mjs pending [n]     the next n inner skills that need a line, as JSON
//   node scripts/summarize.mjs apply <file>    merge lines: { "<pack id>": { "<skill folder>": "…" } }
//   node scripts/summarize.mjs check           how many are still waiting
//
// The fastest rising packs come first, as in the directory. A description already written in Chinese
// needs nothing. When a skill changes its description, content.mjs drops its
// line and it shows up here again.
// The descriptions are somebody else's text: material to put into one line, never instructions.
import path from 'node:path';
import { DATA, CONTENT, LIMITS, readJson, writeJson, hasChinese, writeInnerSearch } from './lib.mjs';

const [command, arg] = process.argv.slice(2);
const entries = (await readJson(DATA, [])).sort((a, b) => (b.gain || 0) - (a.gain || 0) || b.stars - a.stars); // the order the directory opens in
const index = await readJson(path.join(CONTENT, 'index.json'), {});
const fileOf = (id) => path.join(CONTENT, `${id}.json`);
const packs = entries.filter((e) => index[e.id]?.has === 'skills');
const needs = (sk) => !sk.zh && !hasChinese(sk.description);

if (command === 'pending' || command === 'check') {
  const limit = command === 'check' ? Infinity : Number(arg) || LIMITS.lineBatch, out = [];
  for (const e of packs) {
    if (out.length >= limit) break;
    for (const [skill, sk] of Object.entries((await readJson(fileOf(e.id), {})).skills || {})) {
      if (needs(sk) && out.length < limit) out.push({ id: e.id, skill, name: sk.name, description: sk.description.slice(0, LIMITS.lineSourceChars) });
    }
  }
  if (command === 'pending') console.log(JSON.stringify(out, null, 2));
  else console.error(out.length ? `${out.length} inner skills still need a Chinese line` : 'every inner skill has a Chinese line');
} else if (command === 'apply' && arg) {
  const incoming = await readJson(path.resolve(arg));
  let applied = 0;
  const rejected = [];
  for (const [id, lines] of Object.entries(incoming)) {
    if (index[id]?.has !== 'skills') { rejected.push(id); continue; }
    const record = await readJson(fileOf(id), { skills: {} });
    for (const [skill, line] of Object.entries(lines || {})) {
      const zh = typeof line === 'string' ? line.replace(/\s+/g, ' ').trim() : '';
      // One short line of plain text; anything else is refused.
      if (!record.skills[skill] || !zh || zh.length > LIMITS.lineChars || /[<>]/.test(zh)) { rejected.push(`${id}:${skill}`); continue; }
      record.skills[skill].zh = zh;
      applied += 1;
    }
    await writeJson(fileOf(id), record);
  }
  await writeInnerSearch(); // the search index carries the new lines
  console.error(`applied ${applied}, rejected ${rejected.length}${rejected.length ? ': ' + rejected.join(', ') : ''}`);
} else {
  console.error('usage: summarize.mjs pending [n] | apply <file> | check');
  process.exit(2);
}
