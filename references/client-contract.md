# What the integration layer exposes, and the rules behind it

This is the interface between `../templates/hello-chat-client.js` and the user's UI. Requests, payload keys and socket events are in `generated/api-contract.md`; this file says what they mean for the code that calls the client. Give the user this description (with the wrapper's names, if you wrapped the client) as the hand-over.

## Creating the client

`createHelloChatClient(options)`:

| Option | Required | Meaning |
| --- | --- | --- |
| `widgetToken` | yes | The widget token from the MSG91 Hello dashboard |
| `helloHostUrl`, `socketUrl` | yes | Hosts of the widget's environment (`environments.md`). The region returned by the API replaces them at run time |
| `io` | yes | The `io` function of `socket.io-client`, supplied by the host project |
| `webrtc` | for voice calls | The default export of the `msg91-webrtc-call` package, supplied by the host project. Without it everything else works and `voice.ready` stays false |
| `webrtcEnvironment` | no | Second argument of that library. The widget passes `'test'`, and `'prod'` only on its stage switch; the default here is `'test'` |
| `user` | no | `unique_id`, `mail`, `number`, `name`, `user_jwt_token` of a known visitor. Without `unique_id`, `mail` or `number` the visitor is anonymous |
| `variables` | no | Values sent with each message as `sessionVariables` |
| `mergeParams` | no | `flow_origin` and `integration`; sent only when both are set |
| `onChange(state)` | no | Called on every state change |
| `onEvent(event)` | no | Called for real-time events |
| `onError(error)` | no | Called for every failed call (`HelloApiError`: `call`, `status`, `message`, `body`) |

## Methods

| Method | What it does | Rules |
| --- | --- | --- |
| `load()` | Runs the init sequence: region, widget settings, identity, token, socket, greeting, teams, channel list | Call it every time the chat is mounted or opened afresh; settings are never cached. Resolves with the state; on failure `phase` is `load-error` |
| `fetchChannels()` | Refreshes the conversation list and the visitor's details | Also done by `load()` and after the first message of a new chat |
| `fetchHistory(channelId, skip)` | One page of a thread | `skip` is the number of messages already loaded. `hasMore` is true when a full page came back |
| `sendMessage({ text, attachments, teamId, repliedOn, widgetMsgId, newChat, chatId, channelId })` | Sends a message to the current chat (`state.currentChat`) | Just call it with `text`. The first message starts a chat and makes it current; every later call continues it. Start another chat only on purpose: `newChat: true` or `startNewChat()`. `chatId` and `channelId` send to one specific existing chat. Rejects on failure; returns `widgetMsgId`, `chatId`, `channel` |
| `openChat({ chatId, channelId })` | Makes an existing conversation (an item of `state.channels`: `id`, `channel`) the current chat | Use it when the visitor picks a conversation from a list, or to continue their last one after a reload |
| `startNewChat()` | Clears the current chat | The next `sendMessage` starts a new conversation |
| `startVoiceCall()` | Starts a voice call in the current chat | Only when `state.voice.ready`. Asks for the microphone, sends a voice-call message, then dials with the token that message returns. Rejects when the microphone is refused, a call is already running, or no call token came back |
| `answerCall()`, `rejectCall()`, `endCall()`, `toggleMute()` | Control the call in `state.voice` | |
| `uploadAttachment(file)` | Uploads one file | Put the result in `attachments` of the next `sendMessage` |
| `saveClientDetails(data)` | Saves visitor details, for example from a pre-chat form | Returns `null` without a request when there is no client id yet |
| `markRead(channelId)` | Clears the unread state of a thread | The widget calls it about a second after a thread is open and visible |
| `submitFeedback({ feedbackMsg, rating, token, id })` | Answers a feedback request | `token` and `id` come from the feedback message |
| `setTyping(channelId, typing)` | Tells the other side the visitor is typing | Sent once per burst; send `false` after a pause and on send |
| `setActiveChannel(channelId)` | Records which thread is open | Returned in the `reconnected` event |
| `getState()`, `getClientId()`, `destroy()` | | `destroy()` closes the socket |

## State

| Field | Meaning |
| --- | --- |
| `phase` | `idle`, `loading`, `ready`, `load-error` |
| `error` | Message of the failure that stopped `load()` |
| `widgetInfo` | The `widget-info` response as returned. The fields the widget itself reads are listed in `generated/api-contract.md`; build only on those |
| `client` | `uuid`, `unique_id`, `presence_channel`, and `name`, `number`, `mail` when the server knows them |
| `channels` | The conversation list as returned |
| `hasChats` | False when the list is empty or holds only the placeholder channel whose `id` is `null` |
| `greeting` | Bot greeting (`text`, `options`) when the widget has a bot of type `lex` or `chatgpt` |
| `agentTeams` | Team and agent names, when loaded |
| `connected` | Whether the socket is connected |
| `currentChat` | `chatId` and `channelId` of the chat messages go to; both `null` before the first message. Kept across `load()` calls on the same client object, not across page reloads |
| `voice` | `enabled`: the dashboard setting (`voice_call_widget`). `ready`: a call can be started. `reason`: why not, when it is not. `state`: `idle`, `ringing`, `connected`, `rejoined`. `direction`: `incoming` or `outgoing`. `muted`, `callId` |

## Events

| `type` | Fields | Meaning |
| --- | --- | --- |
| `message` | `channel`, `own`, `message` | A message arrived. `own` is true for the echo of the visitor's own message (match it to the pending one by `widget_msg_id`) |
| `unread` | `channel` | A message from the other side arrived; count it if that thread is not open |
| `typing` | `channel`, `typing` | The other side started or stopped typing |
| `assigned` | `channel`, `assigned_type`, `assignee_id` | The conversation was assigned (bot, agent, team) |
| `channel-closed` / `channel-reopened` | `channel` | A feedback request closes a conversation; a new message reopens it |
| `blocked` | `channel`, `blocked` | A peer conversation was blocked or unblocked |
| `channel-added` | `channel`, `message` | A new conversation was opened for this visitor; the list is being refreshed |
| `client-id-changed` | `clientId` | The server replaced the visitor's client id |
| `video-call` | `channel`, `messageId`, `link`, `expiresAt`, `expired` | The agent sent a video call: a meeting link. Offer a join action that opens `link` in a new tab, and disable it once it has expired. It also arrives as a normal `message` |
| `voice-play-ringtone` / `voice-stop-ringtone` | | Start or stop your ringtone (an incoming call rings) |
| `voice-call-ended` | `channel` | A call record in the open conversation reported the call as over. The widget reloads that conversation's history here |
| `voice-connected` | `mediaStream` | The call's audio: attach it to an `<audio autoplay>` element |
| `reconnected` | `channel` | The socket reconnected by itself. Messages sent meanwhile are not replayed: call `fetchHistory` for the open thread |

## Rules the UI must respect

1. **Settings are live.** Everything dashboard-controlled comes from `state.widgetInfo` after each `load()`. Do not copy values out of it into constants.
2. **Region first.** `load()` asks for the region before anything else, and every later call and the socket use it. Do not call an endpoint before `load()` has resolved.
3. **Identity.** An anonymous visitor gets a client id on load; after their first message the server may issue another, and a login can merge the anonymous chats into the user's. The client stores these ids under the same keys as the widget, so both can share a browser. Do not manage client ids in UI code.
4. **Authorization.** Before a client id exists the header is the widget token; afterwards it is the token and the client id. The client handles it.
5. **Sending is HTTP; the socket only delivers.** A reply can arrive before the send call returns, which is why a new chat subscribes to its proposed channel first. The server may answer with a different channel: use the one returned.
6. **A visitor's name may be made up.** The server invents a name for anonymous visitors; the client reports `client.name` only when the server marks it as real.
7. **Failures are not empty results.** Every method rejects and `onError` fires. Show the failure; never show a message as sent when `sendMessage` rejected.
8. **One chat at a time, like the widget.** Do not pass ids to `sendMessage` for the normal case and never start a chat per message: the client keeps the current chat. A UI that opened a new chat for every message is the mistake this rule exists for; the backend answers such sends with an error.
9. **Voice calling follows the dashboard.** Offer a call control only while `state.voice.ready` is true, and show `state.voice.reason` nowhere to the visitor (it is for the developer). When `voice.enabled` is true but `ready` is false, the usual cause is that `webrtc` was not passed. Voice is off for merged widgets and peer conversations, as in the widget.
10. **Video calls are meeting links from the agent.** The widget has no video call that the visitor starts and no video inside the widget, and the calling library sends audio only; do not build either. For a `video_call` message (live or from history, use the exported `videoCallInfo(message)`) show a join action that opens the link in a new tab, as the widget does, and treat it as expired after `expiresAt`. Voice calls (`startVoiceCall`) are a separate feature.
11. **No timeouts or retries** exist in the widget beyond the socket's own reconnection. Do not add retries against other hosts.

## Not in the client

Push notifications and the notification socket, page and event tracking, co-browsing, demo (trial bot) widgets, and expanding truncated messages. `load()` refuses a demo widget with an error. Each of these is part of the widget (see `generated/api-contract.md`), but is left out of the template; see `integration-paths.md` for how to add one.
