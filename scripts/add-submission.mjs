#!/usr/bin/env node
// Turns a "Submit a skill" issue (English or Chinese form) into an entry in
// data/skills.json.
//
// Reads ISSUE_BODY and ISSUE_AUTHOR from the environment, writes a short
// result for the issue comment to RESULT_FILE (default: submission-result.md)
// and exits 1 when the submission is rejected. The reply is written in the
// language of the form that was used. The issue text is untrusted: it is only
// ever parsed as data.
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import {
  ROOT, DATA, WATCH, BLOCKLIST, queueReview, readJson, writeJson, probe, lookup, installsFor, kindFor,
  stats, today, sortEntries, DESCRIPTIONS, syncSubmissions, LIMITS,
} from './lib.mjs';

// Form labels and category names in both languages, mapped to one set of keys.
const FIELD = {
  'Repository URL': 'repo', 'Skill folder': 'path', Name: 'name', 'Short description': 'description', 'Install command': 'install', Category: 'category',
  仓库地址: 'repo', 'skill 所在目录': 'path', 名称: 'name', 简要说明: 'description', 安装命令: 'install', 分类: 'category',
};
const CATEGORY = {
  Engineering: 'dev', Design: 'design', Automation: 'automation', Research: 'data', Writing: 'writing', Knowledge: 'docs', Security: 'security', Collections: 'collection', Other: 'other',
  开发工程: 'dev', 设计前端: 'design', 自动化: 'automation', 数据研究: 'data', 写作营销: 'writing', 文档知识: 'docs', 安全: 'security', 合集清单: 'collection', 其他: 'other',
};
const TEXT = {
  en: {
    rejected: (reason) => `This submission did not pass the automatic check: ${reason}\n\nEdit the issue and it will be checked again.`,
    badUrl: 'the repository URL must look like https://github.com/owner/repo.',
    badPath: 'the skill folder contains unsupported characters.',
    noDescription: 'a short description is required.',
    longDescription: (n) => `please keep the description within ${n} characters.`,
    notFound: 'the repository was not found. Please check that it is public.',
    archived: 'the repository is archived.',
    fewStars: (need, has) => `assisted listings need at least ${need} stars; this repository has ${has}.`,
    blocked: 'this repository is on the do-not-list. Leave a comment here if you think that is a mistake.',
    listed: (id) => `${id} is already listed. To change it, edit data/skills.json in a pull request.`,
    inPack: (id) => `${id} is already listed as a whole, and its entry lets each skill inside be installed on its own, so this skill is covered.`,
    unreadable: 'the repository could not be read. Edit the issue later to try again.',
    noSkillIn: (dir) => `no SKILL.md was found under ${dir}/.`,
    noSkill: 'the repository has no SKILL.md and no .claude-plugin/marketplace.json.',
    badInstall: (n) => `the install command must be a single line of at most ${n} characters.`,
    installRepo: (repo) => `the install command must contain the repository name ${repo}.`,
    passed: (id) => `Checks passed. **${id}** is now listed and will show on the site within a few minutes. A maintainer looks over new entries once a week.`,
    install: 'Install command: ',
    owner: (who) => `@${who} is the repository owner.`,
    badge: 'You can show that the skill is listed by adding this badge to its README:',
    notOwner: (who) => `@${who} is not the repository owner; a maintainer will confirm authorship.`,
  },
  zh: {
    rejected: (reason) => `没有通过自动检查：${reason}\n\n修改这个 issue 的内容后会自动重新检查。`,
    badUrl: '仓库地址要写成 https://github.com/owner/repo 的形式。',
    badPath: 'skill 所在目录里有不支持的字符。',
    noDescription: '需要填写简要说明。',
    longDescription: (n) => `简要说明请控制在 ${n} 字以内。`,
    notFound: '找不到这个仓库，请确认它是公开的。',
    archived: '这个仓库已经归档。',
    fewStars: (need, has) => `辅助收录需要至少 ${need} 个 star，这个仓库目前有 ${has} 个。`,
    blocked: '这个仓库在不收录名单里，如有疑问请在这里留言。',
    listed: (id) => `${id} 已经收录了。要修改它，请直接改 data/skills.json 提合并请求。`,
    inPack: (id) => `${id} 已经整体收录，它的条目里可以单独安装其中每个 skill，所以这个 skill 已包含在内。`,
    unreadable: '读取不到仓库内容，请稍后修改 issue 重试。',
    noSkillIn: (dir) => `在 ${dir}/ 下没有找到 SKILL.md。`,
    noSkill: '仓库里没有找到 SKILL.md，也没有 .claude-plugin/marketplace.json。',
    badInstall: (n) => `安装命令须为单行，${n} 字符以内。`,
    installRepo: (repo) => `安装命令里需要包含仓库名 ${repo}。`,
    passed: (id) => `检查通过，**${id}** 已经收录，几分钟后会出现在网站上。新条目每周会有一次人工复核。`,
    install: '安装命令：',
    owner: (who) => `@${who} 是仓库所有者。`,
    badge: '可以把下面这个徽章加到 skill 的 README 里，表明它已被收录：',
    notOwner: (who) => `@${who} 不是仓库所有者，维护者会人工确认作者身份。`,
  },
};
// The site's address follows the repository the workflow runs in.
const [siteOwner, siteRepo] = (process.env.GITHUB_REPOSITORY || 'shane-zfx/skilldex').split('/');
const site = `https://${siteOwner.toLowerCase()}.github.io/${siteRepo}/`;
const resultFile = process.env.RESULT_FILE || 'submission-result.md';

// Issue forms render as "### Label\n\nvalue" blocks.
function parse(body) {
  const fields = { lang: 'en' };
  for (const block of body.replace(/\r/g, '').split(/^### /m).slice(1)) {
    const [label, ...rest] = block.split('\n');
    const key = FIELD[label.trim()], value = rest.join('\n').trim();
    if (!key) continue;
    if (/[\u3400-\u9fff]/.test(label)) fields.lang = 'zh'; // answer in the language of the form
    fields[key] = value === '_No response_' ? '' : value;
  }
  return fields;
}

const fields = parse(process.env.ISSUE_BODY || '');
const T = TEXT[fields.lang];
async function finish(ok, message) {
  await writeFile(resultFile, message + '\n');
  console.log(message);
  process.exit(ok ? 0 : 1);
}
const reject = (reason) => finish(false, T.rejected(reason));
const author = (process.env.ISSUE_AUTHOR || '').trim();
const config = await readJson(path.join(ROOT, 'config.json'));

const match = (fields.repo || '').trim().match(/^(?:https?:\/\/)?github\.com\/([A-Za-z0-9-]+)\/([A-Za-z0-9._-]+?)(?:\.git)?\/?$/);
if (!match) await reject(T.badUrl);
const subPath = (fields.path || '').trim().replace(/^\/+|\/+$/g, '');
if (subPath && !/^[A-Za-z0-9._\-/ ]+$/.test(subPath) || subPath.includes('..')) await reject(T.badPath);

const description = (fields.description || '').replace(/\s+/g, ' ').trim();
if (!description) await reject(T.noDescription);
if (description.length > LIMITS.descriptionChars) await reject(T.longDescription(LIMITS.descriptionChars));

const found = (await lookup([`${match[1]}/${match[2]}`])).get(`${match[1]}/${match[2]}`.toLowerCase());
if (!found) await reject(T.notFound);
const repo = found.full_name;
if (found.archived) await reject(T.archived);
if (found.stargazers_count < (config.submissionMinStars || 0)) {
  await reject(T.fewStars(config.submissionMinStars, found.stargazers_count));
}

const blocked = (await readJson(BLOCKLIST, [])).some((b) => b.repo.toLowerCase() === repo.toLowerCase());
if (blocked) await reject(T.blocked);

const entries = await readJson(DATA, []);
const id = subPath ? `${repo}/${subPath}` : repo;
if (entries.some((e) => e.id.toLowerCase() === id.toLowerCase())) {
  await reject(T.listed(id));
}
// A skill inside a repository that is already listed as a whole is covered by that entry.
const whole = entries.find((e) => !e.path && e.repo.toLowerCase() === repo.toLowerCase());
if (whole && subPath) await reject(T.inPack(whole.id));

const result = await probe(repo, subPath);
if (!result) await reject(T.unreadable);
if (subPath ? result.skillPaths[0] !== subPath : !(result.marketplace || result.skillPaths.length)) {
  await reject(subPath ? T.noSkillIn(subPath) : T.noSkill);
}

let install = (fields.install || '').trim();
if (install) {
  if (install.includes('\n') || install.length > LIMITS.installChars) await reject(T.badInstall(LIMITS.installChars));
  if (!install.toLowerCase().includes(repo.toLowerCase())) await reject(T.installRepo(repo));
}
// The author's own command comes first; the inferred ones follow.
const installs = installsFor(repo, subPath, result).filter((i) => i.cmd !== install);
if (install) installs.unshift({ via: /^npx\b/.test(install) ? 'npx' : /^\/plugin\b/.test(install) ? 'claude' : 'author', cmd: install });

const kind = subPath ? 'skill' : kindFor(found, result);
const name = (fields.name || '').replace(/\s+/g, ' ').trim().slice(0, LIMITS.nameChars)
  || (subPath ? subPath.split('/').pop() : found.name);
const skillPath = subPath || (kind === 'skill' ? result.skillPaths[0] : '');
const verifiedAuthor = author.toLowerCase() === found.owner.login.toLowerCase();

entries.push({
  id,
  name,
  repo,
  path: skillPath,
  url: skillPath ? `${found.html_url}/tree/HEAD/${skillPath}` : found.html_url,
  description,
  installs,
  kind,
  category: CATEGORY[(fields.category || '').trim()] || 'other',
  skillCount: subPath ? 1 : result.skillPaths.length,
  source: 'submitted',
  submittedBy: author,
  addedAt: today(),
  ...stats(found),
});
await writeJson(DATA, sortEntries(entries));
// A repository that was only being watched (too few stars for the automatic rule) is listed through its author's submission now.
const watched = await readJson(WATCH, []);
if (watched.some((e) => e.id === id)) await writeJson(WATCH, watched.filter((e) => e.id !== id));
// Index the submission; its description is translated at the next weekly update.
const issue = Number(process.env.ISSUE_NUMBER) || null;
await syncSubmissions(entries, await readJson(DESCRIPTIONS, {}), { [id]: { issue } });
await queueReview(entries, [{ id, by: author || 'unknown', issue }]); // checked by the weekly task, like collected entries

await finish(true, [
  T.passed(id),
  '',
  ...installs.map((i) => `- ${T.install}\`${i.cmd.replace(/`/g, '')}\``),
  `- ${(verifiedAuthor ? T.owner : T.notOwner)(author)}`,
  '',
  T.badge,
  '',
  '```markdown',
  `[![Listed on Skilldex](${site}assets/badge.svg)](${site}?q=${encodeURIComponent(name)})`,
  '```',
].join('\n'));
