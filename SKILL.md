---
name: chat-widget-builder
description: Adds the backend side of the MSG91 Hello chat widget to a project (API calls, authentication, region routing, sockets, live widget settings, validation and business rules) using only what the widget's own code does. Backend only, the user builds the UI. Use when asked to integrate, wire up, fix or extend the logic of the Hello chat widget.
---

# Chat Widget Builder

The chat widget lives in `Walkover-Web-Solution/chat-widget`. This skill is built from its `test` branch, where the current code is. That code is the only source of truth. The skill has its own version (`version.json`, `CHANGELOG.md`) and three kinds of files:

- **Hand-written instructions** (this file and `references/*.md`): how to work.
- **Generated references** (`references/generated/`): what the code contains. A script rebuilds them from the source; never edit or paraphrase them from memory.
- **Things you run or copy instead of re-deriving**: `templates/hello-chat-client.js` (the integration layer), `scripts/check-version.mjs` and `scripts/write-marker.mjs`.

## Scope: the backend always, the UI only when asked

This skill delivers the part that makes a chat UI work: API integration, authentication and identity, region routing, the socket connection and its events, the widget's live settings, calls, validation, and the business rules around sending and receiving. It is the same in every project and comes from `templates/hello-chat-client.js`.

Whether you also build UI depends on the request:

- **The request does not ask for a design or UI.** Backend only: do not write, change or restyle UI. Deliver the integration layer and a short description of what it exposes (state, events, methods), which any UI can use.
- **The request asks for a design or a UI** (the MSG91 dashboard's copy prompt does). Ask the user about the look first, in one short set of questions, and wait for the answers: brand colours (primary, background, text) or a website to match; light, dark or both; where the launcher sits and how it looks; the widget title and logo; anything else you need. Then build the UI in the project's framework on top of the integration file, following `references/client-contract.md`. Never change the integration file's logic to fit a design, and never show a feature the contract does not have.

Calls are part of the integration in both cases. Set them up without waiting to be asked, and let the dashboard decide whether they run:

- **Voice call.** Pass the default export of `msg91-webrtc-call` as `options.webrtc` (install the package in the project). When you build UI, show a call control only while `state.voice.ready` is true. Setting off: no control and no call request. Setting on: a call must work (`startVoiceCall`, incoming calls, mute, hang up).
- **Video call.** In this widget a video call is a meeting link the agent sends. On the `video-call` event (or `videoCallInfo(message)` for history) offer a join action that opens the link in a new tab, disabled once expired. There is no video call the visitor starts; do not build one.

## Step 0: versions and the current contract (do this first, every run)

An installed skill does not update itself, and nothing notifies a user about a new version. The only way anyone finds out is this step, so do not skip it.

### 0a. Is this project's integration behind?

If the project contains `.msg91/chat-widget.json` (written by this skill when the integration was generated), run:

```bash
node <this skill's folder>/scripts/check-version.mjs --marker <project>/.msg91/chat-widget.json
```

(`scripts/check-version.sh` does the same and still reports the latest version when Node is missing.) The version metadata is published by the chat widget itself, next to its embed script, not by this skill:

| What | URL (production) |
| --- | --- |
| Version metadata | `https://blacksea.msg91.com/skill/version.json` |
| Release notes, with migration steps | `https://blacksea.msg91.com/skill/CHANGELOG.md` |
| The check script (the bundled one is a copy; fetch this if the bundled one is missing) | `https://blacksea.msg91.com/skill/check-version.mjs` |

The script uses the URL recorded in the marker, or the production one; for a widget on another environment add `--url <origin of that environment's chat-widget.js>/skill/version.json`. It sends one GET with no credentials and never reads the widget token; do not add the token, a widget id or anything else from the project to the request.

When it reports a newer version, fetch the release notes URL and read the entries for those releases before you explain them. Then tell the user, in plain words and before anything else:

- exit code 0: the integration is up to date. One sentence is enough.
- exit code 10 or 20: which version the project has, which is the latest, and what changed, release by release, using the script's output. Say clearly which releases affect their existing widget and whether any is required for it to keep working (exit code 20). Ask whether to update now; follow "Updating an existing integration" below.
- exit code 2: the check could not be done (usually no network). Say exactly that. Do not say the integration is up to date.

A project with chat integration code but no marker was generated before version 2.0.0 or by hand: say so, and offer to bring it in line (the 2.0.0 steps in `CHANGELOG.md`).

### 0b. Is this copy of the skill's contract current?

The contract bundled with the skill may be older than the code.

1. Read the bundled `references/generated/contract.json` and note `source.sourceHash`.
2. Fetch the current one, published by the widget deployment, from:
   `https://blacksea.msg91.com/skill/contract.json`
   Use whatever the environment offers (a web fetch tool, `curl`). The markdown files in `references/generated/` are rendered from it.
3. If the fetched `source.sourceHash` differs from the bundled one, use the fetched files for this run and tell the user the installed skill is behind (`README.md` has the update command).
4. If the fetch fails (offline, sandbox without network), continue with the bundled files and tell the user which `sourceHash` you are using and that it could not be checked.

When you are working inside a clone of `chat-widget`, the source itself outranks both: read the code.

## Reference files: when to read them

| File | Read when |
| --- | --- |
| `references/api-usage-rules.md` | Always, before writing any code that calls an API or a socket |
| `references/integration-paths.md` | Always, before planning: how the integration layer is delivered |
| `references/client-contract.md` | Always: what the integration layer exposes to the user's UI, and the business rules behind it |
| `references/architecture.md` | When you need to read how the widget itself does something |
| `references/environments.md` | Whenever a host name or environment variable is needed |
| `references/testing-and-delivery.md` | Before testing and reporting |
| `references/generated/api-contract.md` | Every endpoint, header, payload, socket, flow detail and `widget-info` field |
| `references/generated/embed-and-events.md` | What the widget's own embed script exposes (for reference; not something to build UI around) |
| `templates/hello-chat-client.js` | The integration layer, tested. Start from this instead of writing API or socket code |
| `scripts/check-version.mjs`, `scripts/write-marker.mjs` | Step 0a, and after generating or updating an integration |
| `CHANGELOG.md`, `version.json` | Copies of what the widget publishes: what each version changed and what it means for widgets generated earlier. The published ones (URLs in step 0a) are the current ones |

## Non-negotiable rules

1. **Backend only unless the request asks for UI.** Without such a request, do not write or modify UI. With one, ask about colours and look first, then build it on the integration. See Scope above.
2. **Nothing invented.** Every endpoint, method, header, payload key, response field and socket event you use must appear in `references/generated/api-contract.md` (or in the source when you have the clone). If it is not there, it does not exist: say so, and ask. Do not substitute something that "should" exist.
3. **No unsupported features.** Do not offer or build logic the widget does not have. If the user asks for one, say it is not supported and what the closest supported behaviour is.
4. **Settings are read at run time.** Widget settings come from `widget-info` on every load, and the region from `routing-region` before it. Never copy a setting, a host returned by the API, a channel name or a token into code.
5. **No mock as a fallback.** Mocks are for tests only, built from the contract. Production code never falls back to fake data, another host, or a guessed endpoint when a call fails.
6. **No hidden failures.** The widget's own API functions swallow errors and return an empty value; an integration layer for someone else's UI must not. Every failed call reaches the UI as an error. Never report success after a failure.
7. **No secrets in page code.** The widget token is public by design. Nothing else (JWT signing keys, account auth keys) goes into a page or bundle.
8. **Say what you verified.** Report only checks you ran, and label each test as mocked or real.

## Workflow

1. **Step 0** above.
2. **Understand the request**: where the code will run (framework, bundler, plain page), and which parts of the chat logic are in scope (loading and identity, conversations list, history, sending, attachments, typing, read receipts, feedback, pre-chat details).
3. **Collect what is needed**, one question at a time, skipping anything already known: the widget token and its environment's hosts (`references/environments.md`), and which visitor identity fields the page can pass. Ask about design, colours and layout only when the request asks for UI (Scope above); then ask before designing anything.
4. **Check every item against the generated references** and list anything requested that is not there. Resolve that with the user before writing code.
5. **Plan** (files, which calls and events are used, tests) and wait for approval.
6. **Build** the integration layer as `references/integration-paths.md` describes, starting from `templates/hello-chat-client.js`, with voice calling and the video-call join wired as Scope describes. If the request asks for UI, build it now on the answers you collected. Hand over the description of what the integration exposes, using `references/client-contract.md`.
7. **Write the version marker**: `node <this skill's folder>/scripts/write-marker.mjs --project <project root> --integration <path of the copied hello-chat-client.js>`. It creates `.msg91/chat-widget.json` (skill, widget type, version, the version and release-notes URLs, a checksum of the integration file; no token, no widget id); tell the user to commit it.
8. **Test and report** with `references/testing-and-delivery.md`.

## Updating an existing integration

Only the integration layer is ever updated: the copied `hello-chat-client.js` (and nothing else). The user's UI, their wrapper (hook, service, store) and their configuration are theirs; do not rewrite them.

Nothing updates by itself: not this skill, not a generated integration. An update happens only when the user asks for it after the check.

1. Read the releases between the project's version and the latest: the output of `scripts/check-version.mjs` and the published release notes (`https://blacksea.msg91.com/skill/CHANGELOG.md`). For a release marked required, follow its migration steps exactly and explain them to the user first.
2. If the script reports the integration file as unchanged since it was generated, replace it with the current `templates/hello-chat-client.js`.
3. If it reports the file as modified by hand, do not overwrite it. Show the user the differences between their file and the new template, propose how to carry their changes over, and ask before changing anything.
4. If a release changed a method, state field or event the UI uses (the release's `update_steps` say so), list exactly what the user's own code has to change. Do not make UI changes yourself.
5. Run the tests of `references/testing-and-delivery.md` that apply, then run `scripts/write-marker.mjs` again so the marker carries the new version.
6. Tell the user what was updated, what was left alone, and what they have to do.

## Final check before saying it is done

- No UI was written or changed.
- Every API call and socket event used is in the generated references; anything missing was reported, not invented.
- No setting is fixed in code; no mock, stub or alternative endpoint is reachable from production code.
- Every failure reaches the caller.
- The user has the list of methods, state and events their UI can use.
- The user was told which contract `sourceHash` was used and whether it was checked.
- `.msg91/chat-widget.json` was written or refreshed, and the user knows it is what later version checks read.
- Tests run are listed with real or mocked labels; anything not run is named with the reason.
