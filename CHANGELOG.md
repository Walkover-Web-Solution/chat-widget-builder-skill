# Chat Widget Builder skill: release notes

Releases of the chat-widget-builder skill and of the widget API it integrates with, newest first. This file is published with the widget at `<origin of chat-widget.js>/skill/CHANGELOG.md`. The same releases, in the form the MSG91 panel and `check-version.mjs` read, are in `version.json` next to it.

Each release says whether it affects integrations generated earlier, whether they must be updated to keep working, and how to update. An update never changes your UI or your own code: it replaces only the integration file the skill added, and asks first if you edited that file.

## 2.3.0 - 2026-12-04

Design on request, calls set up by default, and more voice-call statuses.

- The skill now builds the chat UI when the request asks for a design: it first asks about colours and look, then builds on the integration. Without such a request it stays backend-only.
- Calls no longer need a second request: voice calling is wired by default and follows the dashboard setting (on: it works; off: no call control and no call request), and the agent's video-call link gets a join action.
- Voice-call records: the widget now shows records with the statuses ringing, in-progress, completed, complete, ended, no_answer, failed, busy, canceled, cancelled and rejected (before: completed, no_answer, in-progress), and treats completed, complete and ended as the end of the call. The integration follows and emits a voice-call-ended event.

Affects widgets generated earlier: yes. Update required for them to keep working: no.

To update:

1. Replace your project's copy of hello-chat-client.js with the new one. If check-version says you edited it, merge instead of overwriting.
2. If your UI lists call records, it will now also receive failed, busy, cancelled and rejected calls; show them like the others.
3. Optional: on the voice-call-ended event, reload the open conversation's history, as the widget does.

## 2.2.0 - 2026-12-03

Video calls: the meeting link an agent sends is now part of the contract and the integration reports it.

- Video call in Hello chat is a meeting link ("Meet") that the agent sends as a message of type video_call. The integration now recognises it and gives the UI the link and its expiry time, so the UI can offer a join action that opens the link in a new tab, as the widget does.
- The contract now lists the message content types the widget handles specially: video_call, interactive, attachment, text-attachment, feedback, pushNotification.
- Not included, because the widget and its calling library do not have it: a video call started by the visitor, or video inside the widget. The calling library (msg91-webrtc-call) sends audio only.

Affects widgets generated earlier: yes. Update required for them to keep working: no.

To update:

1. Replace your project's copy of hello-chat-client.js with the new one. If check-version says you edited it, merge instead of overwriting.
2. In your UI, handle the video-call event: show a join action that opens event.link in a new tab, and disable it once event.expired is true.
3. Nothing else changes. Projects that do not need video calls keep working without this update.

## 2.1.0 - 2026-12-02

Messages after the first one now go to the same chat, and voice calling is available.

- Fixed: the integration file opened a new chat for every message, so the first message was sent and later ones failed with a server error. It now keeps the current chat, as the widget does, and continues it.
- sendMessage needs only the text. New: state.currentChat, openChat() to continue an existing conversation, startNewChat() and the newChat option to start another one on purpose.
- Voice calling: when the dashboard enables it (voice_call_widget), the integration can start, answer, reject, mute and end calls. It needs the msg91-webrtc-call package passed in as options.webrtc.

Affects widgets generated earlier: yes. Update required for them to keep working: yes.

To update:

1. Replace your project's copy of hello-chat-client.js with the new one. If check-version says you edited it, merge instead of overwriting.
2. In your UI, call sendMessage with the text only. Remove any code that passes no chat id on purpose or that starts a chat for each message; use startNewChat() only when the visitor asks for a new conversation.
3. For voice calls: install msg91-webrtc-call, pass its default export as options.webrtc, show a call control only while state.voice.ready is true, and play the mediaStream of the voice-connected event in an audio element.
4. Run your integration tests and record the new version in .msg91/chat-widget.json.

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
