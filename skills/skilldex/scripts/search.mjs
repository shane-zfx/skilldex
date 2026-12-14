#!/usr/bin/env node
// Query the Skilldex index from the command line.
//
//   node search.mjs [keywords…] [--top N] [--sort stars|active|new|rising]
//                   [--category NAME] [--kind skill|collection|list]
//                   [--lang en|zh] [--json]
//
// With no keywords it lists the top N. Output is a numbered list: name, stars,
// what it does, where it lives and how to install it. It only reads public
// data; it never installs anything.

// ---- constants ----
const DEFAULT_TOP = 10;
const MAX_TOP = 50;
const FETCH_TIMEOUT_MS = 15000;
const INNER_HITS_SHOWN = 5;              // matching skills named inside a pack
const SOURCES = [                        // tried in order
  'https://raw.githubusercontent.com/shane-zfx/skilldex/main/',
  'https://shane-zfx.github.io/skilldex/',
];
const FILES = { skills: 'data/skills.json', words: 'data/descriptions.json', packs: 'data/packs.json', meta: 'data/meta.json', inner: 'data/content/search.json' };
const SITE = 'https://shane-zfx.github.io/skilldex/';
const CATEGORIES = {
  dev: ['Engineering', '开发工程'], design: ['Design', '设计前端'], automation: ['Automation', '自动化'], data: ['Research', '数据研究'],
  writing: ['Writing', '写作营销'], docs: ['Knowledge', '文档知识'], security: ['Security', '安全'], collection: ['Collections', '合集清单'], other: ['Other', '其他'],
};
const KINDS = { skill: ['single skill', '单个 skill'], collection: ['skill pack', '技能集'], list: ['list', '清单'] };
const ORDER = {
  stars: (a, b) => b.stars - a.stars,
  active: (a, b) => (b.pushedAt || '').localeCompare(a.pushedAt || ''),
  new: (a, b) => (b.addedAt || '').localeCompare(a.addedAt || '') || b.stars - a.stars,
  rising: (a, b) => (b.gain || 0) - (a.gain || 0) || b.stars - a.stars, // stars gained since meta.trendFrom
};
const TEXT = {
  en: { none: 'No skills match.', of: (n, all) => `${n} of ${all} skills match`, top: (n, all) => `Top ${n} of ${all} skills`, updated: 'index updated', since: 'since', install: 'install', also: 'also', inside: 'inside', more: 'more', noInstall: 'a list, nothing to install', browse: 'Browse everything at' },
  zh: { none: '没有匹配的 skill。', of: (n, all) => `${all} 个里匹配 ${n} 个`, top: (n, all) => `共 ${all} 个，显示前 ${n} 个`, updated: '索引更新于', since: '自', install: '安装', also: '其他方式', inside: '其中', more: '更多', noInstall: '清单类仓库，无需安装', browse: '完整目录见' },
};

// ---- arguments ----
const args = process.argv.slice(2), opts = { top: DEFAULT_TOP, sort: 'stars', category: '', kind: '', lang: '', json: false }, words = [];
for (let i = 0; i < args.length; i++) {
  const a = args[i], flag = a.startsWith('--') ? a.slice(2).split('=')[0] : '';
  if (!flag) { words.push(...a.toLowerCase().split(/\s+/).filter(Boolean)); continue; }
  if (flag === 'json') { opts.json = true; continue; }
  if (!(flag in opts)) { console.error(`unknown option --${flag}`); process.exit(2); }
  opts[flag] = a.includes('=') ? a.slice(a.indexOf('=') + 1) : args[++i] ?? '';
}
const top = Math.max(1, Math.min(MAX_TOP, Number.parseInt(opts.top, 10) || DEFAULT_TOP));
if (!(opts.sort in ORDER)) { console.error(`--sort must be one of ${Object.keys(ORDER).join(', ')}`); process.exit(2); }
// Chinese keywords get Chinese output unless --lang says otherwise.
const lang = opts.lang in TEXT ? opts.lang : /[㐀-鿿]/.test(words.join('') + opts.category) ? 'zh' : 'en';
const T = TEXT[lang], col = lang === 'zh' ? 1 : 0;
const category = opts.category && (Object.keys(CATEGORIES).find((k) => [k, ...CATEGORIES[k]].some((n) => n.toLowerCase() === opts.category.toLowerCase())) || opts.category);

// ---- data ----
async function getJson(file, fallback) {
  for (const base of process.env.SKILLDEX_DATA ? [process.env.SKILLDEX_DATA] : SOURCES) {
    try {
      if (!/^https?:/.test(base)) return JSON.parse(await (await import('node:fs/promises')).readFile(new URL(file, `file://${base.replace(/\/?$/, '/')}`), 'utf8'));
      const res = await fetch(base + file, { signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
      if (res.ok) return await res.json();
    } catch { /* try the next source */ }
  }
  if (fallback !== undefined) return fallback;
  console.error(`could not load ${file} from ${SOURCES.join(' or ')}`);
  process.exit(1);
}
// `told` is what the skills inside packs say of themselves: { pack id: { folder: [Chinese line, start of its own description] } }
const [skills, descriptions, packs, meta, told] = await Promise.all([getJson(FILES.skills), getJson(FILES.words, {}), getJson(FILES.packs, {}), getJson(FILES.meta, {}), getJson(FILES.inner, {})]);

// ---- search ----
const results = skills.map((e) => {
  const record = descriptions[e.id] || {}, lines = told[e.id] || {}, seen = new Set();
  // One record per inner skill name: where it is, and what it says of itself.
  const inner = (!e.path && packs[e.repo]?.skills || []).map((p) => ({ name: p.split('/').pop(), says: lines[p] || ['', ''] })).filter((sk) => !seen.has(sk.name) && seen.add(sk.name));
  for (const sk of inner) sk.text = `${sk.name} ${sk.says.join(' ')}`.toLowerCase();
  const text = [e.repo, e.name, e.description, record.zh, record.en, ...(CATEGORIES[e.category] || []), ...(KINDS[e.kind] || []), e.language, (e.topics || []).join(' '), inner.map((sk) => sk.text).join(' ')].filter(Boolean).join(' ').toLowerCase();
  return { e, record, inner, text };
}).filter(({ e, text }) => (!category || e.category === category) && (!opts.kind || e.kind === opts.kind) && words.every((w) => text.includes(w)))
  .sort((a, b) => ORDER[opts.sort](a.e, b.e));

const shown = results.slice(0, top).map(({ e, record, inner }, i) => {
  const installs = e.installs || [], main = installs.find((c) => c.via === 'npx') || installs[0];
  // Inner skills that carry every keyword; failing that, the ones that carry any.
  const whole = words.length ? inner.filter((sk) => words.every((w) => sk.text.includes(w))) : [];
  const hits = whole.length || !words.length ? whole : inner.filter((sk) => words.some((w) => sk.text.includes(w)));
  return {
    rank: i + 1, id: e.id, name: e.name, repo: e.repo, stars: e.stars, gain: meta.trendFrom && e.gain > 0 ? e.gain : 0, url: e.url,
    category: (CATEGORIES[e.category] || [e.category, e.category])[col], kind: (KINDS[e.kind] || [e.kind, e.kind])[col],
    description: (lang === 'zh' ? record.zh : record.en) || e.description || '',
    install: main?.cmd || '', otherInstalls: installs.filter((c) => c !== main).map((c) => c.cmd),
    skillCount: e.skillCount || 0,
    // skills inside a pack whose name or own description matches, each with what it says of itself and its own install command
    matchingSkills: hits.map((sk) => ({ name: sk.name, description: (lang === 'zh' && sk.says[0]) || sk.says[1] || '', install: `npx skills add ${e.repo} --skill ${sk.name}` })),
  };
});

// ---- output ----
if (opts.json) {
  console.log(JSON.stringify({ total: skills.length, matched: results.length, updatedAt: meta.updatedAt || '', trendFrom: meta.trendFrom || '', results: shown }, null, 2));
} else if (!shown.length) {
  console.log(`${T.none}\n${T.browse} ${SITE}`);
} else {
  const nf = new Intl.NumberFormat('en-US');
  console.log(`${words.length || category || opts.kind ? T.of(results.length, skills.length) : T.top(shown.length, skills.length)}${meta.updatedAt ? ` (${T.updated} ${meta.updatedAt})` : ''}\n`);
  for (const r of shown) {
    console.log(`${r.rank}. ${r.name}  (${r.repo})  ★ ${nf.format(r.stars)}${r.gain ? ` (+${nf.format(r.gain)} ${T.since} ${meta.trendFrom})` : ''}  [${r.category}, ${r.kind}${r.skillCount > 1 ? `, ${r.skillCount} skills` : ''}]`);
    if (r.description) console.log(`   ${r.description}`);
    console.log(`   ${r.url}`);
    console.log(`   ${T.install}: ${r.install || T.noInstall}`);
    if (r.otherInstalls.length) console.log(`   ${T.also}: ${r.otherInstalls.join('  |  ')}`);
    for (const sk of r.matchingSkills.slice(0, INNER_HITS_SHOWN)) console.log(`   ${T.inside}: ${sk.name}${sk.description ? ` (${sk.description})` : ''}  ->  ${sk.install}`);
    if (r.matchingSkills.length > INNER_HITS_SHOWN) console.log(`   … ${r.matchingSkills.length - INNER_HITS_SHOWN} ${T.more}`);
    console.log('');
  }
  if (results.length > shown.length) console.log(`${T.browse} ${SITE}${words.length ? `?q=${encodeURIComponent(words.join(' '))}` : ''}`);
}
