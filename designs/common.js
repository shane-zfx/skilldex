// Shared by the design studies: data loading and small helpers.
window.SU = (() => {
  const CATS = { dev: '开发工程', design: '设计前端', automation: '自动化', data: '数据研究', writing: '写作营销', docs: '文档知识', security: '安全', collection: '合集清单', other: '其他' };
  const KINDS = { skill: '单个 skill', collection: '技能集', list: '清单' };
  const nf = new Intl.NumberFormat('en-US');
  const host = location.hostname, first = location.pathname.split('/').filter(Boolean)[0];
  const repo = host.endsWith('.github.io') && first ? `${host.split('.')[0]}/${first}` : document.documentElement.dataset.repo;
  return {
    CATS, KINDS, fmt: (n) => nf.format(n),
    short: (n) => (n >= 1e5 ? Math.round(n / 1e3) + 'k' : n >= 1e3 ? (n / 1e3).toFixed(1).replace(/\.0$/, '') + 'k' : String(n)),
    submitUrl: `https://github.com/${repo}/issues/new?template=submit-skill.yml`,
    repoUrl: `https://github.com/${repo}`,
    async load() {
      const [list, config] = await Promise.all([
        fetch('../data/skills.json', { cache: 'no-cache' }).then((r) => r.json()),
        fetch('../config.json', { cache: 'no-cache' }).then((r) => r.json()).catch(() => ({})),
      ]);
      // The entry bar is configuration, not branding: pages read it from here.
      this.min = config.minStars || 0;
      for (const n of document.querySelectorAll('[data-min]')) n.textContent = nf.format(this.min);
      for (const e of list) {
        e.owner = e.repo.split('/')[0];
        e.text = [e.repo, e.name, e.description, e.descriptionZh, (e.topics || []).join(' ')].join(' ').toLowerCase();
        e.desc = e.descriptionZh || e.description || '作者没有填写说明。';
      }
      return list.sort((a, b) => b.stars - a.stars);
    },
    filter(list, q, cat) {
      const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
      return list.filter((e) => (!cat || e.category === cat) && terms.every((t) => e.text.includes(t)));
    },
    el(tag, attrs = {}, ...kids) {
      const n = document.createElement(tag);
      for (const [k, v] of Object.entries(attrs)) {
        if (v == null || v === false) continue;
        if (k === 'text') n.textContent = v; else if (k === 'class') n.className = v; else n.setAttribute(k, v === true ? '' : v);
      }
      for (const c of kids.flat()) if (c) n.append(c);
      return n;
    },
    async copy(text, btn, done = '已复制') {
      try { await navigator.clipboard.writeText(text); } catch {
        const t = document.createElement('textarea'); t.value = text; document.body.append(t); t.select(); document.execCommand('copy'); t.remove();
      }
      const old = btn.textContent; btn.textContent = done; btn.dataset.done = '';
      setTimeout(() => { btn.textContent = old; delete btn.dataset.done; }, 1500);
    },
    links() {
      for (const a of document.querySelectorAll('[data-submit]')) a.href = this.submitUrl;
      for (const a of document.querySelectorAll('[data-repo]:not(html)')) a.href = this.repoUrl;
    },
  };
})();
