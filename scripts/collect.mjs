#!/usr/bin/env node
// Weekly collector: finds public skill repositories above the star threshold
// and merges them into data/skills.json.
//
//   node scripts/collect.mjs            update data/skills.json
//   node scripts/collect.mjs --dry-run  print what would change
//
// Existing entries keep their hand-edited fields (name, description, installs,
// kind, category); only the stats are refreshed.
import path from 'node:path';
import {
  ROOT, DATA, BLOCKLIST, readJson, writeJson, gh, probe, lookup, installsFor, kindFor,
  categoryFor, stats, today, sortEntries, pool,
} from './lib.mjs';

const dryRun = process.argv.includes('--dry-run');
const config = await readJson(path.join(ROOT, 'config.json'));
const entries = await readJson(DATA, []);
const blocked = new Set((await readJson(BLOCKLIST, [])).map((b) => b.repo.toLowerCase()));
const byRepo = new Map();
for (const e of entries) {
  const key = e.repo.toLowerCase();
  if (!byRepo.has(key)) byRepo.set(key, []);
  byRepo.get(key).push(e);
}

// 1. Search.
const found = new Map();
for (const query of config.queries) {
  const q = `${query} stars:>=${config.minStars} fork:false archived:false`;
  for (let page = 1; page <= 10; page++) {
    const res = await gh(`/search/repositories?q=${encodeURIComponent(q)}&sort=stars&order=desc&per_page=100&page=${page}`);
    for (const item of res.items) found.set(item.full_name.toLowerCase(), item);
    if (res.items.length < 100) break;
  }
  console.error(`search "${query}": ${found.size} repositories so far`);
}

// 2. Refresh the stats of everything already listed.
let refreshed = 0;
const missing = [];
const unresolved = [];
for (const [key, list] of byRepo) {
  const item = found.get(key);
  if (item) {
    for (const e of list) Object.assign(e, stats(item));
    refreshed += list.length;
  } else {
    missing.push(key);
  }
}
const looked = await lookup(missing.map((key) => byRepo.get(key)[0].repo));
for (const key of missing) {
  const item = looked.get(key);
  // Not found by name: renamed, made private or deleted. Keep it and say so.
  if (!item) {
    console.error(`  not found on GitHub: ${key}`);
    unresolved.push(key);
    continue;
  }
  for (const e of byRepo.get(key)) {
    Object.assign(e, stats(item));
    if (item.archived) e.archived = true;
  }
  refreshed += byRepo.get(key).length;
}

// 3. Vet the new candidates.
const candidates = [...found.values()].filter(
  (item) => !byRepo.has(item.full_name.toLowerCase()) && !blocked.has(item.full_name.toLowerCase()),
);
const added = [];
const skipped = [];
const unreadable = [];
await pool(candidates, 6, async (item) => {
  const repo = item.full_name;
  const result = await probe(repo);
  if (!result) {
    unreadable.push(repo);
    return;
  }
  const strongTopic = (item.topics || []).some((t) => config.strongTopics.includes(t));
  const hasSkills = result.marketplace || result.skillPaths.length > 0;
  const isList = kindFor(item, result) === 'list';
  const saysSkill = /skill/i.test(`${item.name} ${item.description || ''}`);
  // A repository qualifies when it presents itself as skills (by topic or by
  // its own name and description) and either ships a SKILL.md or a plugin
  // marketplace, or is a list of skills. A large app that merely keeps a
  // SKILL.md somewhere in its tree does not.
  if (!(strongTopic || saysSkill) || !(hasSkills || isList)) {
    skipped.push(repo);
    return;
  }
  const kind = kindFor(item, result);
  added.push({
    id: repo,
    name: item.name,
    repo,
    path: kind === 'skill' ? result.skillPaths[0] : '',
    url: kind === 'skill' && result.skillPaths[0] ? `${item.html_url}/tree/HEAD/${result.skillPaths[0]}` : item.html_url,
    description: (item.description || '').trim(),
    descriptionZh: '',
    installs: kind === 'list' ? [] : installsFor(repo, '', result),
    kind,
    category: categoryFor(item, kind),
    skillCount: result.skillPaths.length,
    source: 'auto',
    addedAt: today(),
    ...stats(item),
  });
});

const next = sortEntries([...entries, ...added]);

console.error(`\nrefreshed ${refreshed}, added ${added.length}, skipped ${skipped.length}, unreadable ${unreadable.length}, not found ${unresolved.length}`);
const report = {
  added: added.map((e) => ({ id: e.id, stars: e.stars, kind: e.kind, description: e.description })),
  notFound: unresolved,
  unreadable: unreadable.sort(),
  skipped: skipped.sort(),
};
console.log(JSON.stringify(report, null, 2));
if (!dryRun) await writeJson(DATA, next);
