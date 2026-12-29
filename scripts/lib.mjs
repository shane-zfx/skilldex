// Shared helpers for the collector and the submission handler.
import { readFile, writeFile, mkdtemp, rm } from 'node:fs/promises';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const run = promisify(execFile);

// Limits and timings shared by the maintenance scripts.
export const LIMITS = {
  searchPageSize: 100,        // results per search page (GitHub's maximum)
  searchMaxPages: 10,         // GitHub serves at most 1000 results per query
  lookupBatch: 5,             // repositories per by-name lookup
  lookupPageSize: 10,
  pool: 6,                    // repositories read at once
  saveEvery: 50,              // a long read saves what it has after this many repositories
  packSkills: 60,             // inner skills listed per pack
  descriptionChars: 200,      // a submitted description
  installChars: 200,          // a submitted install command
  nameChars: 60,              // a submitted name
  zhChars: 300,               // a translated description
  enChars: 400,
  logUrlChars: 80,
  trendDays: 7,               // star gains are measured against a snapshot about this old
  historyDays: 21,            // older snapshots are dropped
  lineBatch: 1000,            // inner skills handed out at a time for a one-line Chinese description
  lineSourceChars: 200,       // how much of an inner skill's description that line is written from
  innerSearchChars: 120,      // how much of an inner skill's own description the search looks through
  lineChars: 40,              // the line itself
  innerWordChars: 300,        // a pack's inner skill: its own description, cut to this
  maxUnreadShare: 0.2,        // the daily star count gives up when more than this share of repositories cannot be read
  keepShare: 0.95,            // a listed entry stays until its stars fall below this share of the threshold, so one near the line does not flicker in and out
  maxRemoved: 60,             // more listed entries than this leaving in one run is treated as a fault
  maxAdded: 150,             // more new entries than this in one run is treated as a fault
};
export const TIMING = {
  gitCloneMs: 120000,         // give up on reading a repository after this long
  rateLimitMinMs: 5000,       // shortest and longest wait when GitHub says slow down
  rateLimitMaxMs: 65000,
};
const GIT_OUTPUT_BYTES = 256 * 1024 * 1024;
const STATUS = { unauthorized: 401, forbidden: 403, tooMany: 429, unprocessable: 422 };

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const DATA = path.join(ROOT, 'data', 'skills.json');
export const WATCH = path.join(ROOT, 'data', 'watch.json'); // vetted repositories below the star threshold, watched for a fast rise
export const BLOCKLIST = path.join(ROOT, 'data', 'blocklist.json');
export const DESCRIPTIONS = path.join(ROOT, 'data', 'descriptions.json');
export const SUBMISSIONS = path.join(ROOT, 'data', 'submissions.json');
export const HISTORY = path.join(ROOT, 'data', 'history.json'); // star counts of the last few weeks, for the gains
export const CONTENT = path.join(ROOT, 'data', 'content'); // what the skills inside each pack say of themselves: an index, and one file per pack
export const REVIEW = path.join(ROOT, 'data', 'review.json'); // entries nobody has checked yet

// Category names, English then Chinese. The site (app.js) and the /skilldex script keep their own copies.
export const CATEGORIES = {
  dev: ['Engineering', '开发工程'], design: ['Design', '设计前端'], automation: ['Automation', '自动化'], data: ['Research', '数据研究'],
  writing: ['Writing', '写作营销'], docs: ['Knowledge', '文档知识'], security: ['Security', '安全'], collection: ['Collections', '合集清单'], other: ['Other', '其他'],
};

/** Somebody else's text with line ends evened out and control and invisible characters removed. */
export const tidy = (text) => String(text || '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g, '');
export const hasChinese = (text) => /[\u3400-\u9fff]/.test(text || '');

/**
 * data/submissions.json is the index of skills their authors submitted by
 * hand: who sent each one, from which issue, when, and whether its description
 * has been translated yet. It is rebuilt from data/skills.json, so it cannot
 * drift; details already recorded (issue number, translation date) are kept.
 */
export async function syncSubmissions(entries, records, extra = {}) {
  const before = new Map((await readJson(SUBMISSIONS, [])).map((s) => [s.id, s]));
  const index = entries.filter((e) => e.source === 'submitted').map((e) => {
    const old = before.get(e.id) || {};
    const source = (e.description || '').trim();
    const record = records[e.id];
    const done = Boolean(record && record.source === source && record.zh && record.en);
    return {
      id: e.id,
      repo: e.repo,
      submittedBy: e.submittedBy || old.submittedBy || '',
      issue: extra[e.id]?.issue ?? old.issue ?? null,
      addedAt: e.addedAt || old.addedAt || '',
      translated: done,
      translatedAt: done ? old.translatedAt || today() : null,
    };
  }).sort((a, b) => (b.addedAt || '').localeCompare(a.addedAt || '') || a.id.localeCompare(b.id));
  await writeJson(SUBMISSIONS, index);
  return index;
}

/**
 * Adds entries to the review queue (data/review.json). Everything that reaches
 * the list without a maintainer reading it first waits here for the weekly
 * task: `by` is "action" for the collector or the GitHub login of the person
 * who submitted it. Entries no longer in the list are dropped from the queue.
 */
export async function queueReview(entries, items) {
  const live = new Set(entries.map((e) => e.id));
  const queue = new Map((await readJson(REVIEW, [])).map((q) => [q.id, q]));
  for (const item of items) if (!queue.has(item.id)) queue.set(item.id, { addedAt: today(), ...item });
  const next = [...queue.values()].filter((q) => live.has(q.id))
    .sort((a, b) => (a.addedAt || '').localeCompare(b.addedAt || '') || a.id.localeCompare(b.id));
  await writeJson(REVIEW, next);
  return next;
}

/**
 * The listing rule, applied to everything that is listed or watched. An entry is listed when it has at least
 * config.minStars stars, or, short of that, when it gained at least config.rising.gain stars over the trend window
 * (about a week). Once listed it stays until it is clearly out: below LIMITS.keepShare of the threshold and gaining
 * less than config.rising.keep. An archived repository is dropped altogether. The rest are watched, as long as they
 * have config.watchStars stars, so that a rise can be seen. An author's own submission is not held to the star rule:
 * it stays listed unless its repository is archived.
 * `was` holds the ids listed before this run. Returns { listed, watch, dropped }, where `dropped` maps the id of
 * each entry that is no longer followed at all to the reason.
 */
export function settle(pool, was, config) {
  const min = config.minStars || 0, rise = config.rising || {}, floor = config.watchStars ?? min;
  const listed = [], watch = [], dropped = new Map();
  for (const e of pool) {
    const held = was.has(e.id), gain = e.gain || 0;
    const enough = e.source === 'submitted' || e.stars >= min * (held ? LIMITS.keepShare : 1), climbing = rise.gain > 0 && gain >= (held ? rise.keep : rise.gain);
    if (e.archived) dropped.set(e.id, 'archived');
    else if (enough || climbing) listed.push(e);
    else if (e.stars >= floor) watch.push(e);
    else dropped.set(e.id, 'too few stars to keep watching');
  }
  return { listed, watch, dropped };
}

/**
 * Star gains. Each run stores the day's star counts in data/history.json and
 * sets every entry's `gain`: stars gained since the newest snapshot that is at
 * least LIMITS.trendDays old, or since the oldest one while the history is
 * still shorter than that. Returns the date the gains are counted from, or ''
 * when there is nothing to compare with yet. `moved` maps old ids to new ones.
 */
export async function trend(entries, moved = new Map(), write = true) {
  const day = today(), ago = (n) => new Date(Date.now() - n * 864e5).toISOString().slice(0, 10);
  const move = (snap) => ({ date: snap.date, stars: Object.fromEntries(Object.entries(snap.stars).map(([id, n]) => [moved.get(id) || id, n])) });
  const all = (await readJson(HISTORY, [])).map(move).sort((a, b) => a.date.localeCompare(b.date));
  const earlier = all.filter((s) => s.date !== day && s.date >= ago(LIMITS.historyDays));
  // On the very first day there is nothing older to compare with, so the day's first snapshot is kept as the
  // baseline and later runs that day are measured against it.
  const sameDay = all.filter((s) => s.date === day).slice(0, 1), past = earlier.length ? earlier : sameDay;
  const base = past.filter((s) => s.date <= ago(LIMITS.trendDays)).pop() || past[0];
  for (const e of entries) {
    if (base && e.id in base.stars) e.gain = e.stars - base.stars[e.id];
    else delete e.gain;
  }
  const now = { date: day, stars: Object.fromEntries(entries.map((e) => [e.id, e.stars]).sort(([a], [b]) => a.localeCompare(b))) };
  if (write) await writeJson(HISTORY, earlier.length || !sameDay.length ? [...earlier, now] : sameDay);
  return base ? base.date : '';
}

const TOKEN = process.env.GITHUB_TOKEN || process.env.GH_TOKEN || '';
let tokenOk = Boolean(TOKEN);

/**
 * Rebuild data/content/search.json from the per-pack files: for every skill
 * inside a pack, its Chinese line and the start of its own description, so
 * the site and the /skilldex script can search them without fetching 400 files.
 */
export async function writeInnerSearch() {
  const index = await readJson(path.join(CONTENT, 'index.json'), {}), out = {};
  for (const id of Object.keys(index).filter((k) => index[k].has === 'skills').sort()) {
    const skills = (await readJson(path.join(CONTENT, `${id}.json`), {})).skills || {};
    out[id] = Object.fromEntries(Object.entries(skills).map(([folder, sk]) => [folder, [sk.zh || '', sk.description.length > LIMITS.innerSearchChars ? `${sk.description.slice(0, LIMITS.innerSearchChars).replace(/\s+\S*$/, '')}…` : sk.description]]));
  }
  await writeFile(path.join(CONTENT, 'search.json'), `${JSON.stringify(out)}\n`);
}

export async function readJson(file, fallback) {
  try {
    return JSON.parse(await readFile(file, 'utf8'));
  } catch (err) {
    if (err.code === 'ENOENT' && fallback !== undefined) return fallback;
    throw err;
  }
}

export async function writeJson(file, value) {
  await writeFile(file, JSON.stringify(value, null, 2) + '\n');
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** GitHub REST call. Falls back to anonymous access when the token is rejected. */
export async function gh(url, { retries = 3 } = {}) {
  const full = url.startsWith('http') ? url : `https://api.github.com${url}`;
  for (let attempt = 0; ; attempt++) {
    const headers = {
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'skilldex-collector',
    };
    if (tokenOk) headers.Authorization = `Bearer ${TOKEN}`;
    const res = await fetch(full, { headers });
    if (res.status === STATUS.unauthorized && tokenOk) {
      tokenOk = false; // bad token: anonymous access still works for public data
      continue;
    }
    if ((res.status === STATUS.forbidden || res.status === STATUS.tooMany) && attempt < retries) {
      const reset = Number(res.headers.get('x-ratelimit-reset')) * 1000;
      const retryAfter = Number(res.headers.get('retry-after')) * 1000;
      const wait = Math.min(Math.max(retryAfter || reset - Date.now() || 0, TIMING.rateLimitMinMs), TIMING.rateLimitMaxMs);
      console.error(`  rate limited on ${full.slice(0, LIMITS.logUrlChars)}; waiting ${Math.round(wait / 1000)}s`);
      await sleep(wait);
      continue;
    }
    if (!res.ok) {
      const err = new Error(`GitHub ${res.status} for ${full}`);
      err.status = res.status;
      throw err;
    }
    return res.json();
  }
}

/**
 * List every file path on a repository's default branch. Uses a shallow,
 * blob-less clone, so it needs only git and spends no API quota.
 */
async function listFiles(repo) {
  const dir = await mkdtemp(path.join(tmpdir(), 'skilldex-'));
  try {
    const env = { ...process.env, GIT_TERMINAL_PROMPT: '0' };
    await run('git', ['clone', '--quiet', '--depth', '1', '--filter=blob:none', '--no-checkout',
      `https://github.com/${repo}.git`, dir], { env, timeout: TIMING.gitCloneMs });
    const { stdout } = await run('git', ['-C', dir, '-c', 'core.quotePath=false', 'ls-tree', '-r', '--name-only', 'HEAD'],
      { env, maxBuffer: GIT_OUTPUT_BYTES });
    return stdout.split('\n').filter(Boolean);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/**
 * Read a few files from a repository's default branch. `choose` gets every
 * path in the repository and returns the ones wanted; the result maps each of
 * those to its text. One shallow, blob-less clone, then one fetch for the
 * chosen files. Returns null when the repository cannot be read.
 */
export async function readFiles(repo, choose) {
  const dir = await mkdtemp(path.join(tmpdir(), 'skilldex-'));
  const env = { ...process.env, GIT_TERMINAL_PROMPT: '0' }, git = (args) => run('git', ['-C', dir, ...args], { env, timeout: TIMING.gitCloneMs, maxBuffer: GIT_OUTPUT_BYTES });
  try {
    await run('git', ['clone', '--quiet', '--depth', '1', '--filter=blob:none', '--no-checkout',
      `https://github.com/${repo}.git`, dir], { env, timeout: TIMING.gitCloneMs });
    const { stdout } = await git(['-c', 'core.quotePath=false', 'ls-tree', '-r', 'HEAD']);
    const blobs = new Map(); // path -> the id of its contents
    for (const line of stdout.split('\n')) {
      const [info, file] = line.split('\t');
      if (file && info.split(' ')[1] === 'blob') blobs.set(file, info.split(' ')[2]);
    }
    const wanted = choose([...blobs.keys()]).filter((p) => blobs.has(p));
    const files = {};
    if (!wanted.length) return files;
    // The contents are fetched in one request and read straight out of git: nothing is checked out and nothing is run.
    await git(['-c', 'fetch.negotiationAlgorithm=noop', 'fetch', '--quiet', '--no-tags', '--no-write-fetch-head', '--recurse-submodules=no', '--filter=blob:none', 'origin', ...new Set(wanted.map((p) => blobs.get(p)))]);
    for (const p of wanted) files[p] = (await git(['cat-file', 'blob', blobs.get(p)])).stdout;
    return files;
  } catch (err) {
    console.error(`  could not read ${repo}: ${String(err.message).split('\n')[0]}`);
    return null;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/**
 * Look inside a repository: where its SKILL.md files are and whether it is a
 * Claude Code plugin marketplace. `subPath` narrows the look to one folder.
 * Returns null when the repository cannot be read.
 */
export async function probe(repo, subPath = '') {
  const base = subPath ? subPath.replace(/^\/+|\/+$/g, '') + '/' : '';
  let paths;
  try {
    paths = await listFiles(repo);
  } catch (err) {
    console.error(`  could not read ${repo}: ${String(err.message).split('\n')[0]}`);
    return null;
  }
  const skillPaths = paths
    .filter((p) => /(^|\/)SKILL\.md$/i.test(p) && p.startsWith(base))
    .map((p) => p.replace(/\/?SKILL\.md$/i, ''));
  return { marketplace: !base && paths.includes('.claude-plugin/marketplace.json'), skillPaths };
}

/** The commit a repository's default branch points at, or '' when it cannot be read. */
export async function headOf(repo) {
  try {
    const { stdout } = await run('git', ['ls-remote', `https://github.com/${repo}.git`, 'HEAD'],
      { env: { ...process.env, GIT_TERMINAL_PROMPT: '0' }, timeout: TIMING.gitCloneMs });
    return stdout.split(/\s/)[0] || '';
  } catch {
    return '';
  }
}

/** Fetch repository records by name through the search API, five at a time. */
export async function lookup(repos) {
  const out = new Map();
  for (let i = 0; i < repos.length; i += LIMITS.lookupBatch) {
    const q = repos.slice(i, i + LIMITS.lookupBatch).map((r) => `repo:${r}`).join(' ') + ' fork:true';
    try {
      const res = await gh(`/search/repositories?q=${encodeURIComponent(q)}&per_page=${LIMITS.lookupPageSize}`);
      for (const item of res.items) out.set(item.full_name.toLowerCase(), item);
    } catch (err) {
      if (err.status !== STATUS.unprocessable) throw err; // none of these repositories is visible any more
    }
  }
  return out;
}

/**
 * Every way to install a repository, most portable first:
 *   npx     the `skills` CLI, which installs into any supported agent
 *   claude  Claude Code's plugin marketplace, when the repository is one
 *   git     a plain clone, for a repository that is itself a single skill
 */
export function installsFor(repo, subPath, found) {
  const out = [];
  if (subPath) {
    out.push({ via: 'npx', cmd: `npx skills add ${repo} --skill ${subPath.split('/').filter(Boolean).pop()}` });
    return out;
  }
  if (found.skillPaths.length) out.push({ via: 'npx', cmd: `npx skills add ${repo}` });
  if (found.marketplace) out.push({ via: 'claude', cmd: `/plugin marketplace add ${repo}` });
  if (found.skillPaths.length === 1 && found.skillPaths[0] === '') {
    out.push({ via: 'git', cmd: `git clone https://github.com/${repo} ~/.claude/skills/${repo.split('/')[1]}` });
  }
  return out;
}

export function kindFor(repoData, found) {
  const name = repoData.name.toLowerCase();
  const topics = repoData.topics || [];
  if (name.startsWith('awesome') || topics.includes('awesome') || topics.includes('awesome-list')) return 'list';
  if (found.skillPaths.length === 1) return 'skill';
  return 'collection';
}

const CATEGORY_RULES = [
  ['design', /\b(design|ui|ux|frontend|front-end|css|figma|tailwind|animation|slides?|ppt|poster|diagram)\b/],
  ['security', /\b(security|pentest|ctf|vulnerab|audit|red[- ]team|osint)\b/],
  ['data', /\b(data|research|science|scientific|analytics|sql|finance|trading|bioinformatics|paper|academic)\b/],
  ['docs', /\b(docx?|pdf|xlsx|excel|word|office|document|spreadsheet|obsidian|notion|markdown)\b/],
  ['writing', /\b(writing|write|copywriting|blog|seo|marketing|content|humaniz|novel|translation)\b/],
  ['automation', /\b(automation|workflow|browser|scrap|productivity|memory|mcp|orchestrat|multi-agent|subagent)\b/],
  ['dev', /\b(code|coding|developer|development|engineering|test|tdd|debug|git|devops|kubernetes|docker|terraform|rust|python|typescript|react|ios|swift|android|api|backend)\b/],
];

export function categoryFor(repoData, kind) {
  if (kind === 'list') return 'collection';
  const text = `${repoData.name} ${repoData.description || ''} ${(repoData.topics || []).join(' ')}`.toLowerCase();
  for (const [category, re] of CATEGORY_RULES) if (re.test(text)) return category;
  return kind === 'collection' ? 'collection' : 'other';
}

/** Fields the collector refreshes on every run. Everything else is left to people. */
export function stats(repoData) {
  return {
    repoId: repoData.id,              // GitHub's own number for the repository; it survives a rename
    stars: repoData.stargazers_count,
    avatar: repoData.owner?.avatar_url || '',
    topics: repoData.topics || [],
    language: repoData.language || '',
    license: repoData.license?.spdx_id && repoData.license.spdx_id !== 'NOASSERTION' ? repoData.license.spdx_id : '',
    pushedAt: repoData.pushed_at,
  };
}

export function today() {
  return new Date().toISOString().slice(0, 10);
}

export function sortEntries(entries) {
  return entries.sort((a, b) => b.stars - a.stars || a.id.localeCompare(b.id));
}

export async function pool(items, size, fn) {
  const out = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(size, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i], i);
      }
    }),
  );
  return out;
}
