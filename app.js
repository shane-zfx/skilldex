// Skilldex: loads data/skills.json and renders the index, in Chinese or English.
(() => {
  const PAGE = 80;
  const I18N = {
    zh: {
      htmlLang: 'zh-CN', title: 'Skilldex：高 star 的 agent skill 索引', switchTo: 'EN', switchLabel: 'Switch to English',
      lede: (n, min) => `GitHub 上 ★ ${min} 以上的 agent skill，共 ${n} 个，每周更新。找到要用的，点一下命令就复制。`,
      footnote: 'star 数为每周采集时的数值，数据来自 GitHub 公开接口。',
      searchLabel: '关键词搜索', placeholder: '找一个 skill', clear: '清除', hot: '试试', catsLabel: '分类',
      submit: '提交你的 skill', sort: '排序', sortStars: 'star 最多', sortActive: '最近活跃', sortNew: '最新收录', more: '再显示 80 个',
      all: '全部', total: (n) => `全部 ${n} 个`, matched: (n, all) => `${all} 个里匹配 ${n} 个`,
      copy: '复制', copied: '已复制', toast: '已复制到剪贴板', copyAria: (name, cmd) => `复制 ${name} 的安装命令：${cmd}`,
      listOnly: '清单类仓库，无需安装', open: '打开', noDesc: '作者没有填写说明。', skills: (n) => `${n} 个 skill`, submitted: '作者提交',
      emptyTitle: (q) => (q ? `没有找到“${q}”` : '这个分类下还没有内容'), emptyHint: '换个关键词试试，英文关键词通常命中更多；也可以把它提交进来。',
      errorTitle: '数据没有加载出来', errorA: '可能是网络问题，', errorRetry: '刷新重试', errorB: '，或直接查看仓库里的 data/skills.json。',
      cats: { dev: '开发工程', design: '设计前端', automation: '自动化', data: '数据研究', writing: '写作营销', docs: '文档知识', security: '安全', collection: '合集清单', other: '其他' },
      kinds: { skill: '单个 skill', collection: '技能集', list: '清单' },
      via: { npx: '通用，适用于各种 agent', claude: 'Claude Code 插件市场', git: '直接克隆到 skills 目录', author: '作者提供的命令' }, viaName: { npx: 'npx', claude: 'Claude Code', git: 'git', author: '作者' },
    },
    en: {
      htmlLang: 'en', title: 'Skilldex: an index of highly starred agent skills', switchTo: '中文', switchLabel: '切换到中文',
      lede: (n, min) => `${n} agent skills on GitHub with ★ ${min} or more, updated weekly. Find the one you need and click its command to copy it.`,
      footnote: 'Star counts are as of the last weekly update, from the public GitHub API.',
      searchLabel: 'Keyword search', placeholder: 'Find a skill', clear: 'Clear', hot: 'Try', catsLabel: 'Categories',
      submit: 'Submit your skill', sort: 'Sort', sortStars: 'Most stars', sortActive: 'Recently active', sortNew: 'Newly added', more: 'Show 80 more',
      all: 'All', total: (n) => `All ${n}`, matched: (n, all) => `${n} of ${all} match`,
      copy: 'Copy', copied: 'Copied', toast: 'Copied to clipboard', copyAria: (name, cmd) => `Copy the install command for ${name}: ${cmd}`,
      listOnly: 'A list, nothing to install', open: 'Open', noDesc: 'No description provided.', skills: (n) => `${n} skills`, submitted: 'Author submitted',
      emptyTitle: (q) => (q ? `Nothing found for “${q}”` : 'Nothing in this category yet'), emptyHint: 'Try another keyword, or submit the skill you were looking for.',
      errorTitle: 'The data did not load', errorA: 'This may be a network problem. ', errorRetry: 'Reload', errorB: ', or read data/skills.json in the repository.',
      cats: { dev: 'Engineering', design: 'Design & frontend', automation: 'Automation', data: 'Data & research', writing: 'Writing & marketing', docs: 'Docs & knowledge', security: 'Security', collection: 'Collections', other: 'Other' },
      kinds: { skill: 'Single skill', collection: 'Skill pack', list: 'List' },
      via: { npx: 'Universal, works with any agent', claude: 'Claude Code plugin marketplace', git: 'Clone into the skills folder', author: 'Command provided by the author' }, viaName: { npx: 'npx', claude: 'Claude Code', git: 'git', author: 'Author' },
    },
  };
  // Topics too generic to be useful as suggested keywords.
  const DULL = /^(python|typescript|javascript|rust|golang|go|developer-tools|productivity|automation|ai|llm|agents?|skills?|claude|codex|cursor|gemini|openai|anthropic|awesome|mcp|opencode|openclaw|antigravity|copilot|.*(skills?|agents?|claude|code|codex|cli|ai|list|plugin|plugins)$|ai-.*|agentic.*)$/;
  const $ = (id) => document.getElementById(id);
  const nf = new Intl.NumberFormat('en-US');
  const rows = $('rows'), input = $('q');
  let all = [], shown = PAGE, hot = [], failed = false, minStars = 0;

  const host = location.hostname, first = location.pathname.split('/').filter(Boolean)[0];
  const repo = host.endsWith('.github.io') && first ? `${host.split('.')[0]}/${first}` : document.documentElement.dataset.repo;
  $('repo').href = `https://github.com/${repo}`;
  $('submit').href = `https://github.com/${repo}/issues/new?template=submit-skill.yml`;

  // Search, category, sort and language live in the URL so a view can be shared.
  const params = new URLSearchParams(location.search);
  const state = { q: params.get('q') || '', cat: params.get('cat') || '', sort: params.get('sort') || 'stars' };
  const stored = (() => { try { return localStorage.getItem('skilldex-lang'); } catch { return null; } })();
  const auto = /^zh\b/i.test(navigator.language || '') ? 'zh' : 'en';
  let lang = [params.get('lang'), stored, auto].find((l) => l === 'zh' || l === 'en');
  let explicit = Boolean(params.get('lang'));
  let T = I18N[lang];
  input.value = state.q;
  $('sort').value = state.sort;
  if (!$('sort').value) $('sort').value = state.sort = 'stars';

  function el(tag, attrs = {}, ...kids) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v == null || v === false) continue;
      if (k === 'text') n.textContent = v; else if (k === 'class') n.className = v; else n.setAttribute(k, v === true ? '' : v);
    }
    for (const c of kids.flat()) if (c) n.append(c);
    return n;
  }

  const terms = () => state.q.toLowerCase().split(/\s+/).filter(Boolean);
  // Each language shows its own description first and falls back to the other.
  const desc = (e) => (lang === 'zh' ? e.descriptionZh || e.description : e.description || e.descriptionZh) || T.noDesc;

  /** Text with the search terms wrapped in <mark>. */
  function lit(text, words) {
    if (!words.length) return [text];
    const re = new RegExp(`(${words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'ig');
    return text.split(re).map((part, i) => (i % 2 ? el('mark', { text: part }) : part));
  }

  function search(ignoreCat) {
    const words = terms();
    const list = all.filter((e) => (ignoreCat || !state.cat || e.category === state.cat) && words.every((w) => e._text.includes(w)));
    const by = {
      stars: (a, b) => b.stars - a.stars,
      active: (a, b) => (b.pushedAt || '').localeCompare(a.pushedAt || ''),
      new: (a, b) => (b.addedAt || '').localeCompare(a.addedAt || '') || b.stars - a.stars,
    }[state.sort];
    // Strictly by the chosen order (stars, high to low, by default), with or without a query.
    return list.sort(by);
  }

  function row(e, i, words) {
    const get = e._installs.length
      ? e._installs.map((i) => el('button', { type: 'button', class: 'cmd', 'data-copy': i.cmd, title: `${T.via[i.via] ? T.via[i.via] + ': ' : ''}${i.cmd}`, 'aria-label': T.copyAria(e.name, i.cmd) },
          T.viaName[i.via] && el('i', { text: T.viaName[i.via] }), el('code', { text: i.cmd }), el('span', { text: T.copy })))
      : el('a', { class: 'cmd cmd--link', href: e.url, target: '_blank', rel: 'noopener' }, el('code', { text: T.listOnly }), el('span', { text: T.open }));
    return el('li', { class: 'row' },
      el('div', { class: 'head' },
        el('span', { class: 'k', text: String(i + 1) }),
        el('h2', { class: 'n' }, el('a', { href: e.url, target: '_blank', rel: 'noopener' }, lit(e.name, words))),
        el('span', { class: 'o' }, lit(e._owner, words)),
        el('span', { class: 'lead', 'aria-hidden': 'true' }),
        el('span', { class: 's', text: '★ ' + nf.format(e.stars) })),
      el('div', { class: 'body' },
        el('p', { class: 'd' }, lit(desc(e), words)),
        el('ul', { class: 'm' }, el('li', { text: T.cats[e.category] || e.category }), el('li', { text: T.kinds[e.kind] || e.kind }),
          e.skillCount > 1 && el('li', { text: T.skills(nf.format(e.skillCount)) }), e.source === 'submitted' && el('li', { text: T.submitted }),
          e.language && el('li', { text: e.language }), e.license && el('li', { text: e.license })),
        el('div', { class: 'cmds' }, get)));
  }

  function chrome() {
    document.documentElement.lang = T.htmlLang;
    document.title = T.title;
    for (const n of document.querySelectorAll('[data-i18n]')) n.textContent = T[n.dataset.i18n];
    if (all.length) $('lede').textContent = T.lede(nf.format(all.length), nf.format(minStars));
    input.placeholder = T.placeholder;
    $('lang').textContent = T.switchTo;
    $('lang').setAttribute('aria-label', T.switchLabel);
    $('hot').setAttribute('aria-label', T.hot);
    $('cats').setAttribute('aria-label', T.catsLabel);
    $('hot').replaceChildren(...(hot.length ? [T.hot, ...hot.map((t) => el('button', { type: 'button', 'data-q': t, text: t }))] : []));
  }

  function showError() {
    rows.replaceChildren(el('li', { class: 'none' }, el('strong', { text: T.errorTitle }),
      el('span', {}, T.errorA, el('a', { href: '', text: T.errorRetry }), T.errorB)));
  }

  function render() {
    chrome();
    if (failed) return showError();
    const words = terms(), list = search(false), base = search(true);
    const count = {};
    for (const e of base) count[e.category] = (count[e.category] || 0) + 1;
    $('lede').textContent = T.lede(nf.format(all.length), nf.format(minStars));
    $('count').textContent = state.q || state.cat ? T.matched(list.length, all.length) : T.total(all.length);
    $('clear').hidden = !state.q;
    $('hint').hidden = Boolean(state.q);
    $('cats').replaceChildren(...[['', T.all, base.length], ...Object.entries(T.cats).map(([k, v]) => [k, v, count[k] || 0])]
      .map(([k, v, c]) => el('button', { type: 'button', 'aria-pressed': String(state.cat === k), 'data-cat': k, disabled: !c && state.cat !== k }, v, el('sup', { text: c }))));
    rows.replaceChildren(...list.slice(0, shown).map((e, i) => row(e, i, words)));
    if (!list.length) rows.replaceChildren(el('li', { class: 'none' }, el('strong', { text: T.emptyTitle(state.q) }), el('span', { text: T.emptyHint })));
    $('more').hidden = list.length <= shown;
    const p = new URLSearchParams();
    if (state.q) p.set('q', state.q);
    if (state.cat) p.set('cat', state.cat);
    if (state.sort !== 'stars') p.set('sort', state.sort);
    if (explicit) p.set('lang', lang);
    history.replaceState(null, '', p.toString() ? `?${p}` : location.pathname);
  }

  function update(patch) {
    Object.assign(state, patch);
    shown = PAGE;
    render();
  }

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
  input.addEventListener('input', () => {
    clearTimeout(typing);
    typing = setTimeout(() => update({ q: input.value.trim() }), 100);
  });
  $('find').addEventListener('submit', (ev) => { ev.preventDefault(); update({ q: input.value.trim() }); });
  $('clear').addEventListener('click', () => { input.value = ''; update({ q: '' }); input.focus(); });
  $('hot').addEventListener('click', (ev) => {
    const b = ev.target.closest('button');
    if (b) { input.value = b.dataset.q; update({ q: b.dataset.q }); }
  });
  $('cats').addEventListener('click', (ev) => { const b = ev.target.closest('button'); if (b) update({ cat: b.dataset.cat }); });
  $('sort').addEventListener('change', (ev) => update({ sort: ev.target.value }));
  $('more').addEventListener('click', () => { shown += PAGE; render(); });
  $('lang').addEventListener('click', () => {
    lang = lang === 'zh' ? 'en' : 'zh';
    T = I18N[lang];
    explicit = true;
    try { localStorage.setItem('skilldex-lang', lang); } catch { /* private mode */ }
    render();
  });
  rows.addEventListener('click', (ev) => { const b = ev.target.closest('[data-copy]'); if (b) copy(b); });
  addEventListener('keydown', (ev) => {
    if (ev.key === '/' && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName)) { ev.preventDefault(); input.focus(); input.select(); }
    if (ev.key === 'Escape' && document.activeElement === input && input.value) { input.value = ''; update({ q: '' }); }
  });

  // The search shrinks once it sticks to the top, so the list keeps the screen.
  new IntersectionObserver(([entry]) => $('finder').classList.toggle('stuck', !entry.isIntersecting && entry.boundingClientRect.top < 0))
    .observe($('sentinel'));

  async function load() {
    chrome();
    rows.replaceChildren(...Array.from({ length: 4 }, () => el('li', { class: 'skel' })));
    try {
      const [skills, config] = await Promise.all([
        fetch('data/skills.json', { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : Promise.reject(new Error(r.status)))),
        fetch('config.json', { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : {})).catch(() => ({})),
      ]);
      minStars = config.minStars || 0;
      const topics = {};
      all = skills.map((e) => {
        for (const t of e.topics || []) if (!DULL.test(t)) topics[t] = (topics[t] || 0) + 1;
        const owner = e.repo.split('/')[0];
        return {
          ...e, _owner: owner, _installs: e.installs || (e.install ? [{ via: '', cmd: e.install }] : []),
          // Searchable in either language, whichever one is on screen.
          _text: [e.repo, e.name, e.path, e.description, e.descriptionZh, I18N.zh.cats[e.category], I18N.en.cats[e.category], I18N.zh.kinds[e.kind], I18N.en.kinds[e.kind],
            e.language, (e.installs || []).map((i) => i.cmd).join(' '), (e.topics || []).join(' ')].filter(Boolean).join(' ').toLowerCase(),
        };
      });
      hot = Object.entries(topics).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([t]) => t);
      render();
    } catch (err) {
      console.error(err);
      failed = true;
      showError();
    }
  }
  load();
})();
