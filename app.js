// Skilldex: loads the data files and renders the index, in Chinese or English.
(() => {
  // ---- constants: every size, limit and duration used below is named here ----
  const PAGE_SIZE = 60;                 // rows added per "show more"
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
  const DEFAULT_SORT = 'stars';
  const LANG_KEY = 'skilldex-lang';
  const FILES = { skills: 'data/skills.json', config: 'config.json', words: 'data/descriptions.json', meta: 'data/meta.json', packs: 'data/packs.json' };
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
  // The categories: a graph that spreads out from Skilldex to each category and on to every skill, laid out by simple forces.
  const GRAPH = {
    seed: 7, golden: 2.39996, aspect: [0.55, 1.6], fit: 0.94, labelRoom: 28, frameEase: 0.2, frameDone: 0.002,
    hubLink: 200, leafLink: 20, leafGain: 8.5, leafSlack: [0.9, 1.1],   // link lengths; a category's skills reach leafLink + leafGain * sqrt(count)
    radius: { hub: 13, cat: 5, catGain: 0.5, leaf: 1.7, leafGain: 2.1 },
    charge: { hub: 30, cat: 30, leaf: 1, onLeaf: 3 }, repel: 9, reach: 46, nearest: 30,
    pull: { hub: 0.5, leaf: 0.55 }, share: { hub: 0.8, leaf: 0.97 },    // share: how much of a link's pull moves its outer end
    anchor: 0.3, friction: 0.55,
    alpha: { start: 0.5, drag: 0.4, min: 0.006, decay: 0.03 }, settleSteps: 260,
    line: { hub: 0.32, leaf: 0.13, lit: 0.34, dim: 0.05 }, dot: { dim: 0.22, rim: 0.5 }, labelDim: 0.3,
    ring: 1.5, tipGap: 8, grab: 6, slop: 4,                              // pixels
    zoom: [0.6, 4], zoomStep: 0.006,
  };

  const I18N = {
    zh: {
      htmlLang: 'zh-CN', submitForm: 'submit-skill.zh.yml', title: 'Skilldex：agent skill 图鉴', switchTo: 'EN', switchLabel: 'Switch to English',
      heroTitle: 'agent skill 图鉴', heroGo: '查看', placeholder: '搜索 skill，比如 pdf、设计、测试',
      heroIdle: (n, min, d) => `收录 ${n} 个，全部 ★ ${min} 以上，最近更新 ${d}`, heroHint: (n) => (n ? `找到 ${n} 个，按回车查看` : '没有找到，换个关键词试试'),
      navDirectory: '目录', navCategories: '分类', catsTitle: '分类', submit: '提交 skill', source: '源码与数据', rawData: '原始数据 JSON',
      searchLabel: '关键词搜索', clear: '清除', sort: '排序', sortStars: 'star 最多', sortActive: '最近活跃', sortNew: '最新收录', more: (n) => `再显示 ${n} 个`,
      all: '全部', total: (n) => `全部 ${n} 个`, matched: (n, all) => `${all} 个里匹配 ${n} 个`,
      copy: '复制', copied: '已复制', toast: '已复制到剪贴板', copyAria: (name, cmd) => `复制 ${name} 的安装命令：${cmd}`,
      showSkills: (n) => `展开 ${n} 个 skill`, hideSkills: (n) => `收起 ${n} 个 skill`, moreWays: '其他安装方式', lessWays: '收起其他方式', includes: '包含',
      packNote: '每个 skill 可以单独安装，点一下就复制对应的命令。', andMore: (n) => `还有 ${n} 个，去仓库查看`,
      listOnly: '清单类仓库，无需安装', open: '打开', noDesc: '作者没有填写说明。', skills: (n) => `${n} 个 skill`, submitted: '辅助收录',
      emptyTitle: (q) => (q ? `没有找到“${q}”` : '这个分类下还没有内容'), emptyHint: '换个关键词试试，英文关键词通常命中更多；也可以把它提交进来。',
      errorTitle: '数据没有加载出来', errorA: '可能是网络问题，', errorRetry: '刷新重试', errorB: '，或直接查看仓库里的 data/skills.json。',
      rulesTitle: '收录规则', linksTitle: '参与',
      rules: (min) => `每周搜索一次 GitHub，收录 star 不低于 ${min}、并且仓库里确实有 SKILL.md 或插件市场清单的项目。作者也可以自己提交，不受 star 门槛限制。`,
      updated: (d) => `最近更新 ${d}`, toTop: '回到顶部', graphHint: '拖动节点或空白处来移动，点击节点查看对应的 skill', chipsPrev: '向左查看分类', chipsNext: '向右查看分类',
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
      navDirectory: 'Directory', navCategories: 'Categories', catsTitle: 'Categories', submit: 'Submit a skill', source: 'Source and data', rawData: 'Raw data (JSON)',
      searchLabel: 'Keyword search', clear: 'Clear', sort: 'Sort', sortStars: 'Most stars', sortActive: 'Recently active', sortNew: 'Newly added', more: (n) => `Show ${n} more`,
      all: 'All', total: (n) => `All ${n}`, matched: (n, all) => `${n} of ${all} match`,
      copy: 'Copy', copied: 'Copied', toast: 'Copied to clipboard', copyAria: (name, cmd) => `Copy the install command for ${name}: ${cmd}`,
      showSkills: (n) => `Show ${n} skills`, hideSkills: (n) => `Hide ${n} skills`, moreWays: 'Other ways to install', lessWays: 'Hide other ways', includes: 'Includes',
      packNote: 'Each skill installs on its own. Click one to copy its command.', andMore: (n) => `${n} more in the repository`,
      listOnly: 'A list, nothing to install', open: 'Open', noDesc: 'No description provided.', skills: (n) => `${n} skills`, submitted: 'Assisted listing',
      emptyTitle: (q) => (q ? `Nothing found for “${q}”` : 'Nothing in this category yet'), emptyHint: 'Try another keyword, or submit the skill you were looking for.',
      errorTitle: 'The data did not load', errorA: 'This may be a network problem. ', errorRetry: 'Reload', errorB: ', or read data/skills.json in the repository.',
      rulesTitle: 'What gets listed', linksTitle: 'Take part',
      rules: (min) => `GitHub is searched once a week. A repository is listed when it has ${min} stars or more and really contains a SKILL.md or a plugin marketplace manifest. Authors can also submit their own skill, with no star minimum.`,
      updated: (d) => `Last updated ${d}`, toTop: 'Back to top', graphHint: 'Drag a node or the background to move things; click a node to see its skills', chipsPrev: 'Earlier categories', chipsNext: 'More categories',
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
  let all = [], failed = false, minStars = 0, updatedAt = '';
  let view = { list: [], words: [], mark: null, shown: 0 };          // what is on screen now
  const openPacks = new Set(), openWays = new Set();                  // rows the reader has expanded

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
    const waysOpen = openWays.has(e.id), packOpen = openPacks.has(e.id);
    const get = main
      ? [command(e, main, waysOpen),
        waysOpen && rest.map((c) => command(e, c, true)),
        rest.length > 0 && el('button', { type: 'button', class: 'link', 'data-ways': e.id, 'aria-expanded': String(waysOpen), text: waysOpen ? T.lessWays : T.moreWays })]
      : el('a', { class: 'cmd cmd--link', href: e.url, target: '_blank', rel: 'noopener' }, el('code', { text: T.listOnly }), el('span', { class: 'chipbtn label', text: T.open }));
    const inner = e._skills || [];
    const hits = words.length ? inner.filter((sk) => words.some((w) => sk.lower.includes(w))) : [];
    const pack = packOpen && inner.length > 0 && el('div', { class: 'pack' },
      el('p', { text: T.packNote }),
      el('ul', {}, [...hits, ...inner.filter((sk) => !hits.includes(sk))].map((sk) => {
        const cmd = `npx skills add ${e.repo} --skill ${sk.name}`;
        return el('li', { class: 'sk' },
          el('a', { href: `https://github.com/${e.repo}/tree/HEAD/${sk.path}`, target: '_blank', rel: 'noopener' }, lit(sk.name)),
          el('button', { type: 'button', 'data-copy': cmd, title: cmd, 'aria-label': T.copyAria(sk.name, cmd) }, el('span', { class: 'chipbtn label', text: T.copy })));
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
      el('div', { class: 'get' }, el('p', { class: 's' }, '★ ' + nf.format(e.stars), el('small', { text: `#${i + 1}` })), get),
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
      list, words, shown: Math.min(keepPages ? Math.max(PAGE_SIZE, view.shown) : PAGE_SIZE, list.length), // a redraw for new data or language keeps the pages already opened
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
    input.addEventListener('input', () => {
      clearTimeout(typing);
      typing = setTimeout(() => update({ q: input.value.trim() }), SEARCH_DEBOUNCE_MS);
    });
    input.addEventListener('keydown', (ev) => { if (ev.key === 'Escape' && input.value) { input.value = ''; update({ q: '' }); } });
  }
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
    const N = GRAPH, box = $('neb'), labels = $('catlist'), tip = $('neb-tip'), rand = seeded(N.seed), ink = cssVar('--ink'), paper = cssVar('--paper');
    const HUB = 0, CAT = 1, LEAF = 2;
    const first = $('nebula'), aspect = Math.min(N.aspect[1], Math.max(N.aspect[0], first.clientHeight / Math.max(1, first.clientWidth)));
    const ax = 1 / Math.sqrt(aspect), ay = Math.sqrt(aspect); // the ring of categories is stretched to the shape of the box
    const hub = { kind: HUB, x: 0, y: 0, vx: 0, vy: 0, r: N.radius.hub, q: N.charge.hub };
    const nodes = [hub], links = [];
    const groups = Object.keys(I18N.zh.cats).map((k) => ({ k, list: all.filter((e) => e.category === k) })).filter((c) => c.list.length);
    groups.forEach((c, i) => {
      const ang = (i / groups.length) * TAU - TAU / 4, n = c.list.length, reach = N.leafLink + N.leafGain * Math.sqrt(n);
      const len = (N.hubLink + reach) / Math.hypot(Math.cos(ang) / ax, Math.sin(ang) / ay);
      Object.assign(c, { i, colour: cssVar(`--c-${k(c)}`), kind: CAT, x: Math.cos(ang) * len, y: Math.sin(ang) * len, vx: 0, vy: 0, r: N.radius.cat + N.radius.catGain * Math.sqrt(n), q: N.charge.cat, leaves: [], dim: null });
      nodes.push(c);
      links.push({ a: hub, b: c, len, pull: N.pull.hub, share: N.share.hub });
      c.list.forEach((e, j) => {
        const d = N.leafLink + reach * Math.sqrt((j + 0.5) / n), turn = j * N.golden;
        const leaf = { kind: LEAF, c, e, x: c.x + Math.cos(turn) * d, y: c.y + Math.sin(turn) * d, vx: 0, vy: 0, r: N.radius.leaf + Math.max(0, Math.log10(e.stars) - 3) * N.radius.leafGain, q: N.charge.leaf };
        c.leaves.push(leaf);
        nodes.push(leaf);
        links.push({ a: c, b: leaf, len: d * (N.leafSlack[0] + rand() * (N.leafSlack[1] - N.leafSlack[0])), pull: N.pull.leaf, share: N.share.leaf });
      });
    });
    function k(c) { return c.k; }

    // One step of the layout: nodes push each other apart, links hold them together, everything leans toward the middle.
    let alpha = N.alpha.start, drag = null;
    function step() {
      alpha += ((drag && drag.node ? N.alpha.drag : 0) - alpha) * N.alpha.decay;
      const count = nodes.length, reach2 = N.reach * N.reach;
      for (let i = 0; i < count; i++) {
        const a = nodes[i];
        for (let j = i + 1; j < count; j++) {
          const b = nodes[j], dx = b.x - a.x, dy = b.y - a.y, d2 = dx * dx + dy * dy;
          if (d2 > reach2 && a.kind === LEAF && b.kind === LEAF) continue;
          // A big node pushes a skill only gently, so each cluster stays gathered round its category.
          const w = (N.repel * alpha) / Math.max(d2, N.nearest), mixed = (a.kind === LEAF) !== (b.kind === LEAF);
          const onA = mixed && a.kind === LEAF ? N.charge.onLeaf : b.q, onB = mixed && b.kind === LEAF ? N.charge.onLeaf : a.q;
          a.vx -= dx * w * onA; a.vy -= dy * w * onA;
          b.vx += dx * w * onB; b.vy += dy * w * onB;
        }
      }
      for (const l of links) {
        const dx = l.b.x - l.a.x, dy = l.b.y - l.a.y, d = Math.hypot(dx, dy) || 1, w = ((d - l.len) / d) * l.pull * alpha;
        l.b.vx -= dx * w * l.share; l.b.vy -= dy * w * l.share;
        l.a.vx += dx * w * (1 - l.share); l.a.vy += dy * w * (1 - l.share);
      }
      hub.vx -= hub.x * N.anchor * alpha; hub.vy -= hub.y * N.anchor * alpha;
      for (const p of nodes) {
        if (drag && drag.node === p) { p.vx = p.vy = 0; continue; }
        p.vx *= N.friction; p.vy *= N.friction;
        p.x += p.vx; p.y += p.vy;
      }
    }

    // What is on screen: the layout is drawn at `fit * zoom`, moved by `pan`.
    // Until the reader moves or zooms it, the view keeps the whole graph framed.
    let fit = 0, zoom = 1, hover = null, dirty = true, framing = true;
    const pan = { x: 0, y: 0 }, mid = { x: 0, y: 0 };
    const { g, size, clear } = surface($('nebula'), () => { dirty = true; });
    function reframe() {
      let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
      for (const p of nodes) { x0 = Math.min(x0, p.x - p.r); x1 = Math.max(x1, p.x + p.r); y0 = Math.min(y0, p.y - p.r); y1 = Math.max(y1, p.y + p.r); }
      const want = Math.min(size.w / (x1 - x0), (size.h - N.labelRoom) / (y1 - y0)) * N.fit, ease = fit ? N.frameEase : 1;
      const moved = Math.abs(want - fit) / want + (Math.abs((x0 + x1) / 2 - mid.x) + Math.abs((y0 + y1) / 2 - mid.y)) * want / Math.max(1, size.w);
      fit += (want - fit) * ease;
      mid.x += ((x0 + x1) / 2 - mid.x) * ease;
      mid.y += ((y0 + y1) / 2 - mid.y) * ease;
      return moved > N.frameDone;
    }
    const scale = () => fit * zoom;
    const sx = (x) => size.w / 2 + pan.x + (x - mid.x) * scale(), sy = (y) => size.h / 2 + pan.y + (y - mid.y) * scale();
    const toWorld = (px, py) => ({ x: (px - size.w / 2 - pan.x) / scale() + mid.x, y: (py - size.h / 2 - pan.y) / scale() + mid.y });
    const groupOf = (p) => (p ? (p.kind === LEAF ? p.c : p.kind === CAT ? p : null) : null);

    nebulaLabels = () => {
      labels.replaceChildren(
        el('button', { type: 'button', class: 'cat cat--hub', 'data-cat': '', 'data-i': -1 }, 'Skilldex'),
        ...groups.map((c) => el('button', { type: 'button', class: 'cat', 'data-cat': c.k, 'data-i': c.i }, T.cats[c.k], el('small', { text: nf.format(c.list.length) }))));
      hub.node = labels.children[0];
      groups.forEach((c) => { c.node = labels.children[c.i + 1]; c.dim = null; });
      dirty = true;
    };
    nebulaLabels();

    function paint() {
      const s = scale(), lit = groupOf(hover), hair = 1 / s;
      clear();
      g.translate(size.w / 2 + pan.x, size.h / 2 + pan.y);
      g.scale(s, s);
      g.translate(-mid.x, -mid.y);
      g.lineWidth = hair;
      g.strokeStyle = ink;
      g.globalAlpha = lit ? N.line.dim : N.line.hub;
      g.beginPath();
      for (const c of groups) { g.moveTo(hub.x, hub.y); g.lineTo(c.x, c.y); }
      g.stroke();
      for (const c of groups) {
        const dim = lit && lit !== c;
        g.globalAlpha = dim ? N.line.dim : lit === c ? N.line.lit : N.line.leaf;
        g.beginPath();
        for (const p of c.leaves) { g.moveTo(c.x, c.y); g.lineTo(p.x, p.y); }
        g.stroke();
        g.globalAlpha = dim ? N.dot.dim : 1;
        g.fillStyle = c.colour;
        g.beginPath();
        for (const p of c.leaves) { g.moveTo(p.x + p.r, p.y); g.arc(p.x, p.y, p.r, 0, TAU); }
        g.moveTo(c.x + c.r, c.y);
        g.arc(c.x, c.y, c.r, 0, TAU);
        g.fill();
        g.globalAlpha = dim ? N.dot.dim : N.dot.rim;
        g.beginPath();
        g.arc(c.x, c.y, c.r, 0, TAU);
        g.stroke();
        c.node.style.transform = `translate(-50%, 0) translate(${sx(c.x).toFixed(1)}px, ${sy(c.y + c.r).toFixed(1)}px)`;
        if (c.dim !== dim) { c.dim = dim; c.node.style.opacity = dim ? N.labelDim : 1; }
      }
      g.globalAlpha = 1;
      g.fillStyle = ink;
      g.beginPath();
      g.arc(hub.x, hub.y, hub.r, 0, TAU);
      g.fill();
      hub.node.style.transform = `translate(-50%, 0) translate(${sx(hub.x).toFixed(1)}px, ${sy(hub.y + hub.r).toFixed(1)}px)`;
      if (hover && hover.kind === LEAF) {
        g.lineWidth = N.ring * hair;
        g.beginPath();
        g.arc(hover.x, hover.y, hover.r + N.ring * hair, 0, TAU);
        g.stroke();
        tip.style.transform = `translate(-50%, -100%) translate(${sx(hover.x).toFixed(1)}px, ${(sy(hover.y - hover.r) - N.tipGap).toFixed(1)}px)`;
      }
    }
    const frame = () => {
      if (alpha > N.alpha.min || (drag && drag.node)) { step(); dirty = true; }
      if (framing && size.w && reframe()) dirty = true;
      if (!dirty) return;
      dirty = false;
      paint();
    };
    if (still) for (let i = 0; i < N.settleSteps; i++) step();
    animate(box, frame);
    const redraw = () => { dirty = true; if (still) requestAnimationFrame(frame); };

    // Pointer: drag a node to move it (its neighbours follow), drag the background to move the whole map.
    const at = (ev) => { const r = box.getBoundingClientRect(); return { x: ev.clientX - r.left, y: ev.clientY - r.top }; };
    const pick = (ev, pt) => {
      const b = ev.target.closest && ev.target.closest('.cat');
      if (b) return Number(b.dataset.i) < 0 ? hub : groups[Number(b.dataset.i)];
      const w = toWorld(pt.x, pt.y), slack = N.grab / scale();
      let best = null, bestD = Infinity;
      for (const p of nodes) {
        const d = Math.hypot(p.x - w.x, p.y - w.y) - p.r;
        if (d < slack && d < bestD) { best = p; bestD = d; }
      }
      return best;
    };
    const setHover = (p) => {
      if (p === hover) return;
      hover = p;
      const leaf = p && p.kind === LEAF;
      tip.hidden = !leaf;
      if (leaf) tip.textContent = `${p.e.name} · ★ ${nf.format(p.e.stars)}`;
      box.classList.toggle('is-over', Boolean(p));
      redraw();
    };
    const open = (p) => {
      if (p.kind === LEAF) update({ q: p.e.name, cat: '' });
      else update({ cat: p.kind === CAT ? p.k : '', q: '' });
      toDirectory();
    };
    box.addEventListener('pointerdown', (ev) => {
      if (ev.button) return;
      const pt = at(ev);
      drag = { node: pick(ev, pt), from: pt, last: pt, moved: false };
      box.setPointerCapture(ev.pointerId);
      box.classList.add('is-dragging');
    });
    box.addEventListener('pointermove', (ev) => {
      const pt = at(ev);
      if (!drag) { if (ev.pointerType === 'mouse') setHover(pick(ev, pt)); return; }
      if (!drag.moved && Math.hypot(pt.x - drag.from.x, pt.y - drag.from.y) < N.slop) return;
      drag.moved = true;
      framing = false;
      if (drag.node) Object.assign(drag.node, toWorld(pt.x, pt.y));
      else { pan.x += pt.x - drag.last.x; pan.y += pt.y - drag.last.y; }
      drag.last = pt;
      if (still && drag.node) step();
      redraw();
    });
    const drop = (ev) => {
      if (!drag) return;
      const { node, moved } = drag;
      drag = null;
      box.classList.remove('is-dragging');
      if (ev.type === 'pointerup' && node && !moved) open(node);
    };
    box.addEventListener('pointerup', drop);
    box.addEventListener('pointercancel', drop);
    box.addEventListener('pointerleave', () => { if (!drag) setHover(null); });
    // A press is handled above; only a keyboard "click" on a name reaches the list's own handler.
    box.addEventListener('click', (ev) => { if (ev.detail || ev.pointerType) ev.stopPropagation(); }, true);
    labels.addEventListener('focusin', (ev) => { const b = ev.target.closest('.cat'); if (b) setHover(Number(b.dataset.i) < 0 ? hub : groups[Number(b.dataset.i)]); });
    labels.addEventListener('focusout', () => setHover(null));
    // Pinch, or the wheel with Ctrl or ⌘ held, zooms about the pointer; a plain wheel still scrolls the page.
    box.addEventListener('wheel', (ev) => {
      if (!ev.ctrlKey && !ev.metaKey) return;
      ev.preventDefault();
      framing = false;
      const pt = at(ev), before = toWorld(pt.x, pt.y);
      zoom = Math.min(N.zoom[1], Math.max(N.zoom[0], zoom * Math.exp(-ev.deltaY * N.zoomStep)));
      pan.x = pt.x - size.w / 2 - (before.x - mid.x) * scale();
      pan.y = pt.y - size.h / 2 - (before.y - mid.y) * scale();
      redraw();
    }, { passive: false });
    box.addEventListener('dblclick', (ev) => { if (!pick(ev, at(ev))) { zoom = 1; pan.x = pan.y = 0; framing = true; redraw(); } });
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
        const packs = await getJson(FILES.packs, {});
        for (const e of all) {
          const pack = !e.path && packs[e.repo];
          if (!pack || !pack.skills.length) continue;
          const seen = new Set();
          e._skills = pack.skills.map((p) => { const name = p.split('/').pop(); return { name, lower: name.toLowerCase(), path: p }; }).filter((sk) => !seen.has(sk.name) && seen.add(sk.name));
          e._packTotal = pack.total;
          e._text += ' ' + e._skills.map((sk) => sk.lower).join(' ');
        }
        render(true);
      });
    } catch (err) {
      console.error(err);
      failed = true;
      showError();
    }
  }
  load();
})();
