# Skilldex

[English](README.md) | 中文

收录 GitHub 上高 star agent skill 的索引站：仓库地址、简要说明、安装命令，可直接跳到具体仓库和目录。网站是中英双语，每周更新。

- 网站：GitHub Pages，纯静态，无构建步骤
- 数据：[`data/skills.json`](data/skills.json)
- 每周采集：定时任务运行 [`scripts/collect.mjs`](scripts/collect.mjs)，并逐条复核新条目
- 辅助收录：[填写表单](../../issues/new?template=submit-skill.zh.yml)，自动检查后生成合并请求

## 收录规则

自动收录的仓库要同时满足：

1. star 数不低于 `config.json` 里的 `minStars`（默认 1000），不是 fork，没有归档；
2. 用话题（如 `agent-skills`、`claude-skills`）或名称、简介表明自己是 skill；
3. 仓库里确实有 `SKILL.md` 或 `.claude-plugin/marketplace.json`，或者是一份 skill 清单。

辅助收录是指作者自己提交 skill。这类条目不受 star 门槛限制（`submissionMinStars`，默认 0），在网站上标注“辅助收录”，由维护者合并前确认。

不想收录的仓库写进 [`data/blocklist.json`](data/blocklist.json)：`[{ "repo": "owner/name", "reason": "原因" }]`。

## 提交你的 skill

1. 打开[提交表单](../../issues/new?template=submit-skill.zh.yml)，填仓库地址、说明和分类；
2. 机器人检查仓库是否公开、是否有 `SKILL.md`，结果会回复在 issue 里；
3. 检查通过后自动生成合并请求，维护者合并即上线。

要修改已收录的条目，直接改 `data/skills.json` 提合并请求。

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
| `stars` `topics` `language` `license` `pushedAt` `skillCount` | 采集器每周刷新 |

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

辅助收录流程还需要：Settings → Actions → General → Workflow permissions 里勾选 “Allow GitHub Actions to create and approve pull requests”。
