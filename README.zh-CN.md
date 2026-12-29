# <img src="assets/icon.svg" alt="" width="40" height="40" align="top"> Skilldex

[English](README.md) | 中文

**agent skill 图鉴。** GitHub 上 600 多个高 star 的 agent skill 收在一处：可以搜索，每个都有一句话说明和可直接复制的安装命令。中英双语，每周更新。

**[打开网站 →](https://shane-zfx.github.io/skilldex/)**

[![Skilldex 首页：搜索框位于一个转动的 skill 星球中心，作者头像排成星环绕着它转](assets/preview-hero.jpg)](https://shane-zfx.github.io/skilldex/)

| 指向星图上任意一个 skill | 可搜索、可筛选的目录 |
| --- | --- |
| ![悬停在球上的某个点，显示这个 skill 的名称、star、分类和说明](assets/preview-sky.jpg) | ![目录：每行有说明、star 数和可复制的安装命令](assets/preview-dir.jpg) |

不打开网站，也可以在 agent 里直接查：

```bash
npx skills add shane-zfx/skilldex
```

然后输入 `/skilldex pdf` 或 `/skilldex --top 5`。[详见下文](#在-agent-里使用)。

## 它是怎么运作的

- 网站：GitHub Pages，纯静态，无构建步骤
- 数据：[`data/skills.json`](data/skills.json)
- 每周采集：定时任务运行 [`scripts/collect.mjs`](scripts/collect.mjs)，并逐条复核新条目
- 辅助收录：[填写表单](../../issues/new?template=submit-skill.zh.yml)，自动检查通过后直接收录

## 在 agent 里使用

Skilldex 本身也是一个 skill。安装一次，之后在 agent 里输入 `/skilldex` 就能查找 skill：

```bash
npx skills add shane-zfx/skilldex
```

| 你输入 | 结果 |
| --- | --- |
| `/skilldex pdf` | 在索引里搜索 “pdf”，列出最匹配的几个 |
| `/skilldex --top 5` | 列出 star 最多的 5 个 skill |
| `/skilldex 设计 --top 3 --sort new` | 最新收录的 3 个设计相关条目 |
| “有没有做代码评审的 skill？” | 直接提问，效果相同 |

每条结果都带作用说明、star 数、地址和安装命令。列出之后 agent 会问你要装哪几个，只安装你选中的。技能集里的 skill 可以单独挑。可用参数：`--top N`（默认 10）、`--sort stars|active|new|rising`、`--category`、`--kind skill|collection|list`、`--lang en|zh`。

这个 skill 放在 [`skills/skilldex`](skills/skilldex)。里面的查询脚本也可以单独运行：`node skills/skilldex/scripts/search.mjs pdf --top 5`。

## 收录规则

自动收录的仓库要同时满足：

1. star 数不低于 `config.json` 里的 `minStars`（默认 1000），不是 fork，没有归档；
2. 用话题（如 `agent-skills`、`claude-skills`）或名称、简介表明自己是 skill；
3. 仓库里确实有 `SKILL.md` 或 `.claude-plugin/marketplace.json`，或者是一份 skill 清单。

规则还支持收录“没到门槛但涨得很快”的仓库，默认关闭（`watchStars` 等于 `minStars`）。把 `watchStars` 设得比 `minStars` 低，两者之间、满足第 2、3 条的仓库就会记在 [`data/watch.json`](data/watch.json) 这份观察名单里，不在网站上显示；star 数每天统计一次，大约一周内新增不少于 `rising.gain`（默认 300）就自动收录。

已收录的仓库被归档时会移出；跌到门槛以下、也不再上涨的同样移出。为了不在门槛附近反复进出，条目要明确掉出去才移除：低于 `minStars` 的 95%，并且一周新增少于 `rising.keep` 个 star（默认 100）。

辅助收录是指作者自己提交 skill。这类条目不受 star 规则限制（`submissionMinStars`，默认 0），通过自动检查后直接收录，在网站上标注“辅助收录”，一周内由维护者复核。

不想收录的仓库写进 [`data/blocklist.json`](data/blocklist.json)：`[{ "repo": "owner/name", "reason": "原因" }]`。

## 提交你的 skill

1. 打开[提交表单](../../issues/new?template=submit-skill.zh.yml)，填仓库地址、说明和分类；
2. 机器人检查仓库是否公开、是否有 `SKILL.md`，结果会回复在 issue 里；
3. 检查通过后直接收录并关闭 issue。维护者每周复核一次新条目，确认不是 skill 的会移除。

要修改已收录的条目，直接改 `data/skills.json` 提合并请求。

## 给已收录 skill 的徽章

你的 skill 已经在索引里的话，可以在它的 README 里标出来。把 `your-skill` 换成它的名称，点徽章就会打开对应条目：

```markdown
[![Listed on Skilldex](https://shane-zfx.github.io/skilldex/assets/badge.svg)](https://shane-zfx.github.io/skilldex/?q=your-skill)
```

[![Listed on Skilldex](assets/badge.svg)](https://shane-zfx.github.io/skilldex/)

## 数据格式

`data/skills.json` 是一个数组，每条：

| 字段 | 说明 |
| --- | --- |
| `id` | 唯一标识，`owner/repo` 或 `owner/repo/目录` |
| `name` `repo` `path` `url` | 名称、仓库、skill 所在目录、跳转地址 |
| `description` | 仓库自己的简介；译文放在 `data/descriptions.json`（见下） |
| `installs` | 安装命令数组，每项 `{ via, cmd }`：`npx` 通用命令、`claude` 插件市场、`git` 直接克隆、`author` 作者提供；清单类为空 |
| `kind` | `skill` 单个、`collection` 技能集、`list` 清单 |
| `category` | `dev` `design` `automation` `data` `writing` `docs` `security` `collection` `other` |
| `source` | `auto` 自动收录，`submitted` 辅助收录 |
| `gain` | 自 `data/meta.json` 里的 `trendFrom`（约一周前）以来涨的 star 数；还没有可比较的历史时没有这个字段 |
| `repoId` `stars` `avatar` `topics` `language` `license` `pushedAt` `skillCount` | 采集器每周刷新 |

技能集内部的 skill 列表单独放在 `data/packs.json`：`{ "owner/repo": { pushedAt, total, skills: [目录, …] } }`，每个技能集最多列 60 个，由采集器维护，不要手工改。页面用它生成每个 skill 的 `npx skills add owner/repo --skill 名称` 命令。

说明的中英两种文字集中放在 `data/descriptions.json`：`{ "<id>": { source, zh, en } }`。中文界面显示 `zh`，英文界面显示 `en`。每周更新时缺哪种语言就补哪种：原文是英文的补中文，原文里有中文的补英文。`source` 记着译自哪段原文，对方改了简介就会重新进入待翻译列表。这个文件用 `scripts/translate.mjs` 维护（`pending`、`apply <文件>`、`check`）。`data/meta.json` 记录网站上显示的最近更新日期。

辅助收录的 skill 另有一份索引 `data/submissions.json`（谁提交的、来自哪个 issue、哪天收录、说明是否已翻译）。还没翻译的会在下一次每周更新时优先翻译。这个文件自动重建，不要手工改。

采集器只刷新最后一行的统计字段（以及自动收录条目的简介），其余字段一经写入就不再覆盖，可以放心手工修改。

## 本地运行

```bash
python3 -m http.server 8000
```

```bash
node scripts/collect.mjs --dry-run
```

采集器需要 Node 22 和 git。设置了 `GITHUB_TOKEN` 时搜索更快；没有也能跑。

## 部署

仓库 Settings → Pages → Source 选 “Deploy from a branch”，分支 `main`，目录 `/ (root)`。

