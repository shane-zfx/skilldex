// Skilldex: loads the data files and renders the index, in Chinese or English.
(() => {
  // ---- constants: every size, limit and duration used below is named here ----
  const FIRST_PAGE = 12;                // rows the directory opens with
  const PAGE_SIZE = 24;                 // rows added per "show more"
  const LAND_TOLERANCE_PX = 2;          // a jump from the header counts as landed within this distance
  const LAND_FALLBACK_MS = 1500;        // where the browser cannot say that scrolling has ended
  const CHIP_PAGE = 0.7;                // share of the category row an arrow click scrolls
  const CHIP_EDGE_PX = 2;               // closer than this to an end counts as being at it
  const SEARCH_DEBOUNCE_MS = 100;       // wait after the last keystroke before filtering
  const COPIED_LABEL_MS = 1600;         // how long a button reads "copied"
  const TOAST_MS = 2200;                // how long the copy toast stays
  const FETCH_TIMEOUT_MS = 15000;       // give up on a data file after this long
  const IDLE_TIMEOUT_MS = 2000;         // latest start for work deferred until the page is idle
  const FRAME_MS = 1000 / 30;           // the slow animations run at 30 frames a second
  const MAX_FRAME_GAP_S = 0.1;          // a stalled tab resumes without a jump
  const MAX_PIXEL_RATIO = 2;            // canvases never render above 2x
  const AVATAR_PX = { row: 144, tile: 240 };
  const HIT_PREVIEW = 6;                // matching inner skills named under a pack
  const NARROW_HERO_PX = 700;           // below this the hero shows every other avatar
  const TOP_BUTTON_AFTER = 0.9;         // show "back to top" once this share of the hero is gone
  const DEFAULT_SORT = 'rising';        // the directory opens on the fastest risers
  const FALLBACK_SORT = 'stars';        // used until there are star gains to rank by
  const LANG_KEY = 'skilldex-lang';
  const FILES = { skills: 'data/skills.json', config: 'config.json', words: 'data/descriptions.json', meta: 'data/meta.json', packs: 'data/packs.json', has: 'data/content/index.json', inner: 'data/content/search.json' };
  const CONTENT_DIR = 'data/content/';  // one file per skill pack with what its skills say of themselves, fetched when its row is opened
  const TAU = Math.PI * 2;

  // The hero: avatars orbit the search box on tilted circles.
  const ORBIT = {
    speed: 0.034,            // radians a second at radius 1; inner rings go faster (Kepler-ish)
    minRadius: 0.7,          // keeps the innermost avatars clear of the sentence
    tilt: 0.37,              // vertical radius as a share of the hero's height
    rings: [0.62, 0.82, 1.04, 1.28],
    ringAlpha: { far: 0.05, near: 0.1 },
    dust: 260, dustSeed: 11, dustAlphaFar: 0.4, dustSizeFar: 0.5, dustSizeGain: 0.8,
    sizeFar: 0.55,           // an avatar's scale at the far point (1 at the nearest)
    alphaFar: 0.34,          // and its opacity there
    alphaFullAt: 0.75,       // nearness at which it is fully opaque
    blurFar: 1.6, blurGoneAt: 0.6, blurStep: 0.4,
    behindText: 0.5,         // dimming where an avatar passes behind the sentence
    textPad: { x: 24, top: 20, bottom: 12 }, clearPx: 40,
    arrival: 0.9, arrivalDelay: 0.15, arrivalStagger: 0.045, arrivalFrom: 0.6,
    minScale: 0.55, fullWidthPx: 1280,
    clickableFrom: 0.15,
    // x%, y%, size in px: where each avatar starts and how big it is up close
    slots: [[6, 24, 112], [14, 60, 103], [26, 31, 93], [35, 25, 82], [46, 21, 82], [58, 15, 87], [63, 28, 82], [79, 36, 98], [84, 82, 106], [73, 72, 82], [58, 88, 89],
      [50, 80, 82], [33, 90, 95], [41, 81, 82], [62, 77, 82], [44, 3, 100], [66, 5, 104], [93, 56, 92], [21, 84, 82], [3, 90, 89], [94, 25, 82], [19, 12, 82]],
  };
  // The categories: a slowly turning ball of skills, one cluster per category (drawn with three.js).
  const SKY = {
    controls: './vendor/three/OrbitControls.js', preloadPx: 600, seed: 11, golden: Math.PI * (3 - Math.sqrt(5)),
    radius: 100, shell: [0.94, 1.06],                    // the outer shell of faint specks
    clusterAt: 0.56,                                     // how far out the categories sit, as a share of the radius
    spreadBase: 4, spreadGain: 1.2, spreadClip: 1.9,     // a cluster's size: base + gain * sqrt(skills in it)
    flatten: 0.55,                                       // clusters are a little flat toward the centre, like patches on a globe
    neighbours: 3,                                       // threads from each skill to its nearest neighbours
    dust: 1800, dustSize: [1.6, 3.6], dustAlpha: 0.34, dustFaint: 0.4,
    starSize: 4.2, starGain: 5.2, starMax: 20,
    line: { idle: 0.16, lit: 0.42, dim: 0.04 }, plainAlpha: 0.2, farAlpha: 0.35,
    spin: 0.55, spinResumeMs: 1800, damping: 0.14,       // auto-rotation speed, and how long after a drag it picks up again
    camera: { fov: 42, distance: 300, lift: 0.35, min: 140, max: 640, squareAt: 0.85 },
    pick: 2.4, cardGap: 14, tapPx: 5,
    // Light that leaves the Skilldex origin for the fastest rising skills, one after another in ranking order.
    pulse: { top: 24, count: 8, everyMs: 420, msPerUnit: 16, length: 0.6, widthPx: 4.2, originSize: 13, spoke: 0.1, dimmed: 0.12, flashGrow: 1.3, flashFall: 0.5, flashMs: 620, maxStepMs: 100 },
  };

  const I18N = {
    zh: {
      htmlLang: 'zh-CN', submitForm: 'submit-skill.zh.yml', title: 'Skilldex：agent skill 图鉴', switchTo: 'EN', switchLabel: 'Switch to English',
      heroTitle: 'agent skill 图鉴', heroGo: '查看', placeholder: '搜索 skill，比如 pdf、设计、测试',
      heroIdle: (n, min, d) => `收录 ${n} 个，全部 ★ ${min} 以上，最近更新 ${d}`, heroHint: (n) => (n ? `找到 ${n} 个，按回车查看` : '没有找到，换个关键词试试'),
      navSearch: '搜索', navDirectory: '目录', navCategories: '分类', catsTitle: '分类', submit: '提交 skill', source: '源码与数据', rawData: '原始数据 JSON',
      searchLabel: '关键词搜索', clear: '清除', sort: '排序', sortStars: 'star 最多', sortActive: '最近活跃', sortNew: '最新收录', sortRising: '上升最快', gain: (n, since) => `+${n}`, gainTitle: (n, since) => `${since} 以来新增 ${n} 个 star`, more: (n) => `再显示 ${n} 个`,
      all: '全部', total: (n) => `全部 ${n} 个`, matched: (n, all) => `${all} 个里匹配 ${n} 个`,
      copy: '复制', copied: '已复制', toast: '已复制到剪贴板', copyAria: (name, cmd) => `复制 ${name} 的安装命令：${cmd}`,
      showSkills: (n) => `展开 ${n} 个 skill`, hideSkills: (n) => `收起 ${n} 个 skill`, moreWays: '其他安装方式', lessWays: '收起其他方式', includes: '包含',
      packNote: '每个 skill 可以单独安装，点一下就复制对应的命令。', andMore: (n) => `还有 ${n} 个，去仓库查看`,
      listOnly: '清单类仓库，无需安装', open: '打开', noDesc: '作者没有填写说明。', skills: (n) => `${n} 个 skill`, submitted: '辅助收录',
      emptyTitle: (q) => (q ? `没有找到“${q}”` : '这个分类下还没有内容'), emptyHint: '换个关键词试试，英文关键词通常命中更多；也可以把它提交进来。',
      errorTitle: '数据没有加载出来', errorA: '可能是网络问题，', errorRetry: '刷新重试', errorB: '，或直接查看仓库里的 data/skills.json。',
      rulesTitle: '收录规则', linksTitle: '参与',
      rules: (min) => `每周搜索一次 GitHub，收录 star 不低于 ${min}、并且仓库里确实有 SKILL.md 或插件市场清单的项目。作者也可以自己提交，不受 star 门槛限制。`,
      updated: (d) => `最近更新 ${d}`, toTop: '回到顶部', chipsPrev: '向左查看分类', chipsNext: '向右查看分类',
      heroAgent: '也可以在 agent 里输入 /skilldex 来查',
      agentTitle: '在 agent 里直接查', agentInstall: '先安装一次：', agentTry: '然后在 agent 里输入：',
      agentLead: 'Skilldex 本身也是一个 skill。装上之后，在 agent 里输入 /skilldex 就能搜索这份图鉴：每条结果带作用说明、star 数和地址，列出后由你挑选，只安装你选中的。',
      examples: [['/skilldex pdf', '搜索 “pdf”，列出最匹配的几个'], ['/skilldex --top 5', '列出 star 最多的 5 个'], ['/skilldex 设计 --top 3 --sort new', '最新收录的 3 个设计相关条目'], ['有没有做代码评审的 skill？', '直接提问也可以']],
      cats: { dev: '开发工程', design: '设计前端', automation: '自动化', data: '数据研究', writing: '写作营销', docs: '文档知识', security: '安全', collection: '合集清单', other: '其他' },
      kinds: { skill: '单个 skill', collection: '技能集', list: '清单' },
      via: { npx: '通用，适用于各种 agent', claude: 'Claude Code 插件市场', git: '直接克隆到 skills 目录', author: '作者提供的命令' },
      viaName: { npx: 'npx', claude: 'Claude Code', git: 'git', author: '作者' },
    },
    en: {
      htmlLang: 'en', submitForm: 'submit-skill.yml', title: 'Skilldex: a field guide to agent skills', switchTo: '中文', switchLabel: '切换到中文',
      heroTitle: 'A field guide to agent skills', heroGo: 'Show', placeholder: 'Search skills: pdf, design, testing',
      heroIdle: (n, min, d) => `${n} skills, all with ★ ${min} or more, last updated ${d}`, heroHint: (n) => (n ? `${n} found. Press Enter to see them` : 'Nothing found. Try another keyword'),
      navSearch: 'Search', navDirectory: 'Directory', navCategories: 'Categories', catsTitle: 'Categories', submit: 'Submit a skill', source: 'Source and data', rawData: 'Raw data (JSON)',
      searchLabel: 'Keyword search', clear: 'Clear', sort: 'Sort', sortStars: 'Most stars', sortActive: 'Recently active', sortNew: 'Newly added', sortRising: 'Fastest rising', gain: (n, since) => `+${n}`, gainTitle: (n, since) => `${n} stars gained since ${since}`, more: (n) => `Show ${n} more`,
      all: 'All', total: (n) => `All ${n}`, matched: (n, all) => `${n} of ${all} match`,
      copy: 'Copy', copied: 'Copied', toast: 'Copied to clipboard', copyAria: (name, cmd) => `Copy the install command for ${name}: ${cmd}`,
      showSkills: (n) => `Show ${n} skills`, hideSkills: (n) => `Hide ${n} skills`, moreWays: 'Other ways to install', lessWays: 'Hide other ways', includes: 'Includes',
      packNote: 'Each skill installs on its own. Click one to copy its command.', andMore: (n) => `${n} more in the repository`,
      listOnly: 'A list, nothing to install', open: 'Open', noDesc: 'No description provided.', skills: (n) => `${n} skills`, submitted: 'Assisted listing',
      emptyTitle: (q) => (q ? `Nothing found for “${q}”` : 'Nothing in this category yet'), emptyHint: 'Try another keyword, or submit the skill you were looking for.',
      errorTitle: 'The data did not load', errorA: 'This may be a network problem. ', errorRetry: 'Reload', errorB: ', or read data/skills.json in the repository.',
      rulesTitle: 'What gets listed', linksTitle: 'Take part',
      rules: (min) => `GitHub is searched once a week. A repository is listed when it has ${min} stars or more and really contains a SKILL.md or a plugin marketplace manifest. Authors can also submit their own skill, with no star minimum.`,
      updated: (d) => `Last updated ${d}`, toTop: 'Back to top',  chipsPrev: 'Earlier categories', chipsNext: 'More categories',
      heroAgent: 'Or type /skilldex inside your agent',
      agentTitle: 'Ask from inside your agent', agentInstall: 'Install it once:', agentTry: 'Then type in your agent:',
      agentLead: 'Skilldex is a skill too. Install it, then type /skilldex in your agent to search this guide. Every result comes with what it does, its stars and its address. You pick from the list, and only what you pick is installed.',
      examples: [['/skilldex pdf', 'Search for "pdf" and list the best matches'], ['/skilldex --top 5', 'The five most starred skills'], ['/skilldex design --top 3 --sort new', 'The three newest design entries'], ['is there a skill for code review?', 'A plain question works too']],
      cats: { dev: 'Engineering', design: 'Design', automation: 'Automation', data: 'Research', writing: 'Writing', docs: 'Knowledge', security: 'Security', collection: 'Collections', other: 'Other' },
      kinds: { skill: 'Single skill', collection: 'Skill pack', list: 'List' },
      via: { npx: 'Universal, works with any agent', claude: 'Claude Code plugin marketplace', git: 'Clone into the skills folder', author: 'Command provided by the author' },
      viaName: { npx: 'npx', claude: 'Claude Code', git: 'git', author: 'Author' },
    },
  };
  // ---- small helpers ----
  const $ = (id) => document.getElementById(id);
  const nf = new Intl.NumberFormat('en-US');
  const clamp01 = (v) => Math.max(0, Math.min(1, v));
  const ease = (v, from, to) => { const k = clamp01((v - from) / (to - from)); return k * k * (3 - 2 * k); };
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const cssVar = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  const fade = (hex, alpha) => `rgba(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(', ')}, ${alpha})`;
  // A small seeded generator, so the animations look the same on every visit.
  const seeded = (seed) => () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const whenIdle = (work) => (window.requestIdleCallback ? requestIdleCallback(work, { timeout: IDLE_TIMEOUT_MS }) : setTimeout(work, 0));

  function el(tag, attrs = {}, ...kids) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k === 'text') n.textContent = v; else if (k === 'class') n.className = v; else n.setAttribute(k, v === true ? '' : v);
    }
    for (const c of kids.flat(Infinity)) if (c) n.append(c);
    return n;
  }

  async function getJson(url, fallback) {
    const stop = new AbortController(), timer = setTimeout(() => stop.abort(), FETCH_TIMEOUT_MS);
    try {
      const res = await fetch(url, { cache: 'no-cache', signal: stop.signal });
      if (!res.ok) throw new Error(`${url}: ${res.status}`);
      return await res.json();
    } catch (err) {
      if (fallback === undefined) throw err;
      return fallback;
    } finally {
      clearTimeout(timer);
    }
  }

  /** Run `draw(seconds)` about 30 times a second while `target` is on screen; once, if motion is unwelcome. */
  function animate(target, draw) {
    let on = false, id = 0, clock = 0, last = 0, due = 0;
    const tick = (now) => {
      id = requestAnimationFrame(tick);
      if (now < due) return;
      due = now + FRAME_MS - 1;
      clock += Math.min(MAX_FRAME_GAP_S, (now - last) / 1000);
      last = now;
      draw(clock);
    };
    const set = (want) => {
      if (want === on) return;
      on = want;
      cancelAnimationFrame(id);
      if (on) { last = performance.now(); due = 0; id = requestAnimationFrame(tick); }
    };
    draw(0);
    if (still) return;
    let seen = false;
    new IntersectionObserver(([entry]) => { seen = entry.isIntersecting; set(seen && !document.hidden); }).observe(target);
    document.addEventListener('visibilitychange', () => set(seen && !document.hidden));
  }

  /** A canvas kept at the size of its box; `onResize` runs whenever that size changes. */
  function surface(canvas, onResize) {
    const g = canvas.getContext('2d'), size = { w: 0, h: 0, dpr: 1 };
    const measure = () => {
      size.dpr = Math.min(devicePixelRatio || 1, MAX_PIXEL_RATIO);
      size.w = canvas.clientWidth;
      size.h = canvas.clientHeight;
      canvas.width = Math.round(size.w * size.dpr);
      canvas.height = Math.round(size.h * size.dpr);
      onResize(size);
    };
    new ResizeObserver(measure).observe(canvas);
    measure();
    return { g, size, clear() { g.setTransform(size.dpr, 0, 0, size.dpr, 0, 0); g.clearRect(0, 0, size.w, size.h); } };
  }

  // ---- state ----
  const rows = $('rows'), inputs = [$('q'), $('q2')];
  let all = [], failed = false, minStars = 0, updatedAt = '', trendFrom = '';
  let view = { list: [], words: [], mark: null, shown: 0 };          // what is on screen now
  const openPacks = new Set(), openWays = new Set();
  const said = new Map();                                             // pack id -> what its skills say of themselves, once fetched (null while on its way)                  // rows the reader has expanded

  const host = location.hostname, first = location.pathname.split('/').filter(Boolean)[0];
  const repo = host.endsWith('.github.io') && first ? `${host.split('.')[0]}/${first}` : document.documentElement.dataset.repo;
  for (const id of ['repo', 'repo2']) $(id).href = `https://github.com/${repo}`;

  // Search, category, sort and language live in the URL so a view can be shared.
  const params = new URLSearchParams(location.search);
  const state = { q: params.get('q') || '', cat: params.get('cat') || '', sort: params.get('sort') || DEFAULT_SORT };
  const stored = (() => { try { return localStorage.getItem(LANG_KEY); } catch { return null; } })();
  const auto = /^zh\b/i.test(navigator.language || '') ? 'zh' : 'en';
  let lang = [params.get('lang'), stored, auto].find((l) => l in I18N);
  let explicit = Boolean(params.get('lang'));
  let T = I18N[lang];
  $('sort').value = state.sort;
  if (!$('sort').value) $('sort').value = state.sort = DEFAULT_SORT;
  const ORDER = {
    stars: (a, b) => b.stars - a.stars,
    active: (a, b) => (b.pushedAt || '').localeCompare(a.pushedAt || ''),
    new: (a, b) => (b.addedAt || '').localeCompare(a.addedAt || '') || b.stars - a.stars,
    rising: (a, b) => (b.gain || 0) - (a.gain || 0) || b.stars - a.stars,
  };

  // ---- rendering ----
  /** The owner's avatar, or their initial on the category colour if it fails to load. */
  function face(e, px) {
    const letter = el('span', { text: e._owner[0].toUpperCase() });
    if (!e.avatar) return letter;
    const img = el('img', { src: `${e.avatar}${e.avatar.includes('?') ? '&' : '?'}s=${px}`, alt: '', loading: 'lazy', decoding: 'async', fetchpriority: 'low', width: px, height: px });
    img.addEventListener('error', () => img.replaceWith(letter), { once: true });
    return img;
  }
  const desc = (e) => (lang === 'zh' ? e._zh : e._en) || e.description || T.noDesc;
  const tint = (cat) => `--bg:var(--c-${cat in T.cats ? cat : 'other'})`;
  /** Text with the current search terms wrapped in <mark>. */
  const lit = (text) => (view.mark ? text.split(view.mark).map((part, i) => (i % 2 ? el('mark', { text: part }) : part)) : text);

  const command = (e, c, label) => el('button', { type: 'button', class: 'cmd', 'data-copy': c.cmd, title: `${T.via[c.via] ? T.via[c.via] + ': ' : ''}${c.cmd}`, 'aria-label': T.copyAria(e.name, c.cmd) },
    label && T.viaName[c.via] && el('i', { text: T.viaName[c.via] }), el('code', { text: c.cmd }), el('span', { class: 'chipbtn label', text: T.copy }));

  function row(e, i) {
    const { words } = view;
    // npx is the one command shown by default; the rest sit behind a toggle.
    const main = e._installs.find((c) => c.via === 'npx') || e._installs[0];
    const rest = e._installs.filter((c) => c !== main);
    const waysOpen = openWays.has(e.id), packOpen = openPacks.has(e.id), own = said.get(e.id);
    const get = main
      ? [command(e, main, waysOpen),
        waysOpen && rest.map((c) => command(e, c, true)),
        rest.length > 0 && el('button', { type: 'button', class: 'link', 'data-ways': e.id, 'aria-expanded': String(waysOpen), text: waysOpen ? T.lessWays : T.moreWays })]
      : el('a', { class: 'cmd cmd--link', href: e.url, target: '_blank', rel: 'noopener' }, el('code', { text: T.listOnly }), el('span', { class: 'chipbtn label', text: T.open }));
    const inner = e._skills || [];
    // Inner skills that carry every word searched for; failing that, the ones that carry any.
    const whole = words.length ? inner.filter((sk) => words.every((w) => sk.lower.includes(w))) : [];
    const hits = whole.length || !words.length ? whole : inner.filter((sk) => words.some((w) => sk.lower.includes(w)));
    const pack = packOpen && inner.length > 0 && el('div', { class: 'pack' },
      el('p', { text: T.packNote }),
      el('ul', { class: own?.skills ? 'told' : '' }, [...hits, ...inner.filter((sk) => !hits.includes(sk))].map((sk) => {
        const cmd = `npx skills add ${e.repo} --skill ${sk.name}`;
        const told = own?.skills?.[sk.path], line = told && ((lang === 'zh' && told.zh) || told.description); // one line on the skill: its own description, or the Chinese line written from it
        return el('li', {},
          el('div', { class: 'sk' },
            el('a', { href: `https://github.com/${e.repo}/tree/HEAD/${sk.path}`, target: '_blank', rel: 'noopener' }, lit(sk.name)),
            el('button', { type: 'button', 'data-copy': cmd, title: cmd, 'aria-label': T.copyAria(sk.name, cmd) }, el('span', { class: 'chipbtn label', text: T.copy }))),
          line && el('p', { class: 'sk__d', title: line, text: line }));
      })),
      e._packTotal > inner.length && el('p', {}, el('a', { href: e.url, target: '_blank', rel: 'noopener', text: T.andMore(nf.format(e._packTotal - inner.length)) })));
    return el('li', { class: 'row', 'data-id': e.id },
      el('div', { class: 'av', style: tint(e.category) }, face(e, AVATAR_PX.row)),
      el('div', {},
        el('h3', { class: 'n' }, el('a', { href: e.url, target: '_blank', rel: 'noopener' }, lit(e.name)), el('span', { class: 'o' }, lit(e._owner))),
        el('p', { class: 'd' }, lit(desc(e))),
        hits.length > 0 && el('p', { class: 'inc' }, `${T.includes} `, hits.slice(0, HIT_PREVIEW).map((sk, k) => [k ? ', ' : '', lit(sk.name)])),
        el('ul', { class: 'm' }, el('li', { class: 'tag', style: tint(e.category), text: T.cats[e.category] || e.category }), el('li', { text: T.kinds[e.kind] || e.kind }),
          inner.length > 0
            ? el('li', {}, el('button', { type: 'button', class: 'link', 'data-pack': e.id, 'aria-expanded': String(packOpen), text: (packOpen ? T.hideSkills : T.showSkills)(nf.format(e._packTotal)) }))
            : e.skillCount > 1 && el('li', { text: T.skills(nf.format(e.skillCount)) }),
          e.source === 'submitted' && el('li', { text: T.submitted }),
          e.language && el('li', { text: e.language }), e.license && el('li', { text: e.license }))),
      el('div', { class: 'get' }, el('p', { class: 's' }, '★ ' + nf.format(e.stars), trendFrom && e.gain > 0 ? el('em', { class: 'gain', title: T.gainTitle(nf.format(e.gain), trendFrom), text: T.gain(nf.format(e.gain), trendFrom) }) : null, el('small', { text: `#${i + 1}` })), get),
      pack);
  }

  /** Everything that only changes with the language. */
  function chrome() {
    document.documentElement.lang = T.htmlLang;
    document.title = T.title;
    for (const n of document.querySelectorAll('[data-i18n]')) n.textContent = T[n.dataset.i18n];
    for (const i of inputs) i.placeholder = T.placeholder;
    // the submission form comes in both languages too
    for (const id of ['submit', 'submit2']) $(id).href = `https://github.com/${repo}/issues/new?template=${T.submitForm}`;
    $('more').textContent = T.more(PAGE_SIZE);
    // the "use it from your agent" block
    const install = `npx skills add ${repo}`, agentCmd = $('agent-cmd');
    agentCmd.dataset.copy = install;
    agentCmd.setAttribute('aria-label', T.copyAria('Skilldex', install));
    agentCmd.firstElementChild.textContent = install;
    agentCmd.lastElementChild.textContent = T.copy;
    $('egs').replaceChildren(...T.examples.map(([cmd, what]) => el('li', {}, el('code', { text: cmd }), el('span', { text: what }))));
    $('lang').textContent = T.switchTo;
    $('lang').setAttribute('aria-label', T.switchLabel);
    $('rules').textContent = T.rules(nf.format(minStars));
    $('updated').textContent = updatedAt ? T.updated(updatedAt) : '';
    $('totop').setAttribute('aria-label', T.toTop);
    // the footer's links to the plain category pages follow the language
    for (const a of $('foot-cats').children) { const key = a.getAttribute('href').split('/').slice(-2)[0]; a.textContent = T.cats[key]; a.setAttribute('href', `${lang === 'zh' ? 'zh/' : ''}c/${key}/`); }
    $('chips-prev').setAttribute('aria-label', T.chipsPrev);
    $('chips-next').setAttribute('aria-label', T.chipsNext);
    $('totop').title = T.toTop;
    // The nav's white shapes live in a separate, filtered layer so they can melt into each other.
    $('goo').replaceChildren(...[...document.querySelectorAll('.meta__row a')].map((l) => el('span', { class: 'label', text: l.textContent })));
  }

  const notice = (title, ...body) => rows.replaceChildren(el('li', { class: 'none' }, el('strong', { text: title }), el('span', {}, body)));
  const showError = () => notice(T.errorTitle, T.errorA, el('a', { href: '', text: T.errorRetry }), T.errorB);

  /** Filter, sort and draw the first page. One pass over the data. */
  // The category row: show an arrow at each end that has more, and keep the chosen category in view.
  let chipFor = null;
  function chipEnds() {
    const c = $('chips'), prev = c.scrollLeft > CHIP_EDGE_PX, next = c.scrollLeft < c.scrollWidth - c.clientWidth - CHIP_EDGE_PX;
    $('chipbar').classList.toggle('has-prev', prev);
    $('chipbar').classList.toggle('has-next', next);
    $('chips-prev').hidden = !prev;
    $('chips-next').hidden = !next;
  }
  function revealChip() {
    const c = $('chips'), on = c.querySelector('[aria-pressed="true"]');
    if (on) c.scrollTo({ left: on.offsetLeft - (c.clientWidth - on.offsetWidth) / 2, behavior: still ? 'auto' : 'smooth' });
  }

  function render(keepPages) {
    if (failed) return showError();
    const words = state.q.toLowerCase().split(/\s+/).filter(Boolean);
    const base = all.filter((e) => words.every((w) => e._text.includes(w))).sort(ORDER[state.sort]);
    const list = state.cat ? base.filter((e) => e.category === state.cat) : base;
    const count = {};
    for (const e of base) count[e.category] = (count[e.category] || 0) + 1;
    view = {
      list, words, shown: Math.min(keepPages ? Math.max(FIRST_PAGE, view.shown) : FIRST_PAGE, list.length), // a redraw for new data or language keeps the pages already opened
      mark: words.length ? new RegExp(`(${words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'ig') : null,
    };
    for (const i of inputs) if (document.activeElement !== i) i.value = state.q;
    $('hint').textContent = state.q ? T.heroHint(list.length) : T.heroIdle(nf.format(all.length), nf.format(minStars), updatedAt);
    $('count').textContent = state.q || state.cat ? T.matched(list.length, all.length) : T.total(all.length);
    $('clear').hidden = !state.q;
    $('chips').replaceChildren(...[['', T.all, base.length], ...Object.entries(T.cats).map(([k, v]) => [k, v, count[k] || 0])]
      .map(([k, v, c]) => el('button', { type: 'button', class: 'chip', 'aria-pressed': String(state.cat === k), 'data-cat': k, style: k ? tint(k) : null, disabled: !c && state.cat !== k }, v, el('sup', { text: c }))));
    if (chipFor !== `${lang}:${state.cat}`) { chipFor = `${lang}:${state.cat}`; revealChip(); }
    chipEnds();
    if (list.length) rows.replaceChildren(...list.slice(0, view.shown).map(row));
    else notice(T.emptyTitle(state.q), T.emptyHint);
    $('more').hidden = list.length <= view.shown;
    const p = new URLSearchParams();
    if (state.q) p.set('q', state.q);
    if (state.cat) p.set('cat', state.cat);
    if (state.sort !== DEFAULT_SORT) p.set('sort', state.sort);
    if (explicit) p.set('lang', lang);
    history.replaceState(null, '', (p.toString() ? `?${p}` : location.pathname) + location.hash);
  }
  /** "Show more" adds the next page under the rows already there. */
  function showMore() {
    const from = view.shown;
    view.shown = Math.min(from + PAGE_SIZE, view.list.length);
    rows.append(...view.list.slice(from, view.shown).map((e, k) => row(e, from + k)));
    $('more').hidden = view.list.length <= view.shown;
  }
  /** Expanding or collapsing something redraws that one row only. */
  function redrawRow(id) {
    const i = view.list.findIndex((e) => e.id === id), old = rows.querySelector(`[data-id="${CSS.escape(id)}"]`);
    if (i < 0 || !old) return null;
    const fresh = row(view.list[i], i);
    old.replaceWith(fresh);
    return fresh;
  }

  // What the skills inside packs say of themselves is searched too. That file is large, so it is only
  // fetched once somebody goes to search, and the list is drawn again when it arrives.
  let packsReady = false, innerWanted = false, innerLoaded = false;
  async function loadInner() {
    if (innerLoaded) return;
    if (!packsReady) { innerWanted = true; return; }
    innerLoaded = true;
    const told = await getJson(FILES.inner, {});
    for (const e of all) {
      const lines = told[e.id];
      if (!lines || !e._skills) continue;
      for (const sk of e._skills) if (lines[sk.path]) sk.lower += ` ${lines[sk.path].join(' ').toLowerCase()}`;
      e._text += ' ' + Object.values(lines).map((l) => l.join(' ')).join(' ').toLowerCase();
    }
    if (state.q) render(true);
  }

  const update = (patch) => { Object.assign(state, patch); render(); };
  const toDirectory = () => $('directory').scrollIntoView({ block: 'start' });

  let toastTimer;
  async function copy(btn) {
    const text = btn.dataset.copy;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const t = el('textarea', { class: 'visually-hidden' });
      t.value = text;
      document.body.append(t);
      t.select();
      document.execCommand('copy');
      t.remove();
    }
    const label = btn.querySelector('.chipbtn');
    label.textContent = T.copied;
    btn.dataset.done = '';
    setTimeout(() => { label.textContent = T.copy; delete btn.dataset.done; }, COPIED_LABEL_MS);
    const toast = $('toast');
    toast.replaceChildren(T.toast, el('code', { text }));
    toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toast.hidden = true; }, TOAST_MS);
  }

  // ---- events ----
  let typing;
  for (const input of inputs) {
    input.addEventListener('focus', loadInner, { once: true });
    input.addEventListener('input', () => {
      clearTimeout(typing);
      typing = setTimeout(() => update({ q: input.value.trim() }), SEARCH_DEBOUNCE_MS);
    });
    input.addEventListener('keydown', (ev) => { if (ev.key === 'Escape' && input.value) { input.value = ''; update({ q: '' }); } });
  }
  // A jump from the header can land short or long, because rows above the target take their real height only as they
  // come into view. Once the scrolling has ended, the target is put exactly under the header.
  function land(target) {
    let done = false;
    const settle = () => {
      if (done) return;
      done = true;
      const off = target.getBoundingClientRect().top - (target.id === 'hero' ? 0 : $('top').offsetHeight);
      if (Math.abs(off) > LAND_TOLERANCE_PX) target.scrollIntoView({ block: 'start', behavior: 'auto' });
    };
    if ('onscrollend' in window) addEventListener('scrollend', settle, { once: true });
    setTimeout(settle, LAND_FALLBACK_MS);
  }
  document.addEventListener('click', (ev) => {
    const link = ev.target.closest('a[href^="#"]'), target = link && link.hash.length > 1 && document.getElementById(link.hash.slice(1));
    if (!target) return;
    land(target);
    if (link.id === 'nav-search') { ev.preventDefault(); target.scrollIntoView({ block: 'start' }); $('q').focus({ preventScroll: true }); }
  });
  $('find').addEventListener('submit', (ev) => { ev.preventDefault(); clearTimeout(typing); update({ q: $('q').value.trim() }); toDirectory(); });
  $('find2').addEventListener('submit', (ev) => { ev.preventDefault(); clearTimeout(typing); update({ q: $('q2').value.trim() }); });
  $('clear').addEventListener('click', () => { for (const i of inputs) i.value = ''; update({ q: '' }); $('q2').focus(); });
  $('chips').addEventListener('scroll', chipEnds, { passive: true });
  new ResizeObserver(chipEnds).observe($('chips'));
  for (const [id, dir] of [['chips-prev', -1], ['chips-next', 1]]) {
    $(id).addEventListener('click', () => { const c = $('chips'); c.scrollBy({ left: dir * c.clientWidth * CHIP_PAGE, behavior: still ? 'auto' : 'smooth' }); });
  }
  $('chips').addEventListener('click', (ev) => { const b = ev.target.closest('button'); if (b) update({ cat: b.dataset.cat }); });
  $('catlist').addEventListener('click', (ev) => { const b = ev.target.closest('button'); if (b) { update({ cat: b.dataset.cat }); toDirectory(); } });
  $('scatter').addEventListener('click', (ev) => { const t = ev.target.closest('[data-q]'); if (t) { update({ q: t.dataset.q, cat: '' }); toDirectory(); } });
  $('sort').addEventListener('change', (ev) => update({ sort: ev.target.value }));
  $('more').addEventListener('click', showMore);
  // Hovering a nav item pulls its shape away from its neighbours.
  const lift = (ev) => {
    const links = [...document.querySelectorAll('.meta__row a')], at = links.indexOf(ev.target.closest('a'));
    const on = ev.type === 'pointerover' || ev.type === 'focusin';
    links.forEach((l, i) => { l.classList.toggle('on', on && i === at); $('goo').children[i]?.classList.toggle('on', on && i === at); });
  };
  for (const type of ['pointerover', 'pointerout', 'focusin', 'focusout']) $('meta').addEventListener(type, lift);
  $('lang').addEventListener('click', () => {
    lang = lang === 'zh' ? 'en' : 'zh';
    T = I18N[lang];
    explicit = true;
    try { localStorage.setItem(LANG_KEY, lang); } catch { /* private mode */ }
    chrome();
    if (!failed) nebulaLabels();
    render(true);
  });
  document.addEventListener('click', (ev) => { const b = ev.target.closest('[data-copy]'); if (b) copy(b); });
  rows.addEventListener('click', (ev) => {
    const b = ev.target.closest('button');
    if (!b || b.dataset.copy) return;
    const kind = b.dataset.pack ? 'pack' : b.dataset.ways ? 'ways' : '';
    if (!kind) return;
    const id = b.dataset[kind], set = kind === 'pack' ? openPacks : openWays, y = b.getBoundingClientRect().top;
    set.has(id) ? set.delete(id) : set.add(id);
    // What a pack's skills say of themselves is fetched the first time it is opened, and the row drawn again when it arrives.
    const entry = all.find((e) => e.id === id);
    if (kind === 'pack' && set.has(id) && entry?._has === 'skills' && !said.has(id)) {
      said.set(id, null);
      getJson(`${CONTENT_DIR}${id.split('/').map(encodeURIComponent).join('/')}.json`, {}).then((own) => { said.set(id, own); redrawRow(id); });
    }
    // Keep the toggle under the pointer after the row grows or shrinks.
    const again = redrawRow(id)?.querySelector(`[data-${kind}]`);
    if (again) { scrollBy(0, again.getBoundingClientRect().top - y); again.focus({ preventScroll: true }); }
  });
  addEventListener('keydown', (ev) => {
    if (ev.key !== '/' || /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName)) return;
    ev.preventDefault();
    const input = $('totop').hidden ? $('q') : $('q2');
    input.focus();
    input.select();
  });
  // A way back up: shown once the first screen is behind you.
  $('totop').addEventListener('click', () => { scrollTo({ top: 0, behavior: still ? 'auto' : 'smooth' }); $('q').focus({ preventScroll: true }); });
  new IntersectionObserver(([entry]) => { $('totop').hidden = entry.intersectionRatio > 1 - TOP_BUTTON_AFTER; }, { threshold: 1 - TOP_BUTTON_AFTER }).observe($('hero'));

  // ---- the category nebula ----
  let nebulaLabels = () => {};
  function categories() {
    const N = SKY, box = $('neb'), labels = $('catlist'), canvas = $('nebula'), card = $('neb-tip');
    const groups = Object.keys(I18N.zh.cats).map((k) => ({ k, list: all.filter((e) => e.category === k) })).filter((g) => g.list.length);
    // The category names stay in the page as real buttons for the keyboard; they only show when focused.
    let light = () => {};
    nebulaLabels = () => labels.replaceChildren(...groups.map((g, i) => el('button', { type: 'button', class: 'cat', 'data-cat': g.k, 'data-i': i }, T.cats[g.k], el('small', { text: nf.format(g.list.length) }))));
    nebulaLabels();
    labels.addEventListener('focusin', (ev) => { const b = ev.target.closest('.cat'); if (b) light(groups[Number(b.dataset.i)]); });
    labels.addEventListener('focusout', () => light(null));

    function build(THREE, OrbitControls) {
      THREE.ColorManagement.enabled = false; // the page's colours are used exactly as written
      const rand = seeded(N.seed), gauss = () => Math.max(-N.spreadClip, Math.min(N.spreadClip, Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(TAU * rand())));
      const onSphere = (i, n, r) => { const y = 1 - (2 * (i + 0.5)) / n, s = Math.sqrt(1 - y * y), a = i * N.golden; return new THREE.Vector3(Math.cos(a) * s * r, y * r, Math.sin(a) * s * r); };
      const ink = new THREE.Color(cssVar('--ink')), plain = new THREE.Color(cssVar('--muted'));
      // One cluster per category, spread over an inner sphere, inside a shell of faint specks.
      const stars = [];
      groups.forEach((g, i) => {
        g.colour = new THREE.Color(cssVar(`--c-${g.k}`));
        const centre = onSphere(i, groups.length, N.radius * N.clusterAt), out = centre.clone().normalize(), spread = N.spreadBase + N.spreadGain * Math.sqrt(g.list.length);
        g.from = stars.length;
        for (const e of g.list) {
          const p = new THREE.Vector3(gauss(), gauss(), gauss()).multiplyScalar(spread);
          p.addScaledVector(out, -p.dot(out) * (1 - N.flatten)).add(centre);
          stars.push({ e, g, p, size: Math.min(N.starMax, N.starSize + Math.max(0, Math.log10(e.stars) - 3) * N.starGain) });
        }
        g.to = stars.length;
      });
      const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
      const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(N.camera.fov, 1, 1, N.camera.max * 3);
      // Round dots with a soft edge; the ones on the far side of the ball are fainter, as in the hero.
      const material = () => new THREE.ShaderMaterial({
        uniforms: { scale: { value: 1 }, near: { value: 1 }, far: { value: 2 }, farAlpha: { value: N.farAlpha } },
        vertexShader: 'attribute float size; attribute vec4 tint; varying vec4 vTint; uniform float scale; uniform float near; uniform float far; uniform float farAlpha; void main() { vec4 mv = modelViewMatrix * vec4(position, 1.0); float depth = clamp((-mv.z - near) / (far - near), 0.0, 1.0); vTint = vec4(tint.rgb, tint.a * mix(1.0, farAlpha, depth)); gl_PointSize = size * scale / -mv.z; gl_Position = projectionMatrix * mv; }',
        fragmentShader: 'varying vec4 vTint; void main() { float d = length(gl_PointCoord - 0.5) * 2.0; float a = vTint.a * (1.0 - smoothstep(0.78, 1.0, d)); gl_FragColor = vec4(vTint.rgb * a, a); }',
        depthWrite: false, transparent: true, premultipliedAlpha: true,
      });
      const points = (list) => {
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.Float32BufferAttribute(list.flatMap((s) => [s.p.x, s.p.y, s.p.z]), 3));
        geo.setAttribute('size', new THREE.Float32BufferAttribute(list.map((s) => s.size), 1));
        geo.setAttribute('tint', new THREE.Float32BufferAttribute(new Float32Array(list.length * 4), 4));
        const mesh = new THREE.Points(geo, material());
        scene.add(mesh);
        return mesh;
      };
      const dust = Array.from({ length: N.dust }, (_, i) => ({ p: onSphere(i, N.dust, N.radius * (N.shell[0] + rand() * (N.shell[1] - N.shell[0]))), size: N.dustSize[0] + rand() * (N.dustSize[1] - N.dustSize[0]), a: N.dustAlpha * (N.dustFaint + rand() * (1 - N.dustFaint)) }));
      const dustMesh = points(dust), starMesh = points(stars);
      dust.forEach((d, i) => dustMesh.geometry.attributes.tint.setXYZW(i, plain.r, plain.g, plain.b, d.a));
      // Threads: every skill to its nearest neighbours in the same category.
      const pairs = [];
      for (const g of groups) {
        const seen = new Set();
        for (let i = g.from; i < g.to; i++) {
          const near = [];
          for (let j = g.from; j < g.to; j++) if (j !== i) near.push([stars[i].p.distanceToSquared(stars[j].p), j]);
          near.sort((a, b) => a[0] - b[0]);
          for (const [, j] of near.slice(0, N.neighbours)) { const key = i < j ? `${i}-${j}` : `${j}-${i}`; if (!seen.has(key)) { seen.add(key); pairs.push([i, j]); } }
        }
      }
      const lines = new THREE.BufferGeometry();
      lines.setAttribute('position', new THREE.Float32BufferAttribute(pairs.flatMap(([a, b]) => [...stars[a].p.toArray(), ...stars[b].p.toArray()]), 3));
      lines.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(pairs.length * 2 * 4), 4));
      scene.add(new THREE.LineSegments(lines, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false })));

      // With nothing chosen every cluster keeps its colour; choosing one turns the rest plain grey.
      let lit = null, over = null, dirty = true;
      const afterTint = [];
      const tint = () => {
        const t = starMesh.geometry.attributes.tint, c = lines.attributes.color;
        stars.forEach((s, i) => { const on = !lit || s.g === lit, col = on ? s.g.colour : plain; t.setXYZW(i, col.r, col.g, col.b, on ? 1 : N.plainAlpha); });
        pairs.forEach(([a], i) => {
          const alpha = !lit ? N.line.idle : stars[a].g === lit ? N.line.lit : N.line.dim;
          c.setXYZW(i * 2, ink.r, ink.g, ink.b, alpha);
          c.setXYZW(i * 2 + 1, ink.r, ink.g, ink.b, alpha);
        });
        t.needsUpdate = c.needsUpdate = dirty = true;
        for (const paintSpokes of afterTint) paintSpokes();
      };
      light = (g) => { if (g !== lit) { lit = g; tint(); } };
      tint();

      // Drag to turn; it keeps turning slowly by itself and holds still while a skill is being read.
      const controls = new OrbitControls(camera, canvas);
      Object.assign(controls, { enableDamping: true, dampingFactor: N.damping, enablePan: false, enableZoom: false, minDistance: N.camera.min, maxDistance: N.camera.max, autoRotate: !still, autoRotateSpeed: N.spin });
      controls.touches = { ONE: null, TWO: THREE.TOUCH.DOLLY_ROTATE }; // one finger scrolls the page, two turn and zoom the ball
      canvas.style.touchAction = 'pan-y';
      // A plain wheel scrolls the page; with Ctrl or ⌘ held (or a pinch) it zooms.
      box.addEventListener('wheel', (ev) => { controls.enableZoom = ev.ctrlKey || ev.metaKey; }, { capture: true, passive: true });
      box.addEventListener('touchstart', () => { controls.enableZoom = true; }, { capture: true, passive: true });
      let resume = 0;
      controls.addEventListener('start', () => { clearTimeout(resume); controls.autoRotate = false; });
      controls.addEventListener('end', () => { resume = setTimeout(() => { controls.autoRotate = !still && !over; }, N.spinResumeMs); });
      controls.addEventListener('change', () => { dirty = true; });
      camera.position.set(0, N.radius * N.camera.lift, N.camera.distance);
      new ResizeObserver(() => {
        const w = canvas.clientWidth, h = canvas.clientHeight;
        if (!w || !h) return;
        renderer.setPixelRatio(Math.min(devicePixelRatio || 1, MAX_PIXEL_RATIO));
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
        camera.position.setLength(N.camera.distance * Math.max(1, N.camera.squareAt / camera.aspect)); // step back when the box is narrow
        camera.updateProjectionMatrix();
        for (const m of [starMesh.material, dustMesh.material, ...scene.children.filter((o) => o.material && o.material.uniforms && o.material.uniforms.scale && o !== starMesh && o !== dustMesh).map((o) => o.material)]) {
          m.uniforms.scale.value = h * renderer.getPixelRatio() / 2;
          m.uniforms.near.value = camera.position.length() - N.radius;
          m.uniforms.far.value = camera.position.length() + N.radius;
          if (m.uniforms.res) { m.uniforms.res.value.set(w * renderer.getPixelRatio() / 2, h * renderer.getPixelRatio() / 2); m.uniforms.thick.value = N.pulse.widthPx * renderer.getPixelRatio() / 2; }
        }
        dirty = true;
      }).observe(canvas);

      // Pointing at a skill.
      const ray = new THREE.Raycaster(), mouse = new THREE.Vector2();
      ray.params.Points.threshold = N.pick;
      const pick = (ev) => {
        const r = canvas.getBoundingClientRect();
        mouse.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
        ray.setFromCamera(mouse, camera);
        const hit = ray.intersectObject(starMesh)[0];
        return hit ? stars[hit.index] : null;
      };
      const leave = () => { over = null; card.hidden = true; box.classList.remove('is-over'); controls.autoRotate = !still; light(null); };
      let down = null;
      canvas.addEventListener('pointerdown', (ev) => { down = { x: ev.clientX, y: ev.clientY }; });
      canvas.addEventListener('pointermove', (ev) => {
        if (ev.buttons || ev.pointerType !== 'mouse') return;
        const s = pick(ev);
        if (s !== over) {
          if (!s) { leave(); return; }
          over = s;
          box.classList.add('is-over');
          controls.autoRotate = false;
          card.replaceChildren(el('b', { text: s.e.name }), el('i', { text: `★ ${nf.format(s.e.stars)} · ${T.cats[s.g.k]} · ${s.e.repo}` }), el('p', { text: (lang === 'zh' ? s.e._zh : s.e._en) || s.e.description || '' }));
          card.hidden = false;
          light(s.g);
        }
        const r = box.getBoundingClientRect(), x = Math.min(r.width - card.offsetWidth - N.cardGap, ev.clientX - r.left + N.cardGap), y = Math.min(r.height - card.offsetHeight - N.cardGap, ev.clientY - r.top + N.cardGap);
        card.style.transform = `translate(${Math.max(0, x).toFixed(0)}px, ${Math.max(0, y).toFixed(0)}px)`;
      });
      canvas.addEventListener('pointerleave', leave);
      canvas.addEventListener('pointerup', (ev) => {
        if (!down || Math.hypot(ev.clientX - down.x, ev.clientY - down.y) > N.tapPx) return;
        const s = pick(ev);
        if (s) { update({ q: s.e.name, cat: '' }); toDirectory(); }
      });

      // It is drawn only while something moves, and not at all off screen or in a background tab.
      // The origin: one white point for Skilldex itself at the centre of the ball, joined by a spoke to each of the fastest
      // rising skills. Light leaves it along those spokes in ranking order, the fastest riser first, and starts over.
      const U = N.pulse, origin = new THREE.Vector3(0, 0, 0);
      const byGain = trendFrom ? stars.map((st, i) => i).filter((i) => stars[i].e.gain > 0).sort((x, y) => stars[y].e.gain - stars[x].e.gain) : [];
      const ranked = (byGain.length ? byGain : stars.map((st, i) => i).sort((x, y) => stars[y].e.stars - stars[x].e.stars)).slice(0, U.top); // by stars until there are gains to rank by
      const hub = points([{ p: origin, size: U.originSize }]);
      const accent = new THREE.Color(cssVar('--white'));      // white on the warm page, like every button on the site
      hub.geometry.attributes.tint.setXYZW(0, accent.r, accent.g, accent.b, 1);
      const spokes = new THREE.BufferGeometry();
      spokes.setAttribute('position', new THREE.Float32BufferAttribute(ranked.flatMap((i) => [0, 0, 0, ...stars[i].p.toArray()]), 3));
      spokes.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(ranked.length * 2 * 4), 4));
      scene.add(new THREE.LineSegments(spokes, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false })));
      const paintSpokes = () => { const c = spokes.attributes.color; ranked.forEach((i, k) => { const a = !lit || stars[i].g === lit ? U.spoke : N.line.dim; c.setXYZW(k * 2, ink.r, ink.g, ink.b, a); c.setXYZW(k * 2 + 1, ink.r, ink.g, ink.b, a); }); c.needsUpdate = true; };
      afterTint.push(paintSpokes);
      paintSpokes();
      // Each flow is a hair-thin strip laid over its spoke, in the colour of the category it is heading for: faint at the
      // tail, full at the head. It keeps the same thickness on screen however near or far it is.
      const flash = new Float32Array(stars.length), baseSize = stars.map((st) => st.size);
      const ribbon = new THREE.BufferGeometry(), four = U.count * 4, corner = new Float32Array(four * 2), index = [];
      for (let k = 0; k < U.count; k++) { corner.set([0, -1, 0, 1, 1, -1, 1, 1], k * 8); index.push(k * 4, k * 4 + 1, k * 4 + 2, k * 4 + 2, k * 4 + 1, k * 4 + 3); }
      for (const [name, width] of [['position', 3], ['tail', 3], ['head', 3], ['paint', 4]]) ribbon.setAttribute(name, new THREE.Float32BufferAttribute(new Float32Array(four * width), width));
      ribbon.setAttribute('corner', new THREE.Float32BufferAttribute(corner, 2));
      ribbon.setIndex(index);
      const sparkMesh = still ? null : new THREE.Mesh(ribbon, new THREE.ShaderMaterial({
        uniforms: { scale: { value: 1 }, near: { value: 1 }, far: { value: 2 }, res: { value: new THREE.Vector2(1, 1) }, thick: { value: 1 } },
        vertexShader: 'attribute vec3 tail; attribute vec3 head; attribute vec2 corner; attribute vec4 paint; uniform vec2 res; uniform float thick; varying vec2 vAt; varying vec4 vPaint; void main() { vec4 a = projectionMatrix * modelViewMatrix * vec4(tail, 1.0); vec4 b = projectionMatrix * modelViewMatrix * vec4(head, 1.0); vec2 dir = b.xy / b.w * res - a.xy / a.w * res; float len = length(dir); dir = len > 0.0001 ? dir / len : vec2(1.0, 0.0); vec4 c = mix(a, b, corner.x); c.xy += vec2(-dir.y, dir.x) * corner.y * thick / res * c.w; vAt = corner; vPaint = paint; gl_Position = c; }',
        fragmentShader: 'varying vec2 vAt; varying vec4 vPaint; void main() { float a = (1.0 - smoothstep(0.6, 1.0, abs(vAt.y))) * smoothstep(0.0, 0.7, vAt.x) * vPaint.a; gl_FragColor = vec4(vPaint.rgb * a, a); }',
        depthWrite: false, transparent: true, premultipliedAlpha: true, side: THREE.DoubleSide,
      }));
      if (sparkMesh) { sparkMesh.frustumCulled = false; scene.add(sparkMesh); } // its corners are placed by the shader, so its bounding box says nothing
      const flows = Array.from({ length: U.count }, () => ({ to: -1, t: 0, ms: 1 }));
      let last = 0, wait = 0, next = 0;
      const pulse = (now) => {
        const dt = Math.min(U.maxStepMs, now - (last || now)); last = now;
        const tail = ribbon.attributes.tail, head = ribbon.attributes.head, paint = ribbon.attributes.paint, size = starMesh.geometry.attributes.size;
        wait -= dt;
        flows.forEach((q, k) => {
          if (q.to < 0 && wait <= 0 && ranked.length) {                         // the next rank sets off
            q.to = ranked[next % ranked.length]; q.rank = next % ranked.length; next++;
            q.t = 0; q.ms = U.msPerUnit * stars[q.to].p.length(); wait = U.everyMs;
          }
          if (q.to >= 0) { q.t += dt / q.ms; if (q.t >= 1 + U.length) { flash[q.to] = 1 - U.flashFall * (q.rank / ranked.length); q.to = -1; } }
          const on = q.to >= 0, B = on ? stars[q.to].p : origin, h = on ? Math.min(1, q.t) : 0, t = on ? Math.min(1, Math.max(0, q.t - U.length)) : 0;
          const col = on ? stars[q.to].g.colour : ink, alpha = on ? (!lit || stars[q.to].g === lit ? 1 : U.dimmed) : 0;
          for (let j = 0; j < 4; j++) {
            const i = k * 4 + j;
            tail.setXYZ(i, B.x * t, B.y * t, B.z * t);
            head.setXYZ(i, B.x * h, B.y * h, B.z * h);
            paint.setXYZW(i, col.r, col.g, col.b, alpha);
          }
        });
        for (let i = 0; i < flash.length; i++) if (flash[i] > 0) { flash[i] = Math.max(0, flash[i] - dt / U.flashMs); size.setX(i, baseSize[i] * (1 + U.flashGrow * flash[i])); }
        tail.needsUpdate = head.needsUpdate = paint.needsUpdate = size.needsUpdate = true;
      };
      const frame = (now) => { if (sparkMesh) { pulse(now); dirty = true; } if (controls.update() || dirty) { dirty = false; renderer.render(scene, camera); } };
      let seen = false;
      const run = () => renderer.setAnimationLoop(seen && !document.hidden ? frame : null);
      new IntersectionObserver(([entry]) => { seen = entry.isIntersecting; run(); }).observe(box);
      document.addEventListener('visibilitychange', run);
    }
    // three.js is only fetched when the section is about to come into view; without it the categories are a plain list.
    new IntersectionObserver(([entry], watch) => {
      if (!entry.isIntersecting) return;
      watch.disconnect();
      Promise.all([import('three'), import(N.controls)]).then(([THREE, { OrbitControls }]) => build(THREE, OrbitControls)).catch(() => box.classList.add('is-plain'));
    }, { rootMargin: `${N.preloadPx}px` }).observe(box);
  }

  // ---- the hero ----
  /**
   * The makers of the most starred skills revolve around the search box. The
   * orbits are circles seen at a tilt: the lower half of each ellipse is the
   * near side, the upper half the far side. An avatar coming round from the
   * back is smaller, fainter and a little soft; it grows sharp and full-size as
   * it passes in front, then recedes again. It never vanishes.
   */
  function scatter() {
    const O = ORBIT, hero = $('hero'), box = $('scatter'), text = hero.querySelector('.hero__in'), sun = $('find');
    const seen = new Set(), picks = [], rand = seeded(O.dustSeed), ink = cssVar('--ink');
    for (const e of [...all].sort(ORDER.stars)) {
      if (!e.avatar || seen.has(e._owner)) continue;
      seen.add(e._owner);
      picks.push(e);
      if (picks.length === O.slots.length) break;
    }
    const tiles = picks.map((e, i) => {
      const [x, y, size] = O.slots[i], dx = (x - 50) / 50, dy = (y - 50) / 50, r = Math.max(O.minRadius, Math.hypot(dx, dy));
      const node = el('button', { type: 'button', class: 'tile', tabindex: '-1', title: e.repo, 'data-q': e.name, style: tint(e.category) }, face(e, AVATAR_PX.tile));
      return { node, r, a: Math.atan2(dy, dx), w: O.speed / Math.pow(r, 1.5), size, born: O.arrivalDelay + i * O.arrivalStagger, last: {} };
    });
    box.append(...tiles.map((t) => t.node));
    const palette = ['--c-dev', '--c-design', '--c-automation', '--c-data', '--c-docs', '--c-writing', '--ink'].map(cssVar);
    const dust = Array.from({ length: O.dust }, (_, i) => {
      const r = 0.2 + Math.pow(rand(), 0.8) * 1.15; // two loose spiral arms
      return { r, a: (i % 2) * Math.PI + r * 2.6 + (rand() - 0.5) * 1.5, w: O.speed / Math.pow(Math.max(r, 0.35), 1.5), size: 0.6 + rand() * 1.9, colour: palette[Math.floor(rand() * palette.length)], o: 0.25 + rand() * 0.5 };
    }).sort((a, b) => a.colour.localeCompare(b.colour)); // so the fill colour changes seven times a frame, not 260

    // Layout is measured when it changes, never inside a frame.
    const geo = { cx: 0, cy: 0, ry: 0, scale: 1, narrow: false, box: { l: 0, r: 0, t: 0, b: 0 } };
    const { g, size, clear } = surface($('dust'), measure);
    function measure() {
      const hr = hero.getBoundingClientRect(), tr = text.getBoundingClientRect(), sr = sun.getBoundingClientRect();
      geo.cx = sr.left - hr.left + sr.width / 2;   // everything revolves around the search box
      geo.cy = sr.top - hr.top + sr.height / 2;
      geo.ry = hr.height * O.tilt;
      geo.scale = Math.max(O.minScale, Math.min(1, hr.width / O.fullWidthPx));
      geo.narrow = hr.width < NARROW_HERO_PX;
      geo.box = { l: tr.left - hr.left - O.textPad.x, r: tr.right - hr.left + O.textPad.x, t: tr.top - hr.top - O.textPad.top, b: tr.bottom - hr.top + O.textPad.bottom };
      for (const tile of tiles) { const s = Math.round(tile.size * geo.scale); tile.px = s; tile.node.style.width = tile.node.style.height = `${s}px`; }
    }
    new ResizeObserver(measure).observe(text); // the sentence changes size with the language

    const near = (ang) => (Math.sin(ang) + 1) / 2; // 0 at the far point, 1 at the nearest
    // How far a point sits outside the sentence and search, 0 (inside) to 1.
    const clearOf = (x, y, half) => clamp01((Math.max(geo.box.l - x, x - geo.box.r, geo.box.t - y, y - geo.box.b) - half) / O.clearPx + 1);
    // Style writes are skipped when the value has not changed since the last frame.
    const put = (tile, prop, value) => { if (tile.last[prop] !== value) { tile.last[prop] = value; tile.node.style[prop] = value; } };

    animate(hero, (t) => {
      const W = size.w, rx = W / 2, { cx, cy, ry } = geo;
      clear();
      g.strokeStyle = ink;
      g.lineWidth = 1;
      for (const r of O.rings) {
        for (const [from, to, alpha] of [[Math.PI, TAU, O.ringAlpha.far], [0, Math.PI, O.ringAlpha.near]]) {
          g.globalAlpha = alpha;
          g.beginPath();
          g.ellipse(cx, cy, r * rx, r * ry, 0, from, to);
          g.stroke();
        }
      }
      let colour = '';
      for (const d of dust) {
        const ang = d.a + t * d.w, x = cx + Math.cos(ang) * d.r * rx, y = cy + Math.sin(ang) * d.r * ry, z = near(ang);
        if (d.colour !== colour) g.fillStyle = colour = d.colour;
        g.globalAlpha = d.o * (O.dustAlphaFar + (1 - O.dustAlphaFar) * z) * (0.25 + 0.75 * clearOf(x, y, 0));
        g.beginPath();
        g.arc(x, y, d.size * (O.dustSizeFar + O.dustSizeGain * z), 0, TAU);
        g.fill();
      }
      g.globalAlpha = 1;
      tiles.forEach((tile, i) => {
        if (geo.narrow && i % 2) { put(tile, 'opacity', '0'); put(tile, 'pointerEvents', 'none'); return; } // a narrow screen has room for half of them
        const ang = tile.a + t * tile.w, z = near(ang), s = tile.px;
        const x = cx + Math.cos(ang) * tile.r * rx, y = cy + Math.sin(ang) * tile.r * ry;
        const grow = still ? 1 : 1 - Math.pow(1 - clamp01((t - tile.born) / O.arrival), 3); // arrival, once
        const scale = O.sizeFar + (1 - O.sizeFar) * z;
        const blur = Math.round(((1 - ease(z, 0, O.blurGoneAt)) * O.blurFar) / O.blurStep) * O.blurStep;
        const opacity = grow * (O.alphaFar + (1 - O.alphaFar) * ease(z, 0, O.alphaFullAt)) * (O.behindText + (1 - O.behindText) * clearOf(x, y, s * scale * 0.5 + O.clearPx));
        put(tile, 'opacity', opacity.toFixed(2));
        put(tile, 'zIndex', String(Math.round(z * 100)));
        put(tile, 'filter', blur ? `blur(${blur.toFixed(1)}px)` : '');
        put(tile, 'pointerEvents', opacity < O.clickableFrom ? 'none' : '');
        tile.node.style.transform = `translate(${(x - s / 2).toFixed(1)}px, ${(y - s / 2).toFixed(1)}px) scale(${((O.arrivalFrom + (1 - O.arrivalFrom) * grow) * scale).toFixed(3)})`;
      });
    });
  }

  // ---- start ----
  async function load() {
    chrome();
    rows.replaceChildren(...Array.from({ length: 4 }, () => el('li', { class: 'skel' })));
    try {
      const [skills, config, words, meta] = await Promise.all([getJson(FILES.skills), getJson(FILES.config, {}), getJson(FILES.words, {}), getJson(FILES.meta, {})]);
      minStars = config.minStars || 0;
      // when the collector last ran; older data falls back to the newest entry's date
      trendFrom = meta.trendFrom || '';
      $('sort-rising').hidden = !trendFrom; // nothing to rank by until the collector has two snapshots
      if (!trendFrom && state.sort === 'rising') $('sort').value = state.sort = FALLBACK_SORT;
      updatedAt = meta.updatedAt || skills.reduce((d, e) => ((e.addedAt || '') > d ? e.addedAt : d), '');
      all = skills.map((e) => {
        const record = words[e.id] || {};
        return {
          ...e, _zh: record.zh || '', _en: record.en || '', _owner: e.repo.split('/')[0], _installs: e.installs || [],
          // Searchable in either language, whichever one is on screen.
          _text: [e.repo, e.name, e.path, e.description, record.zh, record.en, I18N.zh.cats[e.category], I18N.en.cats[e.category], I18N.zh.kinds[e.kind], I18N.en.kinds[e.kind],
            e.language, (e.installs || []).map((i) => i.cmd).join(' '), (e.topics || []).join(' ')].filter(Boolean).join(' ').toLowerCase(),
        };
      });
      chrome();
      render();
      if (location.hash === '#directory' || state.q || state.cat) toDirectory();
      // The two animations and the skills inside each pack can wait until the list is up.
      whenIdle(() => { scatter(); categories(); });
      whenIdle(async () => {
        const [packs, has] = await Promise.all([getJson(FILES.packs, {}), getJson(FILES.has, {})]);
        for (const e of all) e._has = has[e.id]?.has || '';
        for (const e of all) {
          const pack = !e.path && packs[e.repo];
          if (!pack || !pack.skills.length) continue;
          const seen = new Set();
          e._skills = pack.skills.map((p) => { const name = p.split('/').pop(); return { name, lower: name.toLowerCase(), path: p }; }).filter((sk) => !seen.has(sk.name) && seen.add(sk.name));
          e._packTotal = pack.total;
          e._text += ' ' + e._skills.map((sk) => sk.lower).join(' ');
        }
        render(true);
        packsReady = true;
        if (innerWanted || state.q) loadInner();
      });
    } catch (err) {
      console.error(err);
      failed = true;
      showError();
    }
  }
  load();
})();
