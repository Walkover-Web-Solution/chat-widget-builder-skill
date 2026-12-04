# Chat Widget Builder skill

Gives an AI coding assistant what it needs to add the **backend side of the MSG91 Hello chat widget** to your project: API calls, authentication, region routing, the socket connection and its events, live widget settings, validation and error handling, taken from the chat widget's own code.

**The backend always; the UI when you ask for it.** Ask only for the integration and you design the chat UI yourself; ask for a design too (the MSG91 dashboard's copy prompt does) and the assistant first asks about your colours and look, then builds the UI on the integration. Calls (voice, and the agent's video-call link) are set up either way and follow your dashboard setting. The skill delivers the integration layer (`templates/hello-chat-client.js`) and a description of the methods, state and events your UI can use. It does not generate or change UI.

Current version: see `version.json`. What changed in each version: `CHANGELOG.md`.

## Install

With the skills CLI:

```bash
npx skills add Walkover-Web-Solution/chat-widget-builder-skill --skill chat-widget-builder
```

Or copy this repository into your assistant's skills folder (for example `.claude/skills/chat-widget-builder/`), keeping `SKILL.md`, `references/`, `templates/`, `scripts/`, `version.json` and `CHANGELOG.md` together.

Then ask your assistant, for example: "Add the Hello chat widget logic to this app; I will build the UI."

You need your widget token and the Hello hosts of its environment (`references/environments.md`).

## Updates

An installed copy does not refresh itself, and nothing notifies you about a new version. You find out in one of these ways:

- The skill records the version it used in your project, in `.msg91/chat-widget.json`. At the start of any later session on that project the assistant runs the check below and tells you what is new.
- You run the check yourself, from your project:

  ```bash
  node <skill folder>/scripts/check-version.mjs
  ```

  The same script is published with the widget, so it works without the skill installed:

  ```bash
  curl -fsSL https://blacksea.msg91.com/skill/check-version.mjs -o check-version.mjs && node check-version.mjs
  ```

  It lists the releases since your version, which ones affect a widget generated earlier, and which are required for it to keep working. Exit code 0 means up to date, 10 a newer version exists, 20 an update is required, 2 the check could not be done.
- A scheduled job you set up runs that command (for example in CI) and fails on exit code 20.
- The version metadata is published by the chat widget itself, next to `chat-widget.js`: `https://blacksea.msg91.com/skill/version.json`, with release notes at `https://blacksea.msg91.com/skill/CHANGELOG.md` (on any other environment: `<origin of chat-widget.js>/skill/...`, passed with `--url`). The MSG91 panel and the check script read those. `version.json` and `CHANGELOG.md` in this repository are copies.
- The check sends one request with no credentials and never reads your widget token.

To update the skill, run the install command again (or replace the copied folder). To update a project, ask the assistant to update the chat integration: it replaces only the integration file, shows you the differences first if you edited that file, and never changes your UI.

## What is in here

| Path | What it is |
| --- | --- |
| `SKILL.md` | The instructions the assistant follows |
| `references/` | How to work; `references/generated/` is the API contract generated from the widget's code |
| `templates/hello-chat-client.js` | The integration layer, copied unchanged into your project |
| `scripts/check-version.mjs`, `scripts/check-version.sh`, `scripts/write-marker.mjs` | Version check and the project marker |
| `version.json`, `CHANGELOG.md` | Copies of the versions and release notes the widget publishes; not edited here |
| `tools/`, `.github/` | For maintainers: sync from the widget source, validation, tests (see the README in `tools/`) |
| `plugins/` | A pointer for installs made before 2.0.0, when the skill was a Claude Code plugin |

## Limits

- The API contract is extracted from the widget's client code. It says what the widget sends and reads, not everything the backend accepts.
- The integration file leaves out push notifications, page tracking, co-browsing and demo widgets; the file lists them.
- Host names are not in the widget's repository; you supply them.

## License

[MIT](LICENSE)
