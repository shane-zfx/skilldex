#!/usr/bin/env node
// Daily star count: reads the current stars of every repository that is listed
// or watched, works out how many each has gained (the "fastest rising" order),
// applies the listing rule (lib.mjs, settle) and rebuilds the category pages.
// A watched repository that has risen fast enough is listed and queued for
// review; a listed one that has fallen out, or been archived, leaves. It finds
// no new repositories and reads no repository contents; that is the
// collector's job.
//
//   node scripts/rising.mjs
//
// A repository that cannot be read this time keeps the count it had.
import path from 'node:path';
import { ROOT, DATA, WATCH, LIMITS, readJson, writeJson, lookup, trend, today, sortEntries, settle, queueReview } from './lib.mjs';

const config = await readJson(path.join(ROOT, 'config.json'));
const before = await readJson(DATA, []), was = new Set(before.map((e) => e.id));
const entries = [...before, ...await readJson(WATCH, [])];
const repos = [...new Set(entries.map((e) => e.repo))];
// Looked up by name a few at a time, the way the collector does, which costs far fewer requests than one per repository.
const found = await lookup(repos);
const stars = new Map(repos.filter((repo) => found.has(repo.toLowerCase())).map((repo) => [repo, found.get(repo.toLowerCase()).stargazers_count]));
const failed = repos.length - stars.size;
for (const repo of repos) if (!stars.has(repo)) console.error(`  not found this time: ${repo}`);
// Most of the list unreadable means GitHub or the network is at fault, not the repositories.
if (failed > repos.length * LIMITS.maxUnreadShare) {
  console.error(`${failed} of ${repos.length} repositories could not be read; nothing written`);
  process.exit(1);
}
let changed = 0;
for (const e of entries) {
  const item = found.get(e.repo.toLowerCase()), now = stars.get(e.repo);
  if (Number.isInteger(now) && now !== e.stars) { e.stars = now; changed += 1; }
  if (item) { if (item.archived) e.archived = true; else delete e.archived; }
}
const followed = sortEntries(entries);
const trendFrom = await trend(followed);
const { listed: next, watch, dropped } = settle(followed, was, config);
const now = new Set(next.map((e) => e.id)), added = next.filter((e) => !was.has(e.id));
const removed = followed.filter((e) => was.has(e.id) && !now.has(e.id)).map((e) => ({ id: e.id, reason: dropped.get(e.id) || `${e.stars} stars, +${e.gain || 0}: under the threshold and not rising fast; still watched` }));
if (removed.length > LIMITS.maxRemoved) {
  console.error(`${removed.length} entries leaving the list in one run is more than ${LIMITS.maxRemoved}; nothing written`);
  process.exit(1);
}
for (const e of added) console.error(`  listed: ${e.id} (${e.stars} stars, +${e.gain || 0})`);
for (const g of removed) console.error(`  removed: ${g.id} (${g.reason})`);
await writeJson(DATA, next);
await writeJson(WATCH, watch);
await queueReview(next, added.map((e) => ({ id: e.id, by: 'action' }))); // promoted entries are checked by the weekly task like any other
await writeJson(path.join(ROOT, 'data', 'meta.json'), { updatedAt: today(), trendFrom });
await import('./pages.mjs'); // the category pages list star counts
console.error(`stars read for ${stars.size} of ${repos.length} repositories, ${changed} changed; listed ${next.length} (${added.length} new, ${removed.length} removed), watching ${watch.length}; gains counted from ${trendFrom || 'nowhere yet'}`);
