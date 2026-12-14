#!/usr/bin/env node
// Writes the plain, script-free pages that search engines read, in English and
// Chinese, from data/skills.json, data/descriptions.json and data/packs.json:
//
//   c/<category>/        zh/c/<category>/        every skill in a category
//   s/<owner>/<repo>/    zh/s/<owner>/<repo>/    one page per skill
//   rising/              zh/rising/              the fastest risers
//   feed.xml             zh/feed.xml             newly listed skills, as RSS
//   sitemap.xml
//
// (A robots.txt would be ignored here: crawlers only read the one at the root
// of the domain.) Run it again whenever the data changes:
//
//   node scripts/pages.mjs
//
// The collector runs it at the end of every collection. A skill's own page
// carries no star count or date, so it is only rewritten when the skill itself
// changes; the numbers that move every run live on the category and rising pages.
import path from 'node:path';
import { mkdir, writeFile, rm } from 'node:fs/promises';
import { ROOT, DATA, DESCRIPTIONS, CATEGORIES, readJson, today } from './lib.mjs';

const SIZE = { rising: 30, feed: 40, related: 6, packShown: 60 };
const KINDS = { skill: ['Single skill', '单个 skill'], collection: ['Skill pack', '技能集'], list: ['List of skills', 'skill 清单'] };
const VIA = { npx: ['Any agent', '通用'], claude: ['Claude Code plugin marketplace', 'Claude Code 插件市场'], git: ['Clone into the skills folder', '克隆到 skills 目录'], author: ['From the author', '作者提供'] };
const TEXT = {
  en: {
    lang: 'en', root: '', other: 'zh/', otherLang: 'zh-CN', switchTo: '中文', pick: 0,
    home: 'Skilldex: a field guide to agent skills', open: 'Open the directory', by: 'by', more: 'More categories',
    catTitle: (cat) => `${cat} agent skills`,
    catLead: (n, cat, date) => `${n} highly starred agent skills on GitHub in the “${cat}” category, most starred first. Each has a one-line summary and an install command. Updated ${date}.`,
    catDescription: (n, cat) => `${n} highly starred ${cat.toLowerCase()} agent skills for Claude Code, Codex and other coding agents, with one-line summaries and install commands.`,
    skillTitle: (name) => `${name}: agent skill`,
    skillDescription: (name, text, cat) => `${name}, an agent skill in ${cat}. ${text}`.slice(0, 300),
    install: 'Install', inside: (n) => `Skills inside (${n})`, insideMore: (n) => `and ${n} more in the repository`, facts: 'Details', category: 'Category', kind: 'Kind', language: 'Language',
    licence: 'Licence', topics: 'Topics', repo: 'Repository', live: 'Stars and recent activity in the directory', related: (cat) => `More in ${cat}`, ask: 'Or ask from inside your agent:',
    risingTitle: 'Fastest rising agent skills', risingNav: 'Fastest rising',
    risingLead: (n, from, to) => `The ${n} agent skills that gained the most GitHub stars between ${from} and ${to}.`,
    risingNone: 'There is not enough history yet to rank by stars gained. Check back after the next update.',
    risingDescription: 'The agent skills gaining GitHub stars fastest right now, updated every three days.',
    gained: (n) => `+${n} stars`, feedTitle: 'Skilldex: newly listed agent skills', feedDescription: 'Agent skills newly added to the Skilldex field guide.',
  },
  zh: {
    lang: 'zh-CN', root: 'zh/', other: '', otherLang: 'en', switchTo: 'EN', pick: 1,
    home: 'Skilldex：agent skill 图鉴', open: '打开目录', by: '作者', more: '其他分类',
    catTitle: (cat) => `${cat}类 agent skill`,
    catLead: (n, cat, date) => `GitHub 上“${cat}”分类里 ${n} 个高 star 的 agent skill，按 star 数从高到低排列。每个都有一句话说明和安装命令。更新于 ${date}。`,
    catDescription: (n, cat) => `${n} 个高 star 的${cat}类 agent skill，适用于 Claude Code、Codex 等编程 agent，附一句话说明和安装命令。`,
    skillTitle: (name) => `${name}：agent skill`,
    skillDescription: (name, text, cat) => `${name}，${cat}类 agent skill。${text}`.slice(0, 200),
    install: '安装', inside: (n) => `包含的 skill（${n} 个）`, insideMore: (n) => `仓库里还有 ${n} 个`, facts: '信息', category: '分类', kind: '类型', language: '语言',
    licence: '许可证', topics: '话题', repo: '仓库', live: '到目录里看 star 数和最近活跃情况', related: (cat) => `${cat}里的其他 skill`, ask: '也可以在 agent 里直接问：',
    risingTitle: '上升最快的 agent skill', risingNav: '上升最快',
    risingLead: (n, from, to) => `${from} 到 ${to} 之间 GitHub star 涨得最多的 ${n} 个 agent skill。`,
    risingNone: '历史数据还不够，暂时无法按涨幅排名。下次更新后再来看。',
    risingDescription: '当前 GitHub star 涨得最快的 agent skill，每三天更新。',
    gained: (n) => `+${n} star`, feedTitle: 'Skilldex：新收录的 agent skill', feedDescription: 'Skilldex 图鉴新收录的 agent skill。',
  },
};

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);
const config = await readJson(path.join(ROOT, 'config.json'));
const site = config.site.replace(/\/*$/, '/');
const skills = (await readJson(DATA, [])).sort((a, b) => b.stars - a.stars);
const words = await readJson(DESCRIPTIONS, {});
const packs = await readJson(path.join(ROOT, 'data', 'packs.json'), {});
const meta = await readJson(path.join(ROOT, 'data', 'meta.json'), {});
const date = today();
const nf = { en: new Intl.NumberFormat('en'), zh: new Intl.NumberFormat('zh') };
const used = Object.keys(CATEGORIES).filter((k) => skills.some((e) => e.category === k));
// Only ids that are safe as a folder path get a page of their own.
const paged = new Set(skills.filter((e) => /^[\w.-]+(\/[\w.-]+)+$/.test(e.id) && !e.id.split('/').some((part) => /^\.+$/.test(part))).map((e) => e.id));
const textOf = (e, l) => (words[e.id] && words[e.id][l]) || e.description || '';
const github = (e) => (/^https:\/\/github\.com\//.test(e.url || '') ? e.url : `https://github.com/${e.repo}`);
const up = (folder) => '../'.repeat(folder.split('/').filter(Boolean).length);

/** The page every kind shares: head, header, and a link to the same page in the other language. */
function shell(l, folder, { title, description, body, ld, action }) {
  const T = TEXT[l], home = up(T.root + folder), url = `${site}${T.root}${folder}`, alt = `${site}${T.other}${folder}`;
  return `<!doctype html>
<html lang="${T.lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} · Skilldex</title>
<meta name="description" content="${esc(description)}">
<link rel="icon" href="${home}assets/icon.svg" type="image/svg+xml">
<link rel="icon" href="${home}assets/icon-32.png" sizes="32x32" type="image/png">
<link rel="apple-touch-icon" href="${home}assets/apple-touch-icon.png">
<link rel="canonical" href="${url}">
<link rel="alternate" hreflang="${T.lang}" href="${url}">
<link rel="alternate" hreflang="${T.otherLang}" href="${alt}">
<link rel="alternate" type="application/rss+xml" title="${esc(T.feedTitle)}" href="${site}${T.root}feed.xml">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Skilldex">
<meta property="og:title" content="${esc(title)} · Skilldex">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${site}assets/og.png">
<meta name="twitter:card" content="summary_large_image">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Figtree:wght@400;500&family=Geist+Mono:wght@400&family=Noto+Sans+SC:wght@400;500&display=swap" rel="stylesheet">
<link rel="stylesheet" href="${home}styles.css">
<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>
</head>
<body class="doc">
<header class="top">
  <a class="logo" href="${home}?lang=${l}" title="${esc(T.home)}"><img src="${home}assets/mark.svg" alt="" width="36" height="36">Skilldex</a>
  <nav class="doc__nav"><a class="doc__pill label" href="${home}?${action}lang=${l}#directory">${T.open}</a><a class="label" href="${home}${T.other}${folder}" hreflang="${T.otherLang}">${T.switchTo}</a></nav>
</header>
<main class="doc__main">
${body}
</main>
</body>
</html>
`;
}

/** One row of a list of skills. `extra` is the small print after the author's name. */
function item(e, l, home, extra) {
  const T = TEXT[l], cmd = (e.installs || [])[0]?.cmd || '';
  const href = paged.has(e.id) ? `${home}${T.root}s/${e.id}/` : github(e);
  return `    <li>
      <h2><a href="${esc(href)}">${esc(e.name)}</a> <small>${T.by} ${esc(e.repo.split('/')[0])}${extra ? ` · ${extra}` : ''}</small></h2>
      <p>${esc(textOf(e, l))}</p>${cmd ? `\n      <code>${esc(cmd)}</code>` : ''}
    </li>`;
}
const categoryLinks = (l, home, except) => `<nav class="doc__cats" aria-label="${TEXT[l].more}">
    <h2>${TEXT[l].more}</h2>
    ${used.filter((k) => k !== except).map((k) => `<a href="${home}${TEXT[l].root}c/${k}/">${esc(CATEGORIES[k][TEXT[l].pick])}</a>`).join('\n    ')}
    <a href="${home}${TEXT[l].root}rising/">${TEXT[l].risingNav}</a>
  </nav>`;

function categoryPage(key, l) {
  const T = TEXT[l], cat = CATEGORIES[key][T.pick], list = skills.filter((e) => e.category === key), folder = `c/${key}/`, home = up(T.root + folder);
  return shell(l, folder, {
    title: T.catTitle(cat), description: T.catDescription(list.length, cat), action: `cat=${key}&amp;`,
    ld: { '@context': 'https://schema.org', '@type': 'ItemList', name: T.catTitle(cat), numberOfItems: list.length,
      itemListElement: list.map((e, i) => ({ '@type': 'ListItem', position: i + 1, name: e.name, url: paged.has(e.id) ? `${site}${T.root}s/${e.id}/` : github(e) })) },
    body: `  <h1>${esc(T.catTitle(cat))}</h1>
  <p class="doc__lead">${esc(T.catLead(nf[l].format(list.length), cat, date))}</p>
  <ol class="doc__list">
${list.map((e) => item(e, l, home, `★ ${nf[l].format(e.stars)}`)).join('\n')}
  </ol>
  ${categoryLinks(l, home, key)}`,
  });
}

function skillPage(e, l) {
  const T = TEXT[l], cat = CATEGORIES[e.category]?.[T.pick] || '', folder = `s/${e.id}/`, home = up(T.root + folder), text = textOf(e, l);
  const pack = e.kind === 'collection' && !e.path ? packs[e.repo] : null, inner = pack ? pack.skills.slice(0, SIZE.packShown) : [];
  // Neighbours by name rather than by stars, so this page does not change every time the ranking shuffles.
  const peers = skills.filter((o) => o.category === e.category && o.id !== e.id).sort((a, b) => a.id.localeCompare(b.id));
  const start = peers.findIndex((o) => o.id.localeCompare(e.id) > 0), related = [...peers.slice(Math.max(0, start)), ...peers].slice(0, SIZE.related);
  const facts = [[T.category, cat && `<a href="${home}${T.root}c/${e.category}/">${esc(cat)}</a>`], [T.kind, esc(KINDS[e.kind]?.[T.pick] || '')], [T.language, esc(e.language)], [T.licence, esc(e.license)],
    [T.topics, (e.topics || []).map(esc).join(', ')], [T.repo, `<a href="${esc(github(e))}" rel="noopener">${esc(e.repo)}</a>`]].filter(([, v]) => v);
  return shell(l, folder, {
    title: T.skillTitle(e.name), description: T.skillDescription(e.name, text, cat), action: `q=${encodeURIComponent(e.name)}&amp;`,
    ld: { '@context': 'https://schema.org', '@type': 'SoftwareSourceCode', name: e.name, description: text, codeRepository: `https://github.com/${e.repo}`, url: `${site}${T.root}${folder}`,
      ...(e.language ? { programmingLanguage: e.language } : {}), ...(e.license ? { license: e.license } : {}), author: { '@type': 'Person', name: e.repo.split('/')[0] } },
    body: `  <h1>${esc(e.name)}</h1>
  <p class="doc__lead">${esc(text)}</p>
  <section class="doc__part">
    <h2>${T.install}</h2>
    <ul class="doc__cmds">
${(e.installs || []).map((i) => `      <li><code>${esc(i.cmd)}</code> <small>${esc(VIA[i.via]?.[T.pick] || '')}</small></li>`).join('\n')}
    </ul>
    <p class="doc__note">${T.ask} <code>/skilldex ${esc(e.name)}</code></p>
  </section>${inner.length ? `
  <section class="doc__part">
    <h2>${T.inside(nf[l].format(pack.total))}</h2>
    <ul class="doc__cmds">
${inner.map((p) => `      <li><code>npx skills add ${esc(e.repo)} --skill ${esc(p.split('/').pop())}</code></li>`).join('\n')}
    </ul>${pack.total > inner.length ? `\n    <p class="doc__note">${T.insideMore(nf[l].format(pack.total - inner.length))}</p>` : ''}
  </section>` : ''}
  <section class="doc__part">
    <h2>${T.facts}</h2>
    <dl class="doc__facts">
${facts.map(([k, v]) => `      <dt>${k}</dt><dd>${v}</dd>`).join('\n')}
    </dl>
    <p class="doc__note"><a href="${home}?q=${encodeURIComponent(e.name)}&amp;lang=${l}#directory">${T.live}</a></p>
  </section>${related.length ? `
  <section class="doc__part">
    <h2>${esc(T.related(cat))}</h2>
    <ol class="doc__list">
${related.map((o) => item(o, l, home, '')).join('\n')}
    </ol>
  </section>` : ''}
  ${categoryLinks(l, home, e.category)}`,
  });
}

const risers = meta.trendFrom ? skills.filter((e) => e.gain > 0).sort((a, b) => b.gain - a.gain || b.stars - a.stars).slice(0, SIZE.rising) : [];
function risingPage(l) {
  const T = TEXT[l], folder = 'rising/', home = up(T.root + folder);
  return shell(l, folder, {
    title: T.risingTitle, description: T.risingDescription, action: 'sort=rising&amp;',
    ld: { '@context': 'https://schema.org', '@type': 'ItemList', name: T.risingTitle, numberOfItems: risers.length,
      itemListElement: risers.map((e, i) => ({ '@type': 'ListItem', position: i + 1, name: e.name, url: paged.has(e.id) ? `${site}${T.root}s/${e.id}/` : github(e) })) },
    body: `  <h1>${T.risingTitle}</h1>
  <p class="doc__lead">${esc(risers.length ? T.risingLead(risers.length, meta.trendFrom, meta.updatedAt || date) : T.risingNone)}</p>
  <ol class="doc__list doc__list--ranked">
${risers.map((e) => item(e, l, home, `${T.gained(nf[l].format(e.gain))} · ★ ${nf[l].format(e.stars)}`)).join('\n')}
  </ol>
  ${categoryLinks(l, home, '')}`,
  });
}

const newest = [...skills].filter((e) => e.addedAt).sort((a, b) => b.addedAt.localeCompare(a.addedAt) || a.id.localeCompare(b.id)).slice(0, SIZE.feed);
const feed = (l) => `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
<channel>
<title>${esc(TEXT[l].feedTitle)}</title>
<link>${site}${TEXT[l].root}</link>
<description>${esc(TEXT[l].feedDescription)}</description>
<language>${TEXT[l].lang}</language>
<atom:link href="${site}${TEXT[l].root}feed.xml" rel="self" type="application/rss+xml"/>
${newest.map((e) => `<item>
<title>${esc(e.name)}</title>
<link>${paged.has(e.id) ? `${site}${TEXT[l].root}s/${e.id}/` : esc(github(e))}</link>
<guid isPermaLink="false">skilldex:${esc(e.id)}</guid>
<pubDate>${new Date(`${e.addedAt}T00:00:00Z`).toUTCString()}</pubDate>
<category>${esc(CATEGORIES[e.category]?.[TEXT[l].pick] || '')}</category>
<description>${esc(textOf(e, l))}</description>
</item>`).join('\n')}
</channel>
</rss>
`;

const urls = [site];
async function put(l, folder, html) {
  const dir = path.join(ROOT, TEXT[l].root, folder);
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, 'index.html'), html);
  urls.push(`${site}${TEXT[l].root}${folder}`);
}
for (const l of Object.keys(TEXT)) {
  // Folders are rebuilt from nothing, so a category that emptied out or a skill that was removed leaves no stale page.
  for (const folder of ['c', 's', 'rising']) await rm(path.join(ROOT, TEXT[l].root, folder), { recursive: true, force: true });
  for (const key of used) await put(l, `c/${key}/`, categoryPage(key, l));
  await put(l, 'rising/', risingPage(l));
  for (const e of skills) if (paged.has(e.id)) await put(l, `s/${e.id}/`, skillPage(e, l));
  await writeFile(path.join(ROOT, TEXT[l].root, 'feed.xml'), feed(l));
}
await writeFile(path.join(ROOT, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url><loc>${u}</loc></url>`).join('\n')}
</urlset>
`);
console.error(`pages written: ${used.length * 2} category, ${paged.size * 2} skill and 2 rising pages, 2 feeds and sitemap.xml (${urls.length} addresses)`);
