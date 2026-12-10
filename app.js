// Skilldex: loads data/skills.json and renders the index.
(() => {
  const PAGE = 80;
  const CATS = { dev: '开发工程', design: '设计前端', automation: '自动化', data: '数据研究', writing: '写作营销', docs: '文档知识', security: '安全', collection: '合集清单', other: '其他' };
  // How a command installs: short tag, and what it means.
  const VIA = { npx: ['npx', '通用，适用于各种 agent'], claude: ['claude', 'Claude Code 插件市场'], git: ['git', '直接克隆到 skills 目录'], author: ['作者', '作者提供的命令'] };
  const KINDS = { skill: '单个 skill', collection: '技能集', list: '清单' };
  // Topics too generic to be useful as suggested keywords.
  const DULL = /^(python|typescript|javascript|rust|golang|go|developer-tools|productivity|automation|ai|llm|agents?|skills?|claude|codex|cursor|gemini|openai|anthropic|awesome|mcp|opencode|openclaw|antigravity|copilot|.*(skills?|agents?|claude|code|codex|cli|ai|list|plugin|plugins)$|ai-.*|agentic.*)$/;
  const $ = (id) => document.getElementById(id);
  const nf = new Intl.NumberFormat('en-US');
  const rows = $('rows'), input = $('q');
  let all = [], shown = PAGE;

  const host = location.hostname, first = location.pathname.split('/').filter(Boolean)[0];
  const repo = host.endsWith('.github.io') && first ? `${host.split('.')[0]}/${first}` : document.documentElement.dataset.repo;
  $('repo').href = `https://github.com/${repo}`;
  $('submit').href = `https://github.com/${repo}/issues/new?template=submit-skill.yml`;

  // Search, category and sort live in the URL so a view can be shared.
  const params = new URLSearchParams(location.search);
  const state = { q: params.get('q') || '', cat: params.get('cat') || '', sort: params.get('sort') || 'stars' };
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
    // With a query, a hit in the name outranks a hit in the description.
    const hit = (e) => (words.length && words.every((w) => e._name.includes(w)) ? 1 : 0);
    return list.sort((a, b) => hit(b) - hit(a) || by(a, b));
  }

  function row(e, i, words) {
    const get = e._installs.length
      ? e._installs.map((i) => el('button', { type: 'button', class: 'cmd', 'data-copy': i.cmd, title: `${VIA[i.via] ? VIA[i.via][1] + '：' : ''}${i.cmd}`, 'aria-label': `复制 ${e.name} 的安装命令：${i.cmd}` },
          VIA[i.via] && el('i', { text: VIA[i.via][0] }), el('code', { text: i.cmd }), el('span', { text: '复制' })))
      : el('a', { class: 'cmd cmd--link', href: e.url, target: '_blank', rel: 'noopener' }, el('code', { text: '清单类仓库，无需安装' }), el('span', { text: '打开' }));
    return el('li', { class: 'row' },
      el('span', { class: 'k', text: String(i + 1).padStart(3, '0') }),
      el('div', {},
        el('h2', { class: 'n' }, el('a', { href: e.url, target: '_blank', rel: 'noopener' }, lit(e.name, words)), el('small', {}, lit(e._owner, words))),
        el('p', { class: 'd' }, lit(e._desc, words)),
        el('ul', { class: 'm' }, el('li', { text: CATS[e.category] || e.category }), el('li', { text: KINDS[e.kind] || e.kind }),
          e.skillCount > 1 && el('li', { text: `${nf.format(e.skillCount)} 个 skill` }), e.source === 'submitted' && el('li', { text: '作者提交' }),
          e.language && el('li', { text: e.language }), e.license && el('li', { text: e.license }))),
      el('div', { class: 'get' }, el('span', { class: 's', text: '★ ' + nf.format(e.stars) }), el('div', { class: 'cmds' }, get)));
  }

  function render() {
    const words = terms(), list = search(false), base = search(true);
    const count = {};
    for (const e of base) count[e.category] = (count[e.category] || 0) + 1;
    $('big').textContent = nf.format(list.length);
    $('count').textContent = state.q || state.cat ? `匹配 ${list.length} / 共 ${all.length}` : `共 ${all.length} 个`;
    $('clear').hidden = !state.q;
    $('hint').hidden = Boolean(state.q);
    $('cats').replaceChildren(...[['', '全部', base.length], ...Object.entries(CATS).map(([k, v]) => [k, v, count[k] || 0])]
      .map(([k, v, c]) => el('button', { type: 'button', 'aria-pressed': String(state.cat === k), 'data-cat': k, disabled: !c && state.cat !== k }, v, el('sup', { text: c }))));
    rows.replaceChildren(...list.slice(0, shown).map((e, i) => row(e, i, words)));
    if (!list.length) {
      rows.replaceChildren(el('li', { class: 'none' }, el('strong', { text: `没有找到“${state.q}”` }),
        el('span', { text: '换个关键词试试，英文关键词通常命中更多；也可以把它提交进来。' })));
    }
    $('more').hidden = list.length <= shown;
    const p = new URLSearchParams();
    if (state.q) p.set('q', state.q);
    if (state.cat) p.set('cat', state.cat);
    if (state.sort !== 'stars') p.set('sort', state.sort);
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
    label.textContent = '已复制';
    btn.dataset.done = '';
    setTimeout(() => { label.textContent = '复制'; delete btn.dataset.done; }, 1600);
    const toast = $('toast');
    toast.replaceChildren('已复制到剪贴板', el('code', { text: text }));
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
  rows.addEventListener('click', (ev) => { const b = ev.target.closest('[data-copy]'); if (b) copy(b); });
  addEventListener('keydown', (ev) => {
    if (ev.key === '/' && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.tagName)) { ev.preventDefault(); input.focus(); input.select(); }
    if (ev.key === 'Escape' && document.activeElement === input && input.value) { input.value = ''; update({ q: '' }); }
  });

  async function load() {
    rows.replaceChildren(...Array.from({ length: 6 }, () => el('li', { class: 'skel' })));
    try {
      const [skills, config] = await Promise.all([
        fetch('data/skills.json', { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : Promise.reject(new Error(r.status)))),
        fetch('config.json', { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : {})).catch(() => ({})),
      ]);
      $('min').textContent = nf.format(config.minStars || 0);
      const topics = {};
      all = skills.map((e) => {
        for (const t of e.topics || []) if (!DULL.test(t)) topics[t] = (topics[t] || 0) + 1;
        const owner = e.repo.split('/')[0];
        return {
          ...e, _owner: owner, _installs: e.installs || (e.install ? [{ via: '', cmd: e.install }] : []), _name: `${e.name} ${owner}`.toLowerCase(), _desc: e.descriptionZh || e.description || '作者没有填写说明。',
          _text: [e.repo, e.name, e.path, e.description, e.descriptionZh, CATS[e.category], KINDS[e.kind], e.language, (e.installs || []).map((i) => i.cmd).join(' '), (e.topics || []).join(' ')]
            .filter(Boolean).join(' ').toLowerCase(),
        };
      });
      $('hot').replaceChildren('热门', ...Object.entries(topics).sort((a, b) => b[1] - a[1]).slice(0, 8)
        .map(([t]) => el('button', { type: 'button', 'data-q': t, text: t })));
      render();
    } catch (err) {
      console.error(err);
      rows.replaceChildren(el('li', { class: 'none' }, el('strong', { text: '数据没有加载出来' }),
        el('span', {}, '可能是网络问题，', el('a', { href: '', text: '刷新重试' }), '，或直接查看仓库里的 data/skills.json。')));
    }
  }
  load();
})();
