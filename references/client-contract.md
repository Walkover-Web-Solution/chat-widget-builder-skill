# What the integration layer exposes, and the rules behind it

This is the interface between `../templates/hello-chat-client.js` and the user's UI. Requests, payload keys and socket events are in `generated/api-contract.md`; this file says what they mean for the code that calls the client. Give the user this description (with the wrapper's names, if you wrapped the client) as the hand-over.

## Creating the client

`createHelloChatClient(options)`:

| Option | Required | Meaning |
| --- | --- | --- |
| `widgetToken` | yes | The widget token from the MSG91 Hello dashboard |
| `helloHostUrl`, `socketUrl` | yes | Hosts of the widget's environment (`environments.md`). The region returned by the API replaces them at run time |
| `io` | yes | The `io` function of `socket.io-client`, supplied by the host project |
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
| `sendMessage({ text, attachments, chatId, channelId, teamId, repliedOn, widgetMsgId })` | Sends a message | Existing chat: pass its `chatId` and `channelId`. Neither: starts a new chat. Rejects on failure; returns `widgetMsgId`, `chatId`, `channel` |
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
| `reconnected` | `channel` | The socket reconnected by itself. Messages sent meanwhile are not replayed: call `fetchHistory` for the open thread |

## Rules the UI must respect

1. **Settings are live.** Everything dashboard-controlled comes from `state.widgetInfo` after each `load()`. Do not copy values out of it into constants.
2. **Region first.** `load()` asks for the region before anything else, and every later call and the socket use it. Do not call an endpoint before `load()` has resolved.
3. **Identity.** An anonymous visitor gets a client id on load; after their first message the server may issue another, and a login can merge the anonymous chats into the user's. The client stores these ids under the same keys as the widget, so both can share a browser. Do not manage client ids in UI code.
4. **Authorization.** Before a client id exists the header is the widget token; afterwards it is the token and the client id. The client handles it.
5. **Sending is HTTP; the socket only delivers.** A reply can arrive before the send call returns, which is why a new chat subscribes to its proposed channel first. The server may answer with a different channel: use the one returned.
6. **A visitor's name may be made up.** The server invents a name for anonymous visitors; the client reports `client.name` only when the server marks it as real.
7. **Failures are not empty results.** Every method rejects and `onError` fires. Show the failure; never show a message as sent when `sendMessage` rejected.
8. **No timeouts or retries** exist in the widget beyond the socket's own reconnection. Do not add retries against other hosts.

## Not in the client

Voice calls, push notifications and the notification socket, page and event tracking, co-browsing, demo (trial bot) widgets, and expanding truncated messages. `load()` refuses a demo widget with an error. Each of these is part of the widget (see `generated/api-contract.md`), but is left out of the template; see `integration-paths.md` for how to add one.
