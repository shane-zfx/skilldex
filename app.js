// SKILL 宇宙: loads data/skills.json and renders the catalogue.
(() => {
  const PAGE = 60;
  const BASE = document.documentElement.dataset.base || '';
  const CATEGORIES = [
    ['', '全部'],
    ['dev', '开发工程'],
    ['design', '设计与前端'],
    ['automation', '自动化与工具'],
    ['data', '数据与研究'],
    ['writing', '写作与营销'],
    ['docs', '文档与知识'],
    ['security', '安全'],
    ['collection', '合集与清单'],
    ['other', '其他'],
  ];
  const KINDS = { skill: '单个 skill', collection: '技能集', list: '清单' };
  const $ = (id) => document.getElementById(id);
  const els = {
    rows: $('rows'), tabs: $('tabs'), status: $('status'), empty: $('empty'), error: $('error'),
    more: $('more'), q: $('q'), kind: $('kind'), sort: $('sort'), readouts: $('readouts'),
  };
  const fmt = new Intl.NumberFormat('en-US');
  let all = [];
  let minStars = 1000;
  let shown = PAGE;

  // Links follow the repository the site is served from.
  const repo = (() => {
    const host = location.hostname;
    const first = location.pathname.split('/').filter(Boolean)[0];
    if (host.endsWith('.github.io') && first) return `${host.split('.')[0]}/${first}`;
    return document.documentElement.dataset.repo;
  })();
  for (const a of document.querySelectorAll('[data-repo-link]')) a.href = `https://github.com/${repo}`;
  for (const a of document.querySelectorAll('[data-submit-link]')) {
    a.href = `https://github.com/${repo}/issues/new?template=submit-skill.yml`;
  }

  // Filters live in the URL so a view can be shared.
  const params = new URLSearchParams(location.search);
  const state = {
    q: params.get('q') || '',
    cat: params.get('cat') || '',
    kind: params.get('kind') || '',
    sort: params.get('sort') || 'stars',
  };
  els.q.value = state.q;
  els.kind.value = state.kind;
  els.sort.value = state.sort;
  if (!els.sort.value) els.sort.value = state.sort = 'stars';

  function syncUrl() {
    const p = new URLSearchParams();
    if (state.q) p.set('q', state.q);
    if (state.cat) p.set('cat', state.cat);
    if (state.kind) p.set('kind', state.kind);
    if (state.sort !== 'stars') p.set('sort', state.sort);
    const s = p.toString();
    history.replaceState(null, '', s ? `?${s}` : location.pathname);
  }

  function el(tag, attrs = {}, ...children) {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) {
      if (v === false || v == null) continue;
      if (k === 'class') node.className = v;
      else if (k === 'text') node.textContent = v;
      else node.setAttribute(k, v === true ? '' : v);
    }
    for (const c of children) if (c) node.append(c);
    return node;
  }

  function matches(e, terms) {
    if (state.kind && e.kind !== state.kind) return false;
    if (!terms.length) return true;
    return terms.every((t) => e._text.includes(t));
  }

  function filtered(ignoreCategory) {
    const terms = state.q.toLowerCase().split(/\s+/).filter(Boolean);
    const list = all.filter((e) => matches(e, terms) && (ignoreCategory || !state.cat || e.category === state.cat));
    const by = {
      stars: (a, b) => b.stars - a.stars,
      new: (a, b) => (b.addedAt || '').localeCompare(a.addedAt || '') || b.stars - a.stars,
      active: (a, b) => (b.pushedAt || '').localeCompare(a.pushedAt || ''),
      name: (a, b) => a.name.localeCompare(b.name),
    };
    return list.sort(by[state.sort] || by.stars);
  }

  function renderTabs() {
    const counts = {};
    const base = filtered(true);
    for (const e of base) counts[e.category] = (counts[e.category] || 0) + 1;
    els.tabs.replaceChildren(
      ...CATEGORIES.filter(([key]) => !key || counts[key] || key === state.cat).map(([key, label]) =>
        el('button', { type: 'button', class: 'tab', role: 'tab', 'aria-selected': String(state.cat === key), 'data-cat': key },
          el('span', { text: label }),
          el('span', { class: 'tab__n', text: fmt.format(key ? counts[key] || 0 : base.length) })),
      ),
    );
  }

  function row(e, i, maxLog) {
    const [owner, name] = e.repo.split('/');
    const title = e.name || name;
    const meta = el('ul', { class: 'row__meta' },
      el('li', { class: 'tag', text: KINDS[e.kind] || e.kind }),
      e.source === 'submitted' && el('li', { class: 'tag', text: '作者提交' }),
      e.kind === 'collection' && e.skillCount > 1 && el('li', { text: `${fmt.format(e.skillCount)} 个 skill` }),
      e.language && el('li', { text: e.language }),
      e.license && el('li', { text: e.license }),
      e.addedAt && el('li', { text: `${e.addedAt} 收录` }));
    const width = Math.max(4, Math.round((Math.log10(Math.max(e.stars, 1)) / maxLog) * 100));
    const install = e.install
      ? el('div', { class: 'cmd' },
          el('code', { text: e.install, tabindex: '0', 'aria-label': `安装命令：${e.install}` }),
          el('button', { type: 'button', class: 'copy', 'data-copy': e.install, 'aria-label': `复制 ${title} 的安装命令`, text: '复制' }))
      : el('a', { class: 'row__open', href: e.url, target: '_blank', rel: 'noopener', text: '清单类仓库，打开查看' });
    return el('li', { class: 'row' },
      el('span', { class: 'row__rank', text: String(i + 1).padStart(2, '0') }),
      el('div', { class: 'row__main' },
        el('h3', { class: 'row__name' },
          el('a', { href: e.url, target: '_blank', rel: 'noopener' },
            el('span', { class: 'row__owner', text: `${owner} / ` }),
            el('span', { text: title }))),
        el('p', { class: 'row__desc', text: e.descriptionZh || e.description || '作者没有填写说明。' }),
        meta),
      el('div', { class: 'row__stars' },
        el('span', { class: 'row__count', text: fmt.format(e.stars), title: `${fmt.format(e.stars)} star` }),
        el('span', { class: 'row__bar', 'aria-hidden': 'true' }, el('i', { style: `width:${width}%` }))),
      el('div', { class: 'row__install' }, install));
  }

  function render() {
    renderTabs();
    const list = filtered(false);
    const maxLog = Math.log10(Math.max(...all.map((e) => e.stars), 10));
    const page = list.slice(0, shown);
    els.rows.replaceChildren(...page.map((e, i) => row(e, i, maxLog)));
    els.rows.setAttribute('aria-busy', 'false');
    els.rows.hidden = list.length === 0;
    els.empty.hidden = list.length !== 0;
    els.error.hidden = true;
    els.more.hidden = list.length <= shown;
    els.status.textContent = list.length
      ? `共 ${fmt.format(list.length)} 条，当前显示 ${fmt.format(page.length)} 条`
      : '';
    syncUrl();
  }

  function update(patch) {
    Object.assign(state, patch);
    shown = PAGE;
    render();
  }

  let typing;
  els.q.addEventListener('input', () => {
    clearTimeout(typing);
    typing = setTimeout(() => update({ q: els.q.value.trim() }), 120);
  });
  $('tools').addEventListener('submit', (ev) => ev.preventDefault());
  els.kind.addEventListener('change', () => update({ kind: els.kind.value }));
  els.sort.addEventListener('change', () => update({ sort: els.sort.value }));
  els.tabs.addEventListener('click', (ev) => {
    const tab = ev.target.closest('.tab');
    if (tab) update({ cat: tab.dataset.cat });
  });
  $('reset').addEventListener('click', () => {
    els.q.value = '';
    els.kind.value = '';
    update({ q: '', cat: '', kind: '' });
    els.q.focus();
  });
  $('more-btn').addEventListener('click', () => {
    shown += PAGE;
    render();
  });
  $('retry').addEventListener('click', load);

  els.rows.addEventListener('click', async (ev) => {
    const btn = ev.target.closest('.copy');
    if (!btn) return;
    const text = btn.dataset.copy;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const area = el('textarea', { class: 'visually-hidden' });
      area.value = text;
      document.body.append(area);
      area.select();
      document.execCommand('copy');
      area.remove();
    }
    btn.textContent = '已复制';
    btn.dataset.done = '';
    setTimeout(() => {
      btn.textContent = '复制';
      delete btn.dataset.done;
    }, 1600);
  });

  async function load() {
    els.error.hidden = true;
    els.rows.hidden = false;
    try {
      const [skills, config] = await Promise.all([
        fetch(BASE + 'data/skills.json', { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : Promise.reject(new Error(r.status)))),
        fetch(BASE + 'config.json', { cache: 'no-cache' }).then((r) => (r.ok ? r.json() : {})).catch(() => ({})),
      ]);
      minStars = config.minStars || minStars;
      all = skills.map((e) => ({
        ...e,
        _text: [e.repo, e.path, e.name, e.description, e.descriptionZh, e.category, e.language, (e.topics || []).join(' ')]
          .filter(Boolean).join(' ').toLowerCase(),
      }));
      $('r-count').textContent = `${fmt.format(all.length)} 个`;
      $('r-min').textContent = `≥ ${fmt.format(minStars)}`;
      $('r-date').textContent = all.reduce((d, e) => ((e.addedAt || '') > d ? e.addedAt : d), '') || '-';
      els.readouts.hidden = false;
      render();
      document.dispatchEvent(new CustomEvent('skills:loaded', { detail: all }));
    } catch (err) {
      console.error(err);
      els.rows.replaceChildren();
      els.rows.hidden = true;
      els.more.hidden = true;
      els.status.textContent = '';
      els.error.hidden = false;
    }
  }

  load();
})();
