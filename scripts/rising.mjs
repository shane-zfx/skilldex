#!/usr/bin/env node
// Daily star count: reads every listed repository's current stars, works out
// how many each has gained (the "fastest rising" order) and rebuilds the
// category pages. It adds nothing, removes nothing and reads no repository
// contents; that is the collector's job.
//
//   node scripts/rising.mjs
//
// A repository that cannot be read this time keeps the count it had.
import path from 'node:path';
import { ROOT, DATA, LIMITS, readJson, writeJson, lookup, trend, today, sortEntries } from './lib.mjs';

const entries = await readJson(DATA, []);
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
  const now = stars.get(e.repo);
  if (Number.isInteger(now) && now !== e.stars) { e.stars = now; changed += 1; }
}
const next = sortEntries(entries);
const trendFrom = await trend(next);
await writeJson(DATA, next);
await writeJson(path.join(ROOT, 'data', 'meta.json'), { updatedAt: today(), trendFrom });
await import('./pages.mjs'); // the category pages list star counts
console.error(`stars read for ${stars.size} of ${repos.length} repositories, ${changed} entries changed, gains counted from ${trendFrom || 'nowhere yet'}`);
