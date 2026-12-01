# Maintainer tooling

Nothing in this folder is used by a user's assistant. It keeps the skill in step with the chat widget's code and cuts versions. Plain Node (22 or newer), no dependencies.

## Generated and hand-written

| | Generated | Hand-written |
| --- | --- | --- |
| Where | `references/generated/` only | everything else |
| Changed by | `npm run skill:sync` | people, in pull requests |
| Never touched by automation | | `SKILL.md`, `references/*.md`, `templates/`, `scripts/`, `README.md` |

`version.json` and `CHANGELOG.md` are written by `tools/release.mjs` (a new entry at the top) and edited by people.

## Commands

The widget source is another repository (`Walkover-Web-Solution/chat-widget`, branch `test`). Commands that read it need a checkout: pass `--source <dir>` or set `CHAT_WIDGET_SOURCE`.

```bash
npm run skill:sync -- --source ../chat-widget
```

Regenerates `references/generated/` from the source.

```bash
npm run skill:check -- --source ../chat-widget
```

Validates the skill: structure, links, `version.json` against `CHANGELOG.md`, nothing invented in hand-written files, the client template against the contract, no UI files. With a source checkout it also checks that the generated files are current.

```bash
npm run skill:test
```

Runs all tests. Those that need the source are skipped, with a message, when `CHAT_WIDGET_SOURCE` is not set.

```bash
npm run skill:release -- --bump patch --summary "..." --change "..."
```

Cuts a version for a hand-written change. Add `--affects-existing`, `--update-required` and `--step "..."` when it matters to widgets generated earlier.

## Automation

`.github/workflows/check.yml` runs validation and tests on every pull request and push to `main`.

`.github/workflows/sync.yml` runs daily, on demand (`workflow_dispatch`) and on a `repository_dispatch` of type `source-changed`:

1. Checks out this repository and `chat-widget@test`.
2. Regenerates `references/generated/`. No change: it stops; no version is cut.
3. Runs `tools/release.mjs --from-sync`, which compares the old and new contract:
   - only the component inventory, embed script or other reference material changed: no version; the pull request updates references only;
   - response fields or settings read changed: patch;
   - new API calls, socket events or settings: minor;
   - a request, socket event or flow rule the integration uses was removed or changed: major, `update_required: true`, and the entry is marked for a person to review.
   The entry is a draft (its summary starts with `DRAFT`). Edit it in the pull request.
4. Runs validation and tests. If the client template no longer matches the contract, they fail and name what to update; the pull request is still opened so the failure is visible.
5. Opens or updates a pull request from `sync/source`. It never pushes to `main` and never edits hand-written files.

### Setup

| What | Where | Needed for |
| --- | --- | --- |
| "Allow GitHub Actions to create and approve pull requests" | this repository: Settings, Actions, General, Workflow permissions | step 5; without it the job fails with a permission error |
| Secret `SOURCE_REPO_TOKEN` | this repository → Settings → Secrets and variables → Actions | `chat-widget` is private. Use a fine-grained personal access token (or GitHub App token) with **Contents: Read-only** on `Walkover-Web-Solution/chat-widget` only. Without it the sync workflow fails at its first step with a message saying so. The check workflow does not read the source and needs no token |
| Optional: a workflow in `chat-widget` that sends `repository_dispatch` (`source-changed`) to this repository on pushes to `test` | `chat-widget`, with a secret holding a token that has Contents read and write on this repository only | syncing within minutes instead of at the next daily run. Not set up |

A pull request opened with the built-in token does not start `check.yml` by itself, which is why the sync job runs the same checks before opening it.

## Releasing by hand

1. Make the change. If it is in `templates/hello-chat-client.js`, update `tools/test/client.test.mjs`.
2. `npm run skill:release -- --bump ... --summary ... --change ...`
3. `npm run skill:check` and `npm run skill:test`.
4. Open a pull request and merge it to `main`.
5. Publish the version file (below). Until that is deployed, users do not see the release.

### Publishing the version file

The MSG91 panel and `scripts/check-version.mjs` do not read `version.json` from this repository. They read the copy the widget's own deployment serves from the same origin as the embed script:

| Environment | URL |
| --- | --- |
| Production (the `react-main` release line) | `https://blacksea.msg91.com/skill/version.json` |
| Any other | `<origin of that environment's chat-widget.js>/skill/version.json` |

`version.json` is authored only here. The copy lives in the widget source at `public/skill/version.json` (Next.js serves `public/` from the site root). After a release is merged here:

```bash
node tools/publish-version.mjs --source ../chat-widget
```

Run it on a new branch of the widget source, commit the one file and open a pull request there. `chat-widget` has two release lines and a change goes to each in its own pull request: one branch cut from `test` into `test`, and one cut from `react-main` into `react-main`. Production shows the release only when the `react-main` one is deployed. Never edit the copy by hand. The sync workflow fails with "Published version file is out of date" while the copy on `test` differs from `version.json` here.

The panel reads the file from the browser, so the response needs `Access-Control-Allow-Origin`. Static files on `blacksea.msg91.com` already carry `access-control-allow-origin: *` (seen on `chat-widget.js`, the stylesheet and `favicon.ico`); confirm it for this file after the first deployment:

```bash
curl -sI -H "Origin: https://control.msg91.com" https://blacksea.msg91.com/skill/version.json | grep -i access-control
```
