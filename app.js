// Skilldex: loads data/skills.json and renders the index, in Chinese or English.
(() => {
  const PAGE = 60;
  const I18N = {
    zh: {
      htmlLang: 'zh-CN', title: 'Skilldex：高 star 的 agent skill 索引', switchTo: 'EN', switchLabel: 'Switch to English',
      heroTitle: '好用的 agent skill，一行命令装上。', heroGo: '查看', placeholder: '搜索 skill，比如 pdf、设计、测试',
      heroIdle: (n, min, d) => `收录 ${n} 个，全部 ★ ${min} 以上，最近更新 ${d}`, heroHint: (n) => (n ? `找到 ${n} 个，按回车查看` : '没有找到，换个关键词试试'),
      navDirectory: '目录', navCategories: '分类', catsTitle: '分类', submit: '提交 skill', source: '源码与数据', rawData: '原始数据 JSON',
      searchLabel: '关键词搜索', clear: '清除', sort: '排序', sortStars: 'star 最多', sortActive: '最近活跃', sortNew: '最新收录', more: '再显示 60 个',
      all: '全部', total: (n) => `全部 ${n} 个`, matched: (n, all) => `${all} 个里匹配 ${n} 个`,
      copy: '复制', copied: '已复制', toast: '已复制到剪贴板', copyAria: (name, cmd) => `复制 ${name} 的安装命令：${cmd}`,
      showSkills: (n) => `展开 ${n} 个 skill`, hideSkills: (n) => `收起 ${n} 个 skill`, moreWays: '其他安装方式', lessWays: '收起其他方式', includes: '包含',
      packNote: '每个 skill 可以单独安装，点一下就复制对应的命令。', andMore: (n) => `还有 ${n} 个，去仓库查看`,
      listOnly: '清单类仓库，无需安装', open: '打开', noDesc: '作者没有填写说明。', skills: (n) => `${n} 个 skill`, submitted: '作者提交',
      emptyTitle: (q) => (q ? `没有找到“${q}”` : '这个分类下还没有内容'), emptyHint: '换个关键词试试，英文关键词通常命中更多；也可以把它提交进来。',
      errorTitle: '数据没有加载出来', errorA: '可能是网络问题，', errorRetry: '刷新重试', errorB: '，或直接查看仓库里的 data/skills.json。',
      rulesTitle: '收录规则', linksTitle: '参与',
      rules: (min) => `每周搜索一次 GitHub，收录 star 不低于 ${min}、并且仓库里确实有 SKILL.md 或插件市场清单的项目。作者也可以自己提交，不受 star 门槛限制。`,
      updated: (d) => `最近更新 ${d}`, toTop: '回到顶部',
      cats: { dev: '开发工程', design: '设计前端', automation: '自动化', data: '数据研究', writing: '写作营销', docs: '文档知识', security: '安全', collection: '合集清单', other: '其他' },
      kinds: { skill: '单个 skill', collection: '技能集', list: '清单' },
      via: { npx: '通用，适用于各种 agent', claude: 'Claude Code 插件市场', git: '直接克隆到 skills 目录', author: '作者提供的命令' },
      viaName: { npx: 'npx', claude: 'Claude Code', git: 'git', author: '作者' },
    },
    en: {
      htmlLang: 'en', title: 'Skilldex: an index of highly starred agent skills', switchTo: '中文', switchLabel: '切换到中文',
      heroTitle: 'Agent skills worth installing, one command away.', heroGo: 'Show', placeholder: 'Search skills: pdf, design, testing',
      heroIdle: (n, min, d) => `${n} skills, all with ★ ${min} or more, last updated ${d}`, heroHint: (n) => (n ? `${n} found. Press Enter to see them` : 'Nothing found. Try another keyword'),
      navDirectory: 'Directory', navCategories: 'Categories', catsTitle: 'Categories', submit: 'Submit a skill', source: 'Source and data', rawData: 'Raw data (JSON)',
      searchLabel: 'Keyword search', clear: 'Clear', sort: 'Sort', sortStars: 'Most stars', sortActive: 'Recently active', sortNew: 'Newly added', more: 'Show 60 more',
      all: 'All', total: (n) => `All ${n}`, matched: (n, all) => `${n} of ${all} match`,
      copy: 'Copy', copied: 'Copied', toast: 'Copied to clipboard', copyAria: (name, cmd) => `Copy the install command for ${name}: ${cmd}`,
      showSkills: (n) => `Show ${n} skills`, hideSkills: (n) => `Hide ${n} skills`, moreWays: 'Other ways to install', lessWays: 'Hide other ways', includes: 'Includes',
      packNote: 'Each skill installs on its own. Click one to copy its command.', andMore: (n) => `${n} more in the repository`,
      listOnly: 'A list, nothing to install', open: 'Open', noDesc: 'No description provided.', skills: (n) => `${n} skills`, submitted: 'Author submitted',
      emptyTitle: (q) => (q ? `Nothing found for “${q}”` : 'Nothing in this category yet'), emptyHint: 'Try another keyword, or submit the skill you were looking for.',
      errorTitle: 'The data did not load', errorA: 'This may be a network problem. ', errorRetry: 'Reload', errorB: ', or read data/skills.json in the repository.',
      rulesTitle: 'What gets listed', linksTitle: 'Take part',
      rules: (min) => `GitHub is searched once a week. A repository is listed when it has ${min} stars or more and really contains a SKILL.md or a plugin marketplace manifest. Authors can also submit their own skill, with no star minimum.`,
      updated: (d) => `Last updated ${d}`, toTop: 'Back to top',
      cats: { dev: 'Engineering', design: 'Design', automation: 'Automation', data: 'Research', writing: 'Writing', docs: 'Knowledge', security: 'Security', collection: 'Collections', other: 'Other' },
      kinds: { skill: 'Single skill', collection: 'Skill pack', list: 'List' },
      via: { npx: 'Universal, works with any agent', claude: 'Claude Code plugin marketplace', git: 'Clone into the skills folder', author: 'Command provided by the author' },
      viaName: { npx: 'npx', claude: 'Claude Code', git: 'git', author: 'Author' },
    },
  };
  // Where the hero tiles sit: x%, y%, size px, parallax depth, opacity. Big and
  // sharp at the edges, small and faint toward the middle.
  const SLOTS = [
    [6, 24, 118, 26, 1], [14, 60, 96, 34, 1], [26, 31, 72, 18, 0.9], [35, 25, 56, 14, 0.8], [46, 21, 44, 10, 0.55], [58, 15, 58, 16, 0.9],
    [63, 28, 40, 8, 0.5], [79, 36, 84, 22, 0.9], [84, 82, 104, 30, 1], [73, 72, 48, 12, 0.7], [58, 88, 64, 18, 0.9], [50, 80, 34, 8, 0.6],
    [33, 90, 78, 22, 1], [41, 81, 36, 8, 0.5], [62, 77, 30, 6, 0.45], [44, 3, 90, 20, 1], [66, 5, 100, 24, 1], [93, 56, 70, 18, 0.9],
    [21, 84, 54, 14, 0.8], [3, 90, 64, 16, 0.9], [94, 25, 48, 12, 0.7], [19, 12, 40, 10, 0.6],
  ];
  const $ = (id) => document.getElementById(id);
  const nf = new Intl.NumberFormat('en-US');
  const rows = $('rows'), inputs = [$('q'), $('q2')];
  let all = [], shown = PAGE, failed = false, minStars = 0, updatedAt = '';
  const openPacks = new Set(), openWays = new Set(); // rows the reader has expanded

  const host = location.hostname, first = location.pathname.split('/').filter(Boolean)[0];
  const repo = host.endsWith('.github.io') && first ? `${host.split('.')[0]}/${first}` : document.documentElement.dataset.repo;
  for (const id of ['repo', 'repo2']) $(id).href = `https://github.com/${repo}`;
  for (const id of ['submit', 'submit2']) $(id).href = `https://github.com/${repo}/issues/new?template=submit-skill.yml`;

  // Search, category, sort and language live in the URL so a view can be shared.
  const params = new URLSearchParams(location.search);
  const state = { q: params.get('q') || '', cat: params.get('cat') || '', sort: params.get('sort') || 'stars' };
  const stored = (() => { try { return localStorage.getItem('skilldex-lang'); } catch { return null; } })();
  const auto = /^zh\b/i.test(navigator.language || '') ? 'zh' : 'en';
  let lang = [params.get('lang'), stored, auto].find((l) => l === 'zh' || l === 'en');
  let explicit = Boolean(params.get('lang'));
  let T = I18N[lang];
  $('sort').value = state.sort;
  if (!$('sort').value) $('sort').value = state.sort = 'stars';

  function el(tag, attrs = {}, ...kids) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k === 'text') n.textContent = v; else if (k === 'class') n.className = v; else n.setAttribute(k, v === true ? '' : v);
    }
    for (const c of kids.flat(Infinity)) if (c) n.append(c);
    return n;
  }

  /** The owner's avatar, or their initial on the category colour if it fails to load. */
  function face(e, px) {
    const letter = el('span', { text: e._owner[0].toUpperCase() });
    if (!e.avatar) return letter;
    const img = el('img', { src: `${e.avatar}${e.avatar.includes('?') ? '&' : '?'}s=${px}`, alt: '', loading: 'lazy', decoding: 'async', width: px, height: px });
    img.addEventListener('error', () => img.replaceWith(letter), { once: true });
    return img;
  }

  const terms = () => state.q.toLowerCase().split(/\s+/).filter(Boolean);
  // Each language shows its own description first and falls back to the other.
  const desc = (e) => (lang === 'zh' ? e._zh || e.description : e._en || e.description) || T.noDesc;
  const tint = (cat) => `--bg:var(--c-${cat in T.cats ? cat : 'other'})`;

  /** Text with the search terms wrapped in <mark>. */
  function lit(text, words) {
    if (!words.length) return [text];
    const re = new RegExp(`(${words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'ig');
    return text.split(re).map((part, i) => (i % 2 ? el('mark', { text: part }) : part));
  }

  function search(ignoreCat) {
    const words = terms();
    const list = all.filter((e) => (ignoreCat || !state.cat || e.category === state.cat) && words.every((w) => e._text.includes(w)));
    // Strictly by the chosen order (stars, high to low, by default), with or without a query.
    return list.sort({
      stars: (a, b) => b.stars - a.stars,
      active: (a, b) => (b.pushedAt || '').localeCompare(a.pushedAt || ''),
      new: (a, b) => (b.addedAt || '').localeCompare(a.addedAt || '') || b.stars - a.stars,
    }[state.sort]);
  }

  const command = (e, c, label) => el('button', { type: 'button', class: 'cmd', 'data-copy': c.cmd, title: `${T.via[c.via] ? T.via[c.via] + ': ' : ''}${c.cmd}`, 'aria-label': T.copyAria(e.name, c.cmd) },
    label && T.viaName[c.via] && el('i', { text: T.viaName[c.via] }), el('code', { text: c.cmd }), el('span', { text: T.copy }));

  function row(e, i, words) {
    // npx is the one command shown by default; the rest sit behind a toggle.
    const main = e._installs.find((c) => c.via === 'npx') || e._installs[0];
    const rest = e._installs.filter((c) => c !== main);
    const waysOpen = openWays.has(e.id), packOpen = openPacks.has(e.id);
    const get = main
      ? [command(e, main, waysOpen),
        waysOpen && rest.map((c) => command(e, c, true)),
        rest.length > 0 && el('button', { type: 'button', class: 'link', 'data-ways': e.id, 'aria-expanded': String(waysOpen), text: waysOpen ? T.lessWays : T.moreWays })]
      : el('a', { class: 'cmd cmd--link', href: e.url, target: '_blank', rel: 'noopener' }, el('code', { text: T.listOnly }), el('span', { text: T.open }));
    const inner = e._skills || [];
    const hits = words.length ? inner.filter((sk) => words.some((w) => sk.name.toLowerCase().includes(w))) : [];
    const pack = packOpen && inner.length > 0 && el('div', { class: 'pack' },
      el('p', { class: 'pack__note', text: T.packNote }),
      el('ul', {}, [...hits, ...inner.filter((sk) => !hits.includes(sk))].map((sk) => {
        const cmd = `npx skills add ${e.repo} --skill ${sk.name}`;
        return el('li', { class: 'sk' },
          el('a', { href: `https://github.com/${e.repo}/tree/HEAD/${sk.path}`, target: '_blank', rel: 'noopener' }, lit(sk.name, words)),
          el('button', { type: 'button', 'data-copy': cmd, title: cmd, 'aria-label': T.copyAria(sk.name, cmd) }, el('span', { text: T.copy })));
      })),
      e._packTotal > inner.length && el('p', { class: 'pack__more' }, el('a', { href: e.url, target: '_blank', rel: 'noopener', text: T.andMore(nf.format(e._packTotal - inner.length)) })));
    return el('li', { class: 'row' },
      el('div', { class: 'av', style: tint(e.category) }, face(e, 144)),
      el('div', {},
        el('h3', { class: 'n' }, el('a', { href: e.url, target: '_blank', rel: 'noopener' }, lit(e.name, words)), el('span', { class: 'o' }, lit(e._owner, words))),
        el('p', { class: 'd' }, lit(desc(e), words)),
        hits.length > 0 && el('p', { class: 'inc' }, `${T.includes} `, hits.slice(0, 6).map((sk, k) => [k ? ', ' : '', lit(sk.name, words)])),
        el('ul', { class: 'm' }, el('li', { class: 'tag', style: tint(e.category), text: T.cats[e.category] || e.category }), el('li', { text: T.kinds[e.kind] || e.kind }),
          inner.length > 0
            ? el('li', {}, el('button', { type: 'button', class: 'link', 'data-pack': e.id, 'aria-expanded': String(packOpen), text: (packOpen ? T.hideSkills : T.showSkills)(nf.format(e._packTotal)) }))
            : e.skillCount > 1 && el('li', { text: T.skills(nf.format(e.skillCount)) }),
          e.source === 'submitted' && el('li', { text: T.submitted }),
          e.language && el('li', { text: e.language }), e.license && el('li', { text: e.license }))),
      el('div', { class: 'get' }, el('p', { class: 's' }, '★ ' + nf.format(e.stars), el('small', { text: `#${i + 1}` })), get),
      pack);
  }

  function chrome() {
    document.documentElement.lang = T.htmlLang;
    document.title = T.title;
    for (const n of document.querySelectorAll('[data-i18n]')) n.textContent = T[n.dataset.i18n];
    for (const i of inputs) i.placeholder = T.placeholder;
    $('lang').textContent = T.switchTo;
    $('lang').setAttribute('aria-label', T.switchLabel);
    $('rules').textContent = T.rules(nf.format(minStars));
    $('updated').textContent = updatedAt ? T.updated(updatedAt) : '';
    $('totop').setAttribute('aria-label', T.toTop);
    $('totop').title = T.toTop;
    // The nav's white shapes live in a separate, filtered layer so they can melt into each other.
    const links = [...document.querySelectorAll('.meta__row a')];
    $('goo').replaceChildren(...links.map((l) => el('span', { text: l.textContent })));
  }

  function showError() {
    rows.replaceChildren(el('li', { class: 'none' }, el('strong', { text: T.errorTitle }),
      el('span', {}, T.errorA, el('a', { href: '', text: T.errorRetry }), T.errorB)));
  }

  // A small seeded generator, so the nebulae look the same on every visit.
  const seeded = (seed) => () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const cssVar = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  const fade = (hex, alpha) => `rgba(${[1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16)).join(', ')}, ${alpha})`;
  /** Run `draw(seconds)` every frame while `target` is on screen; once, if motion is unwelcome. */
  function animate(target, draw) {
    let on = false, id = 0, clock = 0, last = 0;
    const tick = (now) => { clock += Math.min(0.1, (now - last) / 1000); last = now; draw(clock); id = requestAnimationFrame(tick); };
    const set = (want) => {
      if (want === on) return;
      on = want;
      cancelAnimationFrame(id);
      if (on) { last = performance.now(); id = requestAnimationFrame(tick); }
    };
    draw(0);
    if (still) { addEventListener('resize', () => draw(0)); return; }
    let seen = false;
    new IntersectionObserver(([entry]) => { seen = entry.isIntersecting; set(seen && !document.hidden); }).observe(target);
    document.addEventListener('visibilitychange', () => set(seen && !document.hidden));
  }
  function fit(canvas) {
    const dpr = Math.min(devicePixelRatio || 1, 2), w = canvas.clientWidth, h = canvas.clientHeight;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr); }
    const g = canvas.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    return [g, w, h];
  }

  /**
   * Categories as a nebula: every skill is a speck in its category's colour,
   * gathered around the category's name; the whole field turns slowly.
   */
  let nebulaLabels = () => {};
  function categories() {
    const box = $('neb'), canvas = $('nebula'), labels = $('catlist'), rand = seeded(7);
    const gauss = () => Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(6.283 * rand());
    const ink = cssVar('--ink');
    const clusters = Object.keys(I18N.zh.cats).map((k) => {
      const inCat = all.filter((e) => e.category === k);
      return inCat.length && { k, n: inCat.length, color: cssVar(`--c-${k}`), spread: 0.62 + 0.38 * Math.sqrt(inCat.length / 150),
        dots: inCat.map((e) => ({ r: Math.min(2.3, Math.abs(gauss())), a: rand() * 6.283, w: (rand() < 0.5 ? -1 : 1) * (0.02 + rand() * 0.05), size: 1.4 + Math.max(0, Math.log10(e.stars) - 3) * 1.9, bright: rand() < 0.22 })) };
    }).filter(Boolean);
    let hover = -1;
    nebulaLabels = () => {
      labels.replaceChildren(...clusters.map((c, i) => el('button', { type: 'button', class: 'cat', 'data-cat': c.k, 'data-i': i }, T.cats[c.k], el('small', { text: nf.format(c.n) }))));
      clusters.forEach((c, i) => { c.node = labels.children[i]; });
    };
    nebulaLabels();
    const over = (ev) => { const b = ev.target.closest('.cat'); hover = b ? Number(b.dataset.i) : -1; };
    labels.addEventListener('pointerover', over);
    labels.addEventListener('pointerleave', () => { hover = -1; });
    labels.addEventListener('focusin', over);
    labels.addEventListener('focusout', () => { hover = -1; });
    let turn = 0, prev = 0;
    animate(box, (t) => {
      const [g, W, H] = fit(canvas), wide = W >= 760, n = clusters.length;
      if (hover < 0) turn += (t - prev) * (6.283 / 360); // one turn in six minutes; holds still while a name is hovered
      prev = t;
      const base = wide ? Math.min(W, H) * 0.15 : W * 0.15;
      clusters.forEach((c, i) => {
        let x, y;
        if (wide) {
          const ring = i % 2 ? 0.5 : 1, ang = (i / n) * 6.283 + turn - 1.57;
          x = W / 2 + Math.cos(ang) * Math.min(W * 0.37, 560) * ring;
          y = H / 2 + Math.sin(ang) * H * 0.3 * ring;
        } else {
          x = W * (i % 2 ? 0.66 : 0.34);
          y = ((i + 0.5) / n) * H;
        }
        c.node.style.transform = `translate(-50%, -50%) translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
        const dim = hover >= 0 && hover !== i;
        c.node.style.opacity = dim ? 0.35 : 1;
        // the cloud itself: a soft wash of the category's colour behind its specks
        const reach = base * c.spread * 2.3, cloud = g.createRadialGradient(x, y, 0, x, y, reach);
        cloud.addColorStop(0, fade(c.color, 1));
        cloud.addColorStop(0.5, fade(c.color, 0.35));
        cloud.addColorStop(1, fade(c.color, 0));
        g.globalAlpha = dim ? 0.12 : hover === i ? 0.75 : 0.5;
        g.fillStyle = cloud;
        g.beginPath();
        g.arc(x, y, reach, 0, 6.283);
        g.fill();
        for (const d of c.dots) {
          const ang = d.a + (still ? 0 : t * d.w), rr = d.r * base * c.spread;
          g.globalAlpha = (dim ? 0.18 : 1) * (d.bright ? 0.85 : 0.9);
          g.fillStyle = d.bright ? ink : c.color;
          g.beginPath();
          g.arc(x + Math.cos(ang) * rr, y + Math.sin(ang) * rr * 0.82, d.bright ? d.size * 0.55 : d.size, 0, 6.283);
          g.fill();
        }
      });
      g.globalAlpha = 1;
    });
  }

  function render() {
    chrome();
    if (failed) return showError();
    const words = terms(), list = search(false), base = search(true);
    const count = {};
    for (const e of base) count[e.category] = (count[e.category] || 0) + 1;
    for (const i of inputs) if (document.activeElement !== i) i.value = state.q;
    $('hint').textContent = state.q ? T.heroHint(list.length) : T.heroIdle(nf.format(all.length), nf.format(minStars), updatedAt);
    $('count').textContent = state.q || state.cat ? T.matched(list.length, all.length) : T.total(all.length);
    $('clear').hidden = !state.q;
    $('chips').replaceChildren(...[['', T.all, base.length], ...Object.entries(T.cats).map(([k, v]) => [k, v, count[k] || 0])]
      .map(([k, v, c]) => el('button', { type: 'button', class: 'chip', 'aria-pressed': String(state.cat === k), 'data-cat': k, style: k ? tint(k) : null, disabled: !c && state.cat !== k }, v, el('sup', { text: c }))));
    rows.replaceChildren(...list.slice(0, shown).map((e, i) => row(e, i, words)));
    if (!list.length) rows.replaceChildren(el('li', { class: 'none' }, el('strong', { text: T.emptyTitle(state.q) }), el('span', { text: T.emptyHint })));
    $('more').hidden = list.length <= shown;
    const p = new URLSearchParams();
    if (state.q) p.set('q', state.q);
    if (state.cat) p.set('cat', state.cat);
    if (state.sort !== 'stars') p.set('sort', state.sort);
    if (explicit) p.set('lang', lang);
    history.replaceState(null, '', (p.toString() ? `?${p}` : location.pathname) + location.hash);
  }

  function update(patch) {
    Object.assign(state, patch);
    shown = PAGE;
    render();
  }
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
    const label = btn.querySelector('span');
    label.textContent = T.copied;
    btn.dataset.done = '';
    setTimeout(() => { label.textContent = T.copy; delete btn.dataset.done; }, 1600);
    const toast = $('toast');
    toast.replaceChildren(T.toast, el('code', { text: text }));
    toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toast.hidden = true; }, 2200);
  }

  let typing;
  for (const input of inputs) {
    input.addEventListener('input', () => {
      clearTimeout(typing);
      typing = setTimeout(() => update({ q: input.value.trim() }), 100);
    });
    input.addEventListener('keydown', (ev) => { if (ev.key === 'Escape' && input.value) { input.value = ''; update({ q: '' }); } });
  }
  $('find').addEventListener('submit', (ev) => { ev.preventDefault(); clearTimeout(typing); update({ q: $('q').value.trim() }); toDirectory(); });
  $('find2').addEventListener('submit', (ev) => { ev.preventDefault(); clearTimeout(typing); update({ q: $('q2').value.trim() }); });
  $('clear').addEventListener('click', () => { for (const i of inputs) i.value = ''; update({ q: '' }); $('q2').focus(); });
  $('chips').addEventListener('click', (ev) => { const b = ev.target.closest('button'); if (b) update({ cat: b.dataset.cat }); });
  $('catlist').addEventListener('click', (ev) => { const b = ev.target.closest('button'); if (b) { update({ cat: b.dataset.cat }); toDirectory(); } });
  $('scatter').addEventListener('click', (ev) => {
    const t = ev.target.closest('[data-q]');
    if (t) { update({ q: t.dataset.q, cat: '' }); toDirectory(); }
  });
  // Hovering a nav item pulls its shape away from its neighbours.
  const lift = (ev) => {
    const links = [...document.querySelectorAll('.meta__row a')], at = links.indexOf(ev.target.closest('a'));
    const on = ev.type === 'pointerover' || ev.type === 'focusin';
    links.forEach((l, i) => { l.classList.toggle('on', on && i === at); $('goo').children[i]?.classList.toggle('on', on && i === at); });
  };
  for (const type of ['pointerover', 'pointerout', 'focusin', 'focusout']) $('meta').addEventListener(type, lift);
  $('sort').addEventListener('change', (ev) => update({ sort: ev.target.value }));
  $('more').addEventListener('click', () => { shown += PAGE; render(); });
  $('lang').addEventListener('click', () => {
    lang = lang === 'zh' ? 'en' : 'zh';
    T = I18N[lang];
    explicit = true;
    try { localStorage.setItem('skilldex-lang', lang); } catch { /* private mode */ }
    if (!failed) nebulaLabels();
    render();
  });
  rows.addEventListener('click', (ev) => {
    const b = ev.target.closest('button');
    if (!b) return;
    if (b.dataset.copy) return copy(b);
    const [set, id] = b.dataset.pack ? [openPacks, b.dataset.pack] : b.dataset.ways ? [openWays, b.dataset.ways] : [];
    if (!set) return;
    set.has(id) ? set.delete(id) : set.add(id);
    const y = b.getBoundingClientRect().top;
    render();
    // Keep the toggle under the pointer after the row grows or shrinks.
    const again = rows.querySelector(`[data-${b.dataset.pack ? 'pack' : 'ways'}="${CSS.escape(id)}"]`);
    if (again) { scrollBy(0, again.getBoundingClientRect().top - y); again.focus({ preventScroll: true }); }
  });
  addEventListener('keydown', (ev) => {
    if (ev.key !== '/' || /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName)) return;
    ev.preventDefault();
    const input = scrollY > $('hero').offsetHeight * 0.6 ? $('q2') : $('q');
    input.focus();
    input.select();
  });

  /**
   * Hero: the makers of the most starred skills orbit the sentence like a slow
   * nebula, inner rings a little faster than outer ones, with dust between.
   */
  function scatter() {
    const hero = $('hero'), box = $('scatter'), canvas = $('dust'), text = hero.querySelector('.hero__in'), sun = $('find');
    const seen = new Set(), picks = [], rand = seeded(11);
    for (const e of [...all].sort((a, b) => b.stars - a.stars)) {
      if (!e.avatar || seen.has(e._owner)) continue;
      seen.add(e._owner);
      picks.push(e);
      if (picks.length === SLOTS.length) break;
    }
    const tiles = picks.map((e, i) => {
      const [x, y, size, depth, o] = SLOTS[i], dx = (x - 50) / 50, dy = (y - 50) / 50;
      const r = Math.max(0.7, Math.hypot(dx, dy));
      const node = el('button', { type: 'button', class: 'tile', tabindex: '-1', title: e.repo, 'data-q': e.name, style: tint(e.category) }, face(e, 240));
      return { node, r, a: Math.atan2(dy, dx), w: 0.034 / Math.pow(r, 1.5), size: 62 + 50 * (o > 0.85 ? size / 118 : 0.4), born: 0.15 + i * 0.045 };
    });
    box.append(...tiles.map((t) => t.node));
    const ink = cssVar('--ink');
    const palette = ['--c-dev', '--c-design', '--c-automation', '--c-data', '--c-docs', '--c-writing', '--ink'].map(cssVar);
    const dust = Array.from({ length: 260 }, (_, i) => {
      const r = 0.2 + Math.pow(rand(), 0.8) * 1.15; // two loose spiral arms
      return { r, a: (i % 2) * 3.1416 + r * 2.6 + (rand() - 0.5) * 1.5, w: 0.034 / Math.pow(Math.max(r, 0.35), 1.5), size: 0.6 + rand() * 1.9, color: palette[Math.floor(rand() * palette.length)], o: 0.25 + rand() * 0.5 };
    });
    // The orbits are circles seen at a tilt: the lower half of each ellipse is the
    // near side, the upper half the far side. An avatar coming round from the back
    // starts small, faint and soft, grows sharp and full-size as it passes in
    // front, then recedes and dims again. It never vanishes: the far side stays
    // visible, just quieter.
    const near = (ang) => (Math.sin(ang) + 1) / 2; // 0 at the far point, 1 at the nearest
    const ease = (v, from, to) => { const k = Math.max(0, Math.min(1, (v - from) / (to - from))); return k * k * (3 - 2 * k); };
    animate(hero, (t) => {
      const [g, W, H] = fit(canvas), scale = Math.max(0.55, Math.min(1, W / 1280));
      const hr = hero.getBoundingClientRect(), tr = text.getBoundingClientRect(), sr = sun.getBoundingClientRect();
      // Everything revolves around the search box, the way planets go round a star.
      const cx = sr.left - hr.left + sr.width / 2, cy = sr.top - hr.top + sr.height / 2;
      const RY = H * 0.37; // the orbits are tilted well over, so their near side stays on screen
      const box0 = { l: tr.left - hr.left - 24, r: tr.right - hr.left + 24, t: tr.top - hr.top - 20, b: tr.bottom - hr.top + 12 };
      // How far a point sits outside the sentence and search, 0 (inside) to 1.
      const clear = (x, y, half) => Math.max(0, Math.min(1, (Math.max(box0.l - x, x - box0.r, box0.t - y, y - box0.b) - half) / 40 + 1));
      // the orbits themselves: faint at the back, a little stronger in front
      g.strokeStyle = ink;
      g.lineWidth = 1;
      for (const r of [0.62, 0.82, 1.04, 1.28]) {
        for (const [from, to, alpha] of [[3.1416, 6.2832, 0.05], [0, 3.1416, 0.1]]) {
          g.globalAlpha = alpha;
          g.beginPath();
          g.ellipse(cx, cy, r * W * 0.5, r * RY, 0, from, to);
          g.stroke();
        }
      }
      for (const d of dust) {
        const ang = d.a + t * d.w, x = cx + Math.cos(ang) * d.r * W * 0.5, y = cy + Math.sin(ang) * d.r * RY, z = near(ang);
        g.globalAlpha = d.o * (0.4 + 0.6 * z) * (0.25 + 0.75 * clear(x, y, 0));
        g.fillStyle = d.color;
        g.beginPath();
        g.arc(x, y, d.size * (0.5 + 0.8 * z), 0, 6.283);
        g.fill();
      }
      g.globalAlpha = 1;
      for (const [i, tile] of tiles.entries()) {
        if (W < 700 && i % 2) { tile.node.style.opacity = 0; tile.node.style.pointerEvents = 'none'; continue; } // a narrow screen has room for half of them
        const ang = tile.a + t * tile.w, z = near(ang), s = Math.round(tile.size * scale);
        const x = cx + Math.cos(ang) * tile.r * W * 0.5, y = cy + Math.sin(ang) * tile.r * RY;
        const k = still ? 1 : Math.max(0, Math.min(1, (t - tile.born) / 0.9)), grow = 1 - Math.pow(1 - k, 3); // arrival, once
        const size = 0.55 + 0.45 * z, shown = 0.34 + 0.66 * ease(z, 0, 0.75), soft = (1 - ease(z, 0, 0.6)) * 1.6;
        const opacity = grow * shown * (0.5 + 0.5 * clear(x, y, s * size * 0.5 + 40)); // dimmer, not gone, where it passes behind the sentence
        tile.node.style.width = tile.node.style.height = `${s}px`;
        tile.node.style.opacity = opacity.toFixed(3);
        tile.node.style.zIndex = Math.round(z * 100);
        tile.node.style.filter = soft > 0.15 ? `blur(${soft.toFixed(1)}px)` : '';
        tile.node.style.pointerEvents = opacity < 0.15 ? 'none' : '';
        tile.node.style.transform = `translate(${(x - s / 2).toFixed(1)}px, ${(y - s / 2).toFixed(1)}px) scale(${((0.6 + 0.4 * grow) * size).toFixed(3)})`;
      }
    });
  }

  // A way back up: shown once the first screen is behind you.
  const totop = $('totop');
  totop.addEventListener('click', () => { scrollTo({ top: 0, behavior: still ? 'auto' : 'smooth' }); $('q').focus({ preventScroll: true }); });
  addEventListener('scroll', () => { totop.hidden = scrollY < innerHeight * 0.9; }, { passive: true });

  async function load() {
    chrome();
    rows.replaceChildren(...Array.from({ length: 4 }, () => el('li', { class: 'skel' })));
    try {
      const [skills, config, words, meta] = await Promise.all([
        fetch('data/skills.json', { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : Promise.reject(new Error(r.status)))),
        fetch('config.json', { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : {})).catch(() => ({})),
        // translated descriptions; the page still works without them
        fetch('data/descriptions.json', { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : {})).catch(() => ({})),
        fetch('data/meta.json', { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : {})).catch(() => ({})),
      ]);
      // when the collector last ran; older data falls back to the newest entry's date
      updatedAt = meta.updatedAt || skills.reduce((d, e) => ((e.addedAt || '') > d ? e.addedAt : d), '');
      minStars = config.minStars || 0;
      all = skills.map((e) => ({
        ...e, _zh: words[e.id]?.zh || e.descriptionZh || '', _en: words[e.id]?.en || '', _owner: e.repo.split('/')[0], _installs: e.installs || (e.install ? [{ via: '', cmd: e.install }] : []),
        // Searchable in either language, whichever one is on screen.
        _text: [e.repo, e.name, e.path, e.description, e.descriptionZh, words[e.id]?.zh, words[e.id]?.en, I18N.zh.cats[e.category], I18N.en.cats[e.category], I18N.zh.kinds[e.kind], I18N.en.kinds[e.kind],
          e.language, (e.installs || []).map((i) => i.cmd).join(' '), (e.topics || []).join(' ')].filter(Boolean).join(' ').toLowerCase(),
      }));
      scatter();
      categories();
      render();
      if (location.hash === '#directory' || state.q || state.cat) toDirectory();
      // The skills inside each pack arrive separately so the list shows up fast.
      fetch('data/packs.json', { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : {})).then((packs) => {
        for (const e of all) {
          const pack = !e.path && packs[e.repo];
          if (!pack || !pack.skills.length) continue;
          const seen = new Set();
          e._skills = pack.skills.map((p) => ({ name: p.split('/').pop(), path: p })).filter((sk) => !seen.has(sk.name) && seen.add(sk.name));
          e._packTotal = pack.total;
          e._text += ' ' + e._skills.map((sk) => sk.name.toLowerCase()).join(' ');
        }
        render();
      }).catch(() => {});
    } catch (err) {
      console.error(err);
      failed = true;
      showError();
    }
  }
  load();
})();
