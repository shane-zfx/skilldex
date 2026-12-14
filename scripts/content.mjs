#!/usr/bin/env node
// Keeps data/content/: what the skills inside each skill pack say of
// themselves, shown under each one when the pack is opened in the directory.
//
//   data/content/<owner>/<repo>.json   for every inner skill, the name and
//                                      description its SKILL.md gives, and a
//                                      one-line Chinese version once written
//                                      (scripts/summarize.mjs)
//   data/content/index.json            which packs have a file, and when the
//                                      repository was read
//   data/content/search.json           every inner skill's Chinese line and the
//                                      start of its description, for searching
//
// The site fetches a pack's file when somebody opens that row. A repository is
// only read again when it has been pushed to since last time.
//
//   node scripts/content.mjs
//
// The collector runs it. Everything read here is somebody else's text: it is
// stored and shown as plain text, never run.
import path from 'node:path';
import { mkdir, rm } from 'node:fs/promises';
import { ROOT, DATA, CONTENT, LIMITS, readJson, writeJson, readFiles, pool, tidy, writeInnerSearch } from './lib.mjs';

const SKILL_FILE = /(^|\/)SKILL\.md$/i;
const folderOf = (file) => file.replace(/\/?SKILL\.md$/i, '');

/** The name and description a SKILL.md gives in its front matter. Only these two plain fields are needed, so no YAML library. */
function frontMatter(text) {
  const block = /^---\n([\s\S]*?)\n---/.exec(tidy(text))?.[1] || '';
  const field = (key) => {
    const lines = block.split('\n'), at = lines.findIndex((l) => l.startsWith(`${key}:`));
    if (at < 0) return '';
    let value = lines[at].slice(key.length + 1).trim();
    if (/^[>|][+-]?$/.test(value) || !value) { // a block: the indented lines that follow
      const rest = [];
      for (const l of lines.slice(at + 1)) { if (/^\s+\S/.test(l)) rest.push(l.trim()); else if (l.trim()) break; }
      value = rest.join(' ');
    }
    return value.replace(/^(["'])([\s\S]*)\1$/, '$2').replace(/\s+/g, ' ').trim();
  };
  return { name: field('name'), description: field('description') };
}

const entries = await readJson(DATA, []);
const packs = await readJson(path.join(ROOT, 'data', 'packs.json'), {});
const INDEX = path.join(CONTENT, 'index.json');
const index = await readJson(INDEX, {}); // pack id -> { pushedAt, has: 'skills' | '' }
const fileOf = (id) => path.join(CONTENT, `${id}.json`);
const safe = (id) => /^[\w.-]+(\/[\w.-]+)+$/.test(id) && !id.split('/').some((part) => /^\.+$/.test(part)); // an id becomes a file path
const isPack = (e) => e.kind === 'collection' && !e.path;
const stale = entries.filter((e) => isPack(e) && safe(e.id) && index[e.id]?.pushedAt !== e.pushedAt);
/** Write an entry's file, or remove it when there is nothing to show, and note it in the index. */
async function keep(e, value) {
  if (value) { await mkdir(path.dirname(fileOf(e.id)), { recursive: true }); await writeJson(fileOf(e.id), value); } else await rm(fileOf(e.id), { force: true });
  index[e.id] = { pushedAt: e.pushedAt, has: value ? 'skills' : '' };
}
const save = () => writeJson(INDEX, Object.fromEntries(Object.entries(index).sort(([x], [y]) => x.localeCompare(y))));
let read = 0;
await pool(stale, LIMITS.pool, async (e) => {
  const listed = new Set(packs[e.repo]?.skills || []);
  const files = await readFiles(e.repo, (paths) => paths.filter((p) => SKILL_FILE.test(p) && listed.has(folderOf(p))));
  if (!files) return; // unreadable this time: what was read before stays
  if (++read % LIMITS.saveEvery === 0) await save(); // so an interrupted first run does not start over
  const before = (await readJson(fileOf(e.id), {})).skills || {};
  const skills = {};
  for (const [file, text] of Object.entries(files)) {
    const { name, description } = frontMatter(text), folder = folderOf(file);
    if (!description) continue;
    const words = description.length > LIMITS.innerWordChars ? `${description.slice(0, LIMITS.innerWordChars).replace(/\s+\S*$/, '')}…` : description;
    // The Chinese line stays for as long as the description it was written from does.
    skills[folder] = { name: name.slice(0, LIMITS.nameChars), description: words, ...(before[folder]?.zh && before[folder].description === words ? { zh: before[folder].zh } : {}) };
  }
  await keep(e, Object.keys(skills).length > 0 && { skills: Object.fromEntries(Object.entries(skills).sort(([x], [y]) => x.localeCompare(y))) });
});
// Entries that are no longer listed take their file with them.
const ids = new Set(entries.filter(isPack).map((e) => e.id));
for (const id of Object.keys(index)) if (!ids.has(id)) { if (safe(id)) await rm(fileOf(id), { force: true }); delete index[id]; }
await save();
await writeInnerSearch();
console.error(`skill contents read: ${read} of ${stale.length} that changed`);
