# Maintaining this skill

`tools/` and `.github/` are for maintainers. Users of the skill need none of it.

## Where things are authored

| | Authored in the widget source (`Walkover-Web-Solution/chat-widget`) | Authored here |
| --- | --- | --- |
| Files | `public/skill/version.json`, `CHANGELOG.md`, `contract.json`, `check-version.mjs` | `SKILL.md`, `references/*.md`, `templates/hello-chat-client.js`, `scripts/write-marker.mjs`, `scripts/check-version.sh` |
| In this repository | copies: `version.json`, `CHANGELOG.md`, `references/generated/contract.json`, `scripts/check-version.mjs`; plus `references/generated/*.md` rendered from the contract | the originals |
| Changed by | `npm run skill:sync` only. Never edit them here | people, in pull requests |

The widget source is the single source of truth for versions. It extracts the API contract from its own code, refuses a contract change without a release entry, and publishes everything next to the embed script:

| What | Production URL |
| --- | --- |
| Version metadata | `https://blacksea.msg91.com/skill/version.json` |
| Release notes | `https://blacksea.msg91.com/skill/CHANGELOG.md` |
| Check script | `https://blacksea.msg91.com/skill/check-version.mjs` |
| API contract | `https://blacksea.msg91.com/skill/contract.json` |

How releases are cut, and the rules for migration steps, are documented there: `docs/skill-versioning.md` in `chat-widget`.

## Commands

Node 22+. No `npm install` needed.

```bash
npm run skill:sync -- --source ../chat-widget
```

Copies the four published files from the source checkout and renders the generated markdown. `--check` exits 1 when anything differs. `CHAT_WIDGET_SOURCE` can replace `--source`. There is no default path, so a stale checkout is never read by accident.

```bash
npm run skill:check -- --source ../chat-widget
```

Validates the skill: structure, links, nothing invented in hand-written files, the integration file against the contract, no UI files, published URLs. With a source checkout it also checks the copies are current.

```bash
npm run skill:test
```

Runs the integration file's scenario tests (mocked backend and socket that reject anything outside the contract) and the tests of the scripts. Tests that need the source are skipped, with a message, when `CHAT_WIDGET_SOURCE` is not set.

## When the widget's API changes

1. The change and its release entry are merged in `chat-widget` (its own check enforces the entry).
2. `.github/workflows/sync.yml` here (daily, on demand, or on a `repository_dispatch` of type `source-changed`) checks out the source, runs the sync, and if anything changed opens or updates a pull request from `sync/source` containing only the copies and the rendered markdown.
3. It then runs validation and tests. If the widget's contract now differs from what `templates/hello-chat-client.js` implements, they fail and name the call or event; the pull request is still opened so the failure is visible, and the run fails. Update the integration file and the hand-written references in that pull request.
4. Merge. Users get the new integration file when they update the skill; their projects learn about the release from the published `version.json`.

A release that needs a new integration file is only useful to users once step 4 is merged, so do steps 1 and 4 close together, and say in the release's `update_steps` to install the latest skill first.

## Changing the skill itself (instructions, integration file)

Open a pull request here. If users of existing integrations should hear about it, cut a release in the widget source (`npm run version:release -- --bump ...` there) and let the sync bring the new `version.json` here. Do not edit `version.json` or `CHANGELOG.md` in this repository: the check fails, and the next sync overwrites them.

## Setup the sync workflow needs

| What | Where | Why |
| --- | --- | --- |
| Secret `SOURCE_REPO_TOKEN` | this repository → Settings → Secrets and variables → Actions | `chat-widget` is private. A fine-grained personal access token (or GitHub App token) with **Contents: Read-only** on `Walkover-Web-Solution/chat-widget` only. Without it the workflow fails at its first step and says so |
| "Allow GitHub Actions to create and approve pull requests" | this repository → Settings → Actions → General → Workflow permissions | To open the sync pull request |
| Optional: a workflow in `chat-widget` that sends `repository_dispatch` (`source-changed`) here on pushes to `test` | `chat-widget`, with a token that has Contents read and write on this repository | Sync within minutes instead of at the next daily run. Not set up |

`check.yml` runs validation and tests on every pull request and push to `main`. It does not read the private source, so the source-dependent tests are skipped there. A pull request opened by the workflow's built-in token does not start `check.yml`, which is why the sync job runs the same checks itself.

## Limits

- Nothing notifies users. They learn of a release when the version check is run.
- An installed copy of the skill does not refresh itself.
- The published URLs exist on an environment only after the widget is deployed there with `public/skill/`. Production is the `react-main` release line of `chat-widget`.
