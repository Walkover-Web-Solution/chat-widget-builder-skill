# Chat Widget Builder skill: release notes

Releases of the chat-widget-builder skill and of the widget API it integrates with, newest first. This file is published with the widget at `<origin of chat-widget.js>/skill/CHANGELOG.md`. The same releases, in the form the MSG91 panel and `check-version.mjs` read, are in `version.json` next to it.

Each release says whether it affects integrations generated earlier, whether they must be updated to keep working, and how to update. An update never changes your UI or your own code: it replaces only the integration file the skill added, and asks first if you edited that file.

## 2.0.0 - 2026-12-01

Rebuilt as a backend-only skill on the real Hello chat APIs, with versioning and a version check.

- The skill now delivers only the backend integration (API calls, authentication, region routing, sockets, live widget settings, validation, error handling). It no longer generates or changes UI; you build your own.
- API details are generated from the chat widget's code (branch test) instead of written by hand: 20 HTTP calls, the chat socket and its events, and the widget-info settings.
- New tested integration file, templates/hello-chat-client.js, that is copied into your project, with a description of the methods, state and events your UI can use.
- Widget settings and the region are read from the API on every load instead of being written into code.
- Every API failure is reported to the caller; no mock or fallback API is used.
- SKILL.md moved to the skill repository's root. Versions, release notes and a version-check script are now published with the widget (version.json, CHANGELOG.md and check-version.mjs next to chat-widget.js), and the skill records its version in your project (.msg91/chat-widget.json).

Affects widgets generated earlier: yes. Update required for them to keep working: no.

To update:

1. Install the skill again from its new location, https://github.com/Walkover-Web-Solution/chat-widget-builder-skill; the old plugin path only contains a pointer to it.
2. Ask your assistant, with the new skill, to replace the API and socket code of a widget generated earlier with the integration file. Your UI is not changed; where it has a setting written into it, the assistant tells you which state to read instead.
3. Widgets generated with 1.x have no version marker. After the step above the marker exists and later checks work.

## 1.1.0 - 2026-11-25

Hello API and socket hosts built into the skill.

- Production and test Hello hosts were written into the skill so no .env was needed.

Affects widgets generated earlier: no. Update required for them to keep working: no.

## 1.0.0 - 2026-11-21

First version: a Claude plugin that built a chat widget, including UI, on your own APIs.

- Initial release as a Claude Code plugin.

Affects widgets generated earlier: no. Update required for them to keep working: no.
