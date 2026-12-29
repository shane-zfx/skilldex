#!/usr/bin/env node
// Writes the plain, script-free pages that search engines read: one page per
// category in English (c/<category>/) and Chinese (zh/c/<category>/), plus
// sitemap.xml (a robots.txt would be ignored here: crawlers only read the one at the root of the domain). Everything comes from data/skills.json and
// data/descriptions.json, so run it again whenever those change:
//
//   node scripts/pages.mjs
//
// The collector runs it at the end of every collection.
import path from 'node:path';
import { mkdir, writeFile, rm } from 'node:fs/promises';
import { ROOT, DATA, DESCRIPTIONS, CATEGORIES, readJson, today } from './lib.mjs';

const TEXT = {
  en: {
    lang: 'en', dir: 'c', other: 'zh/c', otherLang: 'zh-CN', switchTo: '中文',
    title: (cat) => `${cat} agent skills`,
    lead: (n, cat, date) => `${n} highly starred agent skills on GitHub in the “${cat}” category, most starred first. Each has a one-line summary and an install command. Updated ${date}.`,
    description: (n, cat) => `${n} highly starred ${cat.toLowerCase()} agent skills for Claude Code, Codex and other coding agents, with one-line summaries and install commands.`,
    open: 'Open the directory', all: 'All categories', stars: 'stars', by: 'by', more: 'More categories', home: 'Skilldex: a field guide to agent skills',
  },
  zh: {
    lang: 'zh-CN', dir: 'zh/c', other: 'c', otherLang: 'en', switchTo: 'EN',
    title: (cat) => `${cat}类 agent skill`,
    lead: (n, cat, date) => `GitHub 上“${cat}”分类里 ${n} 个高 star 的 agent skill，按 star 数从高到低排列。每个都有一句话说明和安装命令。更新于 ${date}。`,
    description: (n, cat) => `${n} 个高 star 的${cat}类 agent skill，适用于 Claude Code、Codex 等编程 agent，附一句话说明和安装命令。`,
    open: '打开目录', all: '全部分类', stars: 'star', by: '作者', more: '其他分类', home: 'Skilldex：agent skill 图鉴',
  },
};

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (ch) => `&#${ch.charCodeAt(0)};`);
const config = await readJson(path.join(ROOT, 'config.json'));
const site = config.site.replace(/\/*$/, '/');
const skills = (await readJson(DATA, [])).sort((a, b) => b.stars - a.stars);
const words = await readJson(DESCRIPTIONS, {});
const date = today();
const nf = { en: new Intl.NumberFormat('en'), zh: new Intl.NumberFormat('zh') };
const used = Object.keys(CATEGORIES).filter((k) => skills.some((e) => e.category === k));

function page(key, l) {
  const T = TEXT[l], cat = CATEGORIES[key][l === 'en' ? 0 : 1], list = skills.filter((e) => e.category === key);
  const up = '../'.repeat(T.dir.split('/').length + 1), url = `${site}${T.dir}/${key}/`, alt = `${site}${T.other}/${key}/`;
  const items = list.map((e) => {
    const text = (words[e.id] && words[e.id][l]) || e.description || '', cmd = (e.installs || [])[0]?.cmd || '';
    const href = /^https:\/\/github\.com\//.test(e.url || '') ? e.url : `https://github.com/${e.repo}`;
    return `    <li>
      <h2><a href="${esc(href)}" rel="noopener">${esc(e.name)}</a> <small>${T.by} ${esc(e.repo.split('/')[0])} · ★ ${nf[l].format(e.stars)}</small></h2>
      <p>${esc(text)}</p>${cmd ? `\n      <code>${esc(cmd)}</code>` : ''}
    </li>`;
  }).join('\n');
  const ld = { '@context': 'https://schema.org', '@type': 'ItemList', name: T.title(cat), numberOfItems: list.length,
    itemListElement: list.map((e, i) => ({ '@type': 'ListItem', position: i + 1, name: e.name, url: `https://github.com/${e.repo}` })) };
  return `<!doctype html>
<html lang="${T.lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(T.title(cat))} · Skilldex</title>
<meta name="description" content="${esc(T.description(list.length, cat))}">
<link rel="icon" href="${up}assets/icon.svg" type="image/svg+xml">
<link rel="icon" href="${up}assets/icon-32.png" sizes="32x32" type="image/png">
<link rel="apple-touch-icon" href="${up}assets/apple-touch-icon.png">
<link rel="canonical" href="${url}">
<link rel="alternate" hreflang="${T.lang}" href="${url}">
<link rel="alternate" hreflang="${T.otherLang}" href="${alt}">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Skilldex">
<meta property="og:title" content="${esc(T.title(cat))} · Skilldex">
<meta property="og:description" content="${esc(T.description(list.length, cat))}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${site}assets/og.png">
<meta name="twitter:card" content="summary_large_image">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Figtree:wght@400;500&family=Geist+Mono:wght@400&family=Noto+Sans+SC:wght@400;500&display=swap" rel="stylesheet">
<link rel="stylesheet" href="${up}styles.css">
<script type="application/ld+json">${JSON.stringify(ld).replace(/</g, '\\u003c')}</script>
</head>
<body class="doc">
<header class="top">
  <a class="logo" href="${up}?lang=${l}" title="${esc(T.home)}"><img src="${up}assets/mark.svg" alt="" width="36" height="36">Skilldex</a>
  <nav class="doc__nav"><a class="doc__pill label" href="${up}?cat=${key}&amp;lang=${l}#directory">${T.open}</a><a class="label" href="${up}${T.other}/${key}/" hreflang="${T.otherLang}">${T.switchTo}</a></nav>
</header>
<main class="doc__main">
  <h1>${esc(T.title(cat))}</h1>
  <p class="doc__lead">${esc(T.lead(nf[l].format(list.length), cat, date))}</p>
  <ol class="doc__list">
${items}
  </ol>
  <nav class="doc__cats" aria-label="${T.more}">
    <h2>${T.more}</h2>
    ${used.filter((k) => k !== key).map((k) => `<a href="../${k}/">${esc(CATEGORIES[k][l === 'en' ? 0 : 1])}</a>`).join('\n    ')}
  </nav>
</main>
</body>
</html>
`;
}

const urls = [site];
for (const l of Object.keys(TEXT)) {
  await rm(path.join(ROOT, TEXT[l].dir), { recursive: true, force: true }); // categories that emptied out leave no stale page
  for (const key of used) {
    const dir = path.join(ROOT, TEXT[l].dir, key);
    await mkdir(dir, { recursive: true });
    await writeFile(path.join(dir, 'index.html'), page(key, l));
    urls.push(`${site}${TEXT[l].dir}/${key}/`);
  }
}
await writeFile(path.join(ROOT, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map((u) => `  <url><loc>${u}</loc><lastmod>${date}</lastmod></url>`).join('\n')}
</urlset>
`);

// data/first.json: just what the site needs to draw its first screen (the first page of the directory in its opening
// order, and the totals), so that it does not have to wait for the whole index. The site swaps in the full data when
// that arrives. Keep the order in step with ORDER.rising and FIRST_PAGE in app.js.
const FIRST_ROWS = 12;
const meta = await readJson(path.join(ROOT, 'data', 'meta.json'), {});
const opening = [...skills].sort(meta.trendFrom ? (a, b) => (b.gain || 0) - (a.gain || 0) || b.stars - a.stars : (a, b) => b.stars - a.stars);
const perCategory = {};
for (const e of skills) perCategory[e.category] = (perCategory[e.category] || 0) + 1;
await writeFile(path.join(ROOT, 'data', 'first.json'), `${JSON.stringify({
  updatedAt: meta.updatedAt || '', trendFrom: meta.trendFrom || '', minStars: config.minStars || 0, total: skills.length, counts: perCategory,
  rows: opening.slice(0, FIRST_ROWS).map((e) => ({ ...e, zh: words[e.id]?.zh || '', en: words[e.id]?.en || '' })),
})}\n`);
console.error(`pages written: ${urls.length - 1} category pages, sitemap.xml and data/first.json`);
