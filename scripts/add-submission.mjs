#!/usr/bin/env node
// Turns a "提交 skill" issue into an entry in data/skills.json.
//
// Reads ISSUE_BODY and ISSUE_AUTHOR from the environment, writes a short
// result for the issue comment to RESULT_FILE (default: submission-result.md)
// and exits 1 when the submission is rejected. The issue text is untrusted:
// it is only ever parsed as data.
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import {
  ROOT, DATA, BLOCKLIST, readJson, writeJson, probe, lookup, installsFor, kindFor,
  stats, today, sortEntries, DESCRIPTIONS, syncSubmissions, LIMITS,
} from './lib.mjs';

const CATEGORY = {
  开发工程: 'dev', 设计与前端: 'design', 自动化与工具: 'automation', 数据与研究: 'data',
  写作与营销: 'writing', 文档与知识: 'docs', 安全: 'security', 合集与清单: 'collection', 其他: 'other',
};
const resultFile = process.env.RESULT_FILE || 'submission-result.md';

async function finish(ok, message) {
  await writeFile(resultFile, message + '\n');
  console.log(message);
  process.exit(ok ? 0 : 1);
}
const reject = (reason) => finish(false, `没有通过检查：${reason}\n\n修改这个 issue 的内容后会自动重新检查。\n\n_This submission did not pass the automatic check (reason above). Edit the issue and it will be checked again._`);

// Issue forms render as "### Label\n\nvalue" blocks.
function parse(body) {
  const fields = {};
  for (const block of body.replace(/\r/g, '').split(/^### /m).slice(1)) {
    const [label, ...rest] = block.split('\n');
    const value = rest.join('\n').trim();
    // Labels are bilingual ("仓库地址 / Repository URL"); the Chinese part is the key.
    fields[label.split(' / ')[0].trim()] = value === '_No response_' ? '' : value;
  }
  return fields;
}

const fields = parse(process.env.ISSUE_BODY || '');
const author = (process.env.ISSUE_AUTHOR || '').trim();
const config = await readJson(path.join(ROOT, 'config.json'));

const match = (fields['仓库地址'] || '').trim().match(/^(?:https?:\/\/)?github\.com\/([A-Za-z0-9-]+)\/([A-Za-z0-9._-]+?)(?:\.git)?\/?$/);
if (!match) await reject('仓库地址要写成 https://github.com/owner/repo 的形式。');
const subPath = (fields['skill 所在目录'] || '').trim().replace(/^\/+|\/+$/g, '');
if (subPath && !/^[A-Za-z0-9._\-/ ]+$/.test(subPath) || subPath.includes('..')) await reject('skill 所在目录里有不支持的字符。');

const description = (fields['简要说明'] || '').replace(/\s+/g, ' ').trim();
if (!description) await reject('需要填写简要说明。');
if (description.length > LIMITS.descriptionChars) await reject(`简要说明请控制在 ${LIMITS.descriptionChars} 字以内。`);

const found = (await lookup([`${match[1]}/${match[2]}`])).get(`${match[1]}/${match[2]}`.toLowerCase());
if (!found) await reject('找不到这个仓库，请确认它是公开的。');
const repo = found.full_name;
if (found.archived) await reject('这个仓库已经归档。');
if (found.stargazers_count < (config.submissionMinStars || 0)) {
  await reject(`作者提交需要至少 ${config.submissionMinStars} 个 star，这个仓库目前有 ${found.stargazers_count} 个。`);
}

const blocked = (await readJson(BLOCKLIST, [])).some((b) => b.repo.toLowerCase() === repo.toLowerCase());
if (blocked) await reject('这个仓库在不收录名单里，如有疑问请在这里留言。');

const entries = await readJson(DATA, []);
const id = subPath ? `${repo}/${subPath}` : repo;
if (entries.some((e) => e.id.toLowerCase() === id.toLowerCase())) {
  await reject(`${id} 已经收录了。要修改它，请直接改 data/skills.json 提合并请求。`);
}

const result = await probe(repo, subPath);
if (!result) await reject('读取不到仓库内容，请稍后修改 issue 重试。');
if (subPath ? result.skillPaths[0] !== subPath : !(result.marketplace || result.skillPaths.length)) {
  await reject(subPath ? `在 ${subPath}/ 下没有找到 SKILL.md。` : '仓库里没有找到 SKILL.md，也没有 .claude-plugin/marketplace.json。');
}

let install = (fields['安装命令'] || '').trim();
if (install) {
  if (install.includes('\n') || install.length > LIMITS.installChars) await reject(`安装命令须为单行，${LIMITS.installChars} 字符以内。`);
  if (!install.toLowerCase().includes(repo.toLowerCase())) await reject(`安装命令里需要包含仓库名 ${repo}。`);
}
// The author's own command comes first; the inferred ones follow.
const installs = installsFor(repo, subPath, result).filter((i) => i.cmd !== install);
if (install) installs.unshift({ via: /^npx\b/.test(install) ? 'npx' : /^\/plugin\b/.test(install) ? 'claude' : 'author', cmd: install });

const kind = subPath ? 'skill' : kindFor(found, result);
const name = (fields['名称'] || '').replace(/\s+/g, ' ').trim().slice(0, LIMITS.nameChars)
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
  category: CATEGORY[(fields['分类'] || '').split(' / ')[0]] || 'other',
  skillCount: subPath ? 1 : result.skillPaths.length,
  source: 'submitted',
  submittedBy: author,
  addedAt: today(),
  ...stats(found),
});
await writeJson(DATA, sortEntries(entries));
// Index the submission; its description is translated at the next weekly update.
const issue = Number(process.env.ISSUE_NUMBER) || null;
await syncSubmissions(entries, await readJson(DESCRIPTIONS, {}), { [id]: { issue } });

await finish(true, [
  `检查通过，已为 **${id}** 生成合并请求，维护者合并后就会出现在网站上。`,
  '',
  `_Checks passed. A pull request for **${id}** is open; the entry goes live once a maintainer merges it._`,
  '',
  ...installs.map((i) => `- 安装命令：\`${i.cmd.replace(/`/g, '')}\``),
  `- 提交者 @${author} ${verifiedAuthor ? '是仓库所有者。' : '不是仓库所有者，维护者会人工确认作者身份。'}`,
].join('\n'));
