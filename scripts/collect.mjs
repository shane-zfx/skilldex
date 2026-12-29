#!/usr/bin/env node
// The collector: finds public skill repositories, refreshes their stats and
// decides which are listed (lib.mjs, settle): those with config.minStars stars
// or more, and those below it that are rising fast. The listed ones go to
// data/skills.json; the rest that are worth watching go to data/watch.json,
// where their stars are followed so that a rise can be seen.
//
//   node scripts/collect.mjs            update data/skills.json
//   node scripts/collect.mjs --dry-run  print what would change
//   --allow-big-change                  let more than LIMITS.maxRemoved entries leave (after a change of rules)
//   --fresh-rules                       judge every entry as if it were new, without the leeway a listed one gets
//
// Existing entries keep their hand-edited fields (name, description, installs,
// kind, category); only the stats are refreshed.
import path from 'node:path';
import { mkdir, rename } from 'node:fs/promises';
import {
  ROOT, DATA, WATCH, CONTENT, BLOCKLIST, REVIEW, SUBMISSIONS, settle, headOf, queueReview, trend, readJson, writeJson, gh, probe, lookup, installsFor, kindFor,
  categoryFor, stats, today, sortEntries, pool, DESCRIPTIONS, syncSubmissions, LIMITS,
} from './lib.mjs';

const dryRun = process.argv.includes('--dry-run');
const config = await readJson(path.join(ROOT, 'config.json'));
const before = await readJson(DATA, []), was = new Set(before.map((e) => e.id)); // what is listed now
const entries = [...before, ...await readJson(WATCH, [])];                       // everything followed: listed and watched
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
  const q = `${query} stars:>=${config.watchStars ?? config.minStars} fork:false archived:false`;
  for (let page = 1; page <= LIMITS.searchMaxPages; page++) {
    const res = await gh(`/search/repositories?q=${encodeURIComponent(q)}&sort=stars&order=desc&per_page=${LIMITS.searchPageSize}&page=${page}`);
    for (const item of res.items) found.set(item.full_name.toLowerCase(), item);
    if (res.items.length < LIMITS.searchPageSize) break;
  }
  console.error(`search "${query}": ${found.size} repositories so far`);
}

// 2. Refresh the stats of everything already listed. A collected entry that
// stands for a whole repository also follows the repository's own description,
// so its translation in data/descriptions.json can be redone when that changes.
function refresh(entry, item) {
  Object.assign(entry, stats(item));
  const now = (item.description || '').trim();
  if (entry.source === 'auto' && !entry.path && now && now !== entry.description) entry.description = now;
}

let refreshed = 0;
const missing = [];
const unresolved = [];
for (const [key, list] of byRepo) {
  const item = found.get(key);
  if (item) {
    for (const e of list) refresh(e, item);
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
    refresh(e, item);
    if (item.archived) e.archived = true; else delete e.archived;
  }
  refreshed += byRepo.get(key).length;
}

// 2b. A listed repository that can no longer be found by name may have been
// renamed or moved to another owner. Its new name turns up in the search as
// if it were new: match it by GitHub's repository number, or, for entries
// recorded before that number was kept, by the commit its default branch is
// at. The entry then follows the repository instead of being listed twice.
const renamed = [];
const moved = new Map(); // old id -> new id
if (unresolved.length) {
  // Candidates are whatever the searches turned up, and whatever the by-name lookup returned under another name
  // (GitHub answers for the old name of a renamed repository with the repository as it is now).
  const unlisted = [...found.values(), ...looked.values()].filter((item) => !byRepo.has(item.full_name.toLowerCase()) && !blocked.has(item.full_name.toLowerCase()));
  const heads = new Map();
  const head = (repo) => heads.get(repo) ?? heads.set(repo, headOf(repo)).get(repo);
  for (const key of [...unresolved]) {
    const list = byRepo.get(key);
    const repoId = list.find((e) => e.repoId)?.repoId;
    let item = repoId && unlisted.find((c) => c.id === repoId);
    if (!item && !repoId) {
      const was = await head(list[0].repo);
      if (was) for (const c of unlisted) if (!byRepo.has(c.full_name.toLowerCase()) && (await head(c.full_name)) === was) { item = c; break; }
    }
    if (!item) continue;
    const from = list[0].repo, to = item.full_name;
    const swap = (text) => text.split(from).join(to);
    for (const e of list) {
      moved.set(e.id, swap(e.id));
      Object.assign(e, { id: swap(e.id), repo: to, url: swap(e.url), installs: e.installs.map((i) => ({ ...i, cmd: swap(i.cmd) })) });
      refresh(e, item);
    }
    byRepo.delete(key);
    byRepo.set(to.toLowerCase(), list);
    unresolved.splice(unresolved.indexOf(key), 1);
    refreshed += list.length;
    renamed.push({ from, to });
    console.error(`  renamed: ${from} -> ${to}`);
  }
}

// 3. Vet the new candidates.
const candidates = [...found.values()].filter(
  (item) => !byRepo.has(item.full_name.toLowerCase()) && !blocked.has(item.full_name.toLowerCase()),
);
const fresh = [];
const skipped = [];
const unreadable = [];
await pool(candidates, LIMITS.pool, async (item) => {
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
  fresh.push({
    id: repo,
    name: item.name,
    repo,
    path: kind === 'skill' ? result.skillPaths[0] : '',
    url: kind === 'skill' && result.skillPaths[0] ? `${item.html_url}/tree/HEAD/${result.skillPaths[0]}` : item.html_url,
    description: (item.description || '').trim(),
    installs: kind === 'list' ? [] : installsFor(repo, '', result),
    kind,
    category: categoryFor(item, kind),
    skillCount: result.skillPaths.length,
    source: 'auto',
    addedAt: today(),
    ...stats(item),
  });
});

// Star gains for everything followed, then the listing rule.
const followed = sortEntries([...entries, ...fresh]);
const trendFrom = await trend(followed, moved, !dryRun);
for (const [from, to] of moved) if (was.delete(from)) was.add(to);
const { listed: next, watch, dropped } = settle(followed, process.argv.includes('--fresh-rules') ? new Set() : was, config);
const now = new Set(next.map((e) => e.id));
const added = next.filter((e) => !was.has(e.id));          // newly listed: just found, or promoted from the watch list
const removed = followed.filter((e) => was.has(e.id) && !now.has(e.id))   // no longer listed
  .map((e) => ({ id: e.id, stars: e.stars, gain: e.gain || 0, reason: dropped.get(e.id) || 'under the star threshold and not rising fast; still watched' }));

// 4. For skill packs, list the skills inside so each can be installed on its
// own. A pack is only read again when it has been pushed to since last time.
const PACKS = path.join(ROOT, 'data', 'packs.json');
const packs = await readJson(PACKS, {});
for (const { from, to } of renamed) if (packs[from]) { packs[to] = packs[from]; delete packs[from]; }
const stale = next.filter((e) => e.kind === 'collection' && !e.path && packs[e.repo]?.pushedAt !== e.pushedAt);
await pool(stale, LIMITS.pool, async (e) => {
  const result = await probe(e.repo);
  if (!result) return;
  const inner = result.skillPaths.filter(Boolean)
    .sort((x, y) => x.split('/').length - y.split('/').length || x.localeCompare(y));
  packs[e.repo] = { pushedAt: e.pushedAt, total: inner.length, skills: inner.slice(0, LIMITS.packSkills) };
  if (result.skillPaths.length) e.skillCount = result.skillPaths.length;
});
const listed = new Set(next.filter((e) => e.kind === 'collection').map((e) => e.repo));
const nextPacks = Object.fromEntries(Object.entries(packs).filter(([repo]) => listed.has(repo)).sort(([x], [y]) => x.localeCompare(y)));
console.error(`skill packs read: ${stale.length}`);

console.error(`\nrefreshed ${refreshed}, listed ${next.length} (${added.length} new, ${removed.length} removed), watching ${watch.length} (${fresh.length} just found), skipped ${skipped.length}, unreadable ${unreadable.length}, not found ${unresolved.length}`);
const report = {
  added: added.map((e) => ({ id: e.id, stars: e.stars, gain: e.gain || 0, kind: e.kind, description: e.description })),
  removed,
  watching: watch.length,
  renamed,
  notFound: unresolved,
  unreadable: unreadable.sort(),
  skipped: skipped.sort(),
};
console.log(JSON.stringify(report, null, 2));
if (fresh.length > LIMITS.maxAdded) {
  console.error(`${fresh.length} newly found repositories in one run is more than ${LIMITS.maxAdded}; nothing written`);
  process.exit(1);
}
if (removed.length > LIMITS.maxRemoved && !process.argv.includes('--allow-big-change')) {
  console.error(`${removed.length} entries leaving the list in one run is more than ${LIMITS.maxRemoved}; nothing written`);
  process.exit(1);
}
if (!dryRun) {
  // Records kept by id follow a renamed repository.
  const descriptions = await readJson(DESCRIPTIONS, {});
  if (moved.size) {
    for (const [from, to] of moved) if (descriptions[from]) { descriptions[to] = descriptions[from]; delete descriptions[from]; }
    await writeJson(DESCRIPTIONS, Object.fromEntries(Object.entries(descriptions).sort(([x], [y]) => x.localeCompare(y))));
    for (const file of [REVIEW, SUBMISSIONS]) {
      await writeJson(file, (await readJson(file, [])).map((r) => (moved.has(r.id) ? { ...r, id: moved.get(r.id) } : r)));
    }
    // What a pack's skills say of themselves, and the Chinese lines written from it, move with it too.
    const INDEX = path.join(CONTENT, 'index.json'), index = await readJson(INDEX, {});
    for (const [from, to] of moved) {
      if (!index[from]) continue;
      index[to] = index[from];
      delete index[from];
      await mkdir(path.dirname(path.join(CONTENT, `${to}.json`)), { recursive: true });
      await rename(path.join(CONTENT, `${from}.json`), path.join(CONTENT, `${to}.json`)).catch(() => {}); // a pack with nothing to show has no file
    }
    await writeJson(INDEX, index);
  }
  // New entries wait in the review queue until the weekly task has checked them.
  await queueReview(next, added.map((e) => ({ id: e.id, by: 'action' })));
  await writeJson(DATA, next);
  await writeJson(WATCH, watch);
  await writeJson(PACKS, nextPacks);
  await syncSubmissions(next, descriptions); // index of author submissions, for the translation step
  await import('./content.mjs'); // what each skill's SKILL.md says, read again only for repositories pushed to since last time
  await writeJson(path.join(ROOT, 'data', 'meta.json'), { updatedAt: today(), trendFrom }); // shown on the site: "last updated", and the date star gains are counted from
  await import('./pages.mjs'); // the plain pages search engines read, and the site's first-page file, are rebuilt from the new data
}
