# <img src="assets/icon.svg" alt="" width="40" height="40" align="top"> Skilldex

English | [中文](README.zh-CN.md)

**A field guide to agent skills.** More than 600 highly starred skills from GitHub in one place: search them, read a one-line summary of each, and copy the install command. In English and Chinese, updated weekly.

**[Open the site →](https://shane-zfx.github.io/skilldex/)**

[![The Skilldex home page: a search box at the centre of a turning ball of skills, ringed by the avatars of their authors](assets/preview-hero.jpg)](https://shane-zfx.github.io/skilldex/)

| Point at any skill on the map | A directory you can search and filter |
| --- | --- |
| ![Hovering a dot on the ball shows that skill's name, stars, category and summary](assets/preview-sky.jpg) | ![The directory: each row has a summary, star count and a copyable install command](assets/preview-dir.jpg) |

Or ask from inside your agent, without opening the site:

```bash
npx skills add shane-zfx/skilldex
```

then type `/skilldex pdf`, or `/skilldex --top 5`. [More below](#use-it-from-your-agent).

## How it works

- Site: GitHub Pages, plain static files, no build step
- Data: [`data/skills.json`](data/skills.json)
- Weekly update: a scheduled task runs [`scripts/collect.mjs`](scripts/collect.mjs) and reviews every new entry
- Assisted listing: [fill in the form](../../issues/new?template=submit-skill.yml); the entry is listed as soon as the automatic check passes

## Use it from your agent

Skilldex is also a skill. Install it once, then ask your agent for skills by typing `/skilldex`:

```bash
npx skills add shane-zfx/skilldex
```

| You type | What happens |
| --- | --- |
| `/skilldex pdf` | Searches the index for "pdf" and shows the best matches |
| `/skilldex --top 5` | Lists the five most starred skills |
| `/skilldex design --top 3 --sort new` | The three newest design-related entries |
| "is there a skill for code review?" | The same search, from a plain question |

Each result comes with what it does, its star count, its address and its install command. The agent then asks which ones you want and installs only those. Skills inside a pack can be picked one at a time. Options: `--top N` (default 10), `--sort stars|active|new|rising`, `--category`, `--kind skill|collection|list`, `--lang en|zh`.

The skill lives in [`skills/skilldex`](skills/skilldex). Its query script also runs on its own: `node skills/skilldex/scripts/search.mjs pdf --top 5`.

## What gets listed

A repository is listed automatically when all of these hold:

1. It has at least `minStars` stars (set in `config.json`, 1000 by default), is not a fork and is not archived.
2. It presents itself as a skill, through topics such as `agent-skills` or `claude-skills`, or through its name and description.
3. It really contains a `SKILL.md` or a `.claude-plugin/marketplace.json`, or it is a list of skills.

The rule can also admit repositories that are under the line but rising fast. It is off by default (`watchStars` equals `minStars`). Set `watchStars` lower than `minStars` and repositories in between that pass rules 2 and 3 are kept in [`data/watch.json`](data/watch.json), not shown on the site; their stars are counted every day, and one that gains at least `rising.gain` stars in about a week (300 by default) is listed automatically.

A listed repository is taken off when it is archived, or when it falls under the star line and is no longer rising. To avoid flicker, an entry stays until it is clearly out: below 95% of `minStars` and gaining fewer than `rising.keep` stars a week (100 by default).

Assisted listing means an author submits their own skill. These entries are not held to the star rule (`submissionMinStars`, 0 by default). Once the automatic check passes they are listed straight away, marked "Assisted listing" on the site, and looked over by a maintainer within the week.

To keep a repository out, add it to [`data/blocklist.json`](data/blocklist.json): `[{ "repo": "owner/name", "reason": "why" }]`.

## Submit your skill

1. Open the [submission form](../../issues/new?template=submit-skill.yml) and enter the repository URL, a short description and a category.
2. A bot checks that the repository is public and contains a `SKILL.md`, then replies on the issue with the result.
3. When the check passes, the entry is listed straight away and the issue is closed. A maintainer looks over new entries once a week and removes any that turn out not to be a skill.

To change an existing entry, edit `data/skills.json` in a pull request.

## A badge for listed skills

If your skill is in the index, you can say so in its README. Replace `your-skill` with its name so the badge opens its entry:

```markdown
[![Listed on Skilldex](https://shane-zfx.github.io/skilldex/assets/badge.svg)](https://shane-zfx.github.io/skilldex/?q=your-skill)
```

[![Listed on Skilldex](assets/badge.svg)](https://shane-zfx.github.io/skilldex/)

## Data format

`data/skills.json` is an array. Each entry has:

| Field | Meaning |
| --- | --- |
| `id` | Unique key: `owner/repo`, or `owner/repo/folder` |
| `name` `repo` `path` `url` | Name, repository, the skill's folder, and the link target |
| `description` | The repository's own description. Its translations live in `data/descriptions.json` (see below) |
| `installs` | Install commands, each `{ via, cmd }`: `npx` (universal), `claude` (plugin marketplace), `git` (plain clone), `author` (provided by the author). Empty for lists |
| `kind` | `skill` (single skill), `collection` (skill pack), `list` |
| `category` | `dev` `design` `automation` `data` `writing` `docs` `security` `collection` `other` |
| `source` | `auto` (collected) or `submitted` (assisted listing) |
| `gain` | Stars gained since `trendFrom` in `data/meta.json` (about a week); absent until there is history to compare with |
| `repoId` `stars` `avatar` `topics` `language` `license` `pushedAt` `skillCount` | Refreshed by the collector every week |

The skills inside each pack are kept in `data/packs.json`: `{ "owner/repo": { pushedAt, total, skills: [folder, …] } }`, at most 60 per pack. The collector maintains this file; do not edit it by hand. The site uses it to offer `npx skills add owner/repo --skill name` for each skill.

Descriptions in both languages are kept in `data/descriptions.json`: `{ "<id>": { source, zh, en } }`. `zh` is shown in the Chinese interface and `en` in the English one. Whichever language the original lacks is translated during the weekly update: an English original gets a Chinese version, an original containing Chinese gets an English one. `source` is the text the record was made from, so a changed description is picked up again. The file is maintained with `scripts/translate.mjs` (`pending`, `apply <file>`, `check`). `data/meta.json` holds the date of the last update shown on the site.

Assisted listings are indexed in `data/submissions.json` (who submitted each one, from which issue, when, and whether its description has been translated). Untranslated submissions are translated first at the next weekly update. The file is rebuilt automatically; do not edit it by hand.

The collector only refreshes the fields in the last row of the table (and the description of collected entries). Everything else is left alone once written, so hand edits are safe.

## Run it locally

```bash
python3 -m http.server 8000
```

```bash
node scripts/collect.mjs --dry-run
```

The collector needs Node 22 and git. Searches are faster with `GITHUB_TOKEN` set, but it runs without one.

## Deploy

In the repository, go to Settings → Pages → Source, choose "Deploy from a branch", branch `main`, folder `/ (root)`.

