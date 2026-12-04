<!-- GENERATED FILE. Do not edit by hand.
     Rendered from contract.json, which is published by Walkover-Web-Solution/chat-widget (contract 7304e6ef2b3e7c21).
     Refresh: npm run skill:sync -- --source <chat-widget checkout> -->

# Chat widget API contract

Every HTTP call and socket the widget makes, read from its source. It is derived from the client code, not from a backend specification: a field listed here is one the client sends or reads. Do not use an endpoint, parameter, header, socket event or response field that is absent from this file.

Contract id: sourceHash `7304e6ef2b3e7c21` (`source.sourceHash` in `contract.json`).

## Base URLs and environment variables

The hosts are not in the repository. They come from build-time environment variables; see `../environments.md` for what is known about their values.

| Env var | Read in |
| --- | --- |
| `NEXT_PUBLIC_MSG91_HOST_URL` | `config/regionConfig.ts` |
| `NEXT_PUBLIC_MW_EVENTS_URL` | `utils/middlewareExperiments.ts` |
| `NEXT_PUBLIC_MW_KEY` | `utils/middlewareExperiments.ts` |
| `NEXT_PUBLIC_NOTIFICATOIN_SOCKET_URL` | `hooks/notifications/notificationSocketManager.ts` |
| `NEXT_PUBLIC_PUSH_NOTIFICATION_URL` | `config/helloApi.ts` |
| `NEXT_PUBLIC_SOCKET_URL` | `config/regionConfig.ts` |

## HTTP clients

- `helloInterceptor`: none added by the client; each call sets its own `authorization` header.

## Region routing

- `config/regionConfig.ts` holds the Hello REST base URL (`getHelloHostUrl()`, default env `NEXT_PUBLIC_MSG91_HOST_URL`) and the chat socket URL (`getSocketUrl()`, default env `NEXT_PUBLIC_SOCKET_URL`). Both are read at call time, never cached.
- The routing-region call runs before every other call. Its response fields `region_url`, `socket_url` replace those two URLs for the rest of the session (`setRegionUrls(nextRegionUrl?: string \| null, nextSocketUrl?: string \| null)`); a changed URL rebuilds the chat socket and keeps its channels. If the call fails the defaults stay.

## config/helloApi.ts

- `HELLO_HOST_URL` = env `NEXT_PUBLIC_MSG91_HOST_URL` (getHelloHostUrl() in config/regionConfig.ts; replaced by the routing-region response); with `?env=stage` on the iframe URL the code uses `https://stageapi.phone91.com`.
- `PUSH_NOTIFICATION_URL` = env `NEXT_PUBLIC_PUSH_NOTIFICATION_URL`.

### POST {HELLO_HOST_URL}/anonymous-client-details/

- Function: `registerAnonymousUser()`; client: `helloInterceptor`.
- Headers set by the call: `authorization` = `getLocalStorage('WidgetId')`.
- Response fields read (under `response.data`): `data`, `data.uuid`, `message`.
- On failure: shows a toast, returns null.

### GET {HELLO_HOST_URL}/jwt-token/

- Function: `getJwtToken()`; client: `helloInterceptor`.
- Headers set by the call: `authorization` = `getAuthorization()`.
- Response fields read (under `response.data`): `data.jwt_token`, `message`.
- On failure: shows a toast, returns null.

### POST {HELLO_HOST_URL}/pubnub-channels/list/

- Function: `getAllChannels()`; client: `helloInterceptor`.
- Headers set by the call: `authorization` = `authorization`.
- Body keys (`key?` = sent only in some cases, `...x` = spread, read the function): `name`, `mail`, `number`, `unique_id`, `user_data`, `anon_client_uuid?`, `...getMergeParams()`.
- Response fields read (under `response.data`): `customer_mail`, `customer_name`, `customer_number`, `message`, `pseudo_name`, `uuid`.
- On failure: shows a toast, returns [].

### POST {HELLO_HOST_URL}/agent-team/

- Function: `getAgentTeamApi()`; client: `helloInterceptor`.
- Headers set by the call: `authorization` = `getAuthorization()`.
- Body keys (`key?` = sent only in some cases, `...x` = spread, read the function): `user_data`.
- Response fields read (under `response.data`): `message`.
- On failure: shows a toast, returns [].

### POST {HELLO_HOST_URL}/chat-bot/welcome/get-welcome/

- Function: `getGreetingQuestions()`; client: `helloInterceptor`.
- Headers set by the call: `authorization` = `authorization`.
- Body keys (`key?` = sent only in some cases, `...x` = spread, read the function): `company_id`, `bot_id`.
- Response fields read (under `response.data`): `data`, `message`.
- On failure: shows a toast, returns [].

### GET {HELLO_HOST_URL}/chat-gpt/greeting/

- Function: `getGreetingQuestions()`; client: `helloInterceptor`.
- Query: `company_id`, `bot_id`.
- Headers set by the call: `authorization` = `authorization`.
- Response fields read (under `response.data`): `data`, `message`.
- On failure: shows a toast, returns [].

### PUT {HELLO_HOST_URL}/v2/client/{clientId}

- Function: `saveClientDetails()`; client: `helloInterceptor`.
- Headers set by the call: `authorization` = `getAuthorization()`.
- Body keys (`key?` = sent only in some cases, `...x` = spread, read the function): `(variable) payload`.
- Response fields read (under `response.data`): `data`, `message`.
- On failure: shows a toast, returns null.

### POST {HELLO_HOST_URL}/get-history/

- Function: `getHelloChatHistoryApi()`; client: `helloInterceptor`.
- Headers set by the call: `authorization` = `getAuthorization()`; `content-type` = `"application/json"`.
- Body keys (`key?` = sent only in some cases, `...x` = spread, read the function): `channel`, `origin`, `page_size`, `start_from`, `user_data`.
- Response fields read (under `response.data`): `message`.
- On failure: shows a toast, returns null.

### POST {HELLO_HOST_URL}/get-history/

- Function: `getFullMessageApi()`; client: `helloInterceptor`.
- Headers set by the call: `authorization` = `getAuthorization()`; `content-type` = `"application/json"`.
- Body keys (`key?` = sent only in some cases, `...x` = spread, read the function): `channel`, `message_id`, `origin`, `user_data`.
- Response fields read (under `response.data`): `message`.
- On failure: shows a toast, returns null.

### POST {HELLO_HOST_URL}/v3/get-history/

- Function: `getFullMessageV3Api()`; client: `helloInterceptor`.
- Headers set by the call: `authorization` = `getAuthorization()`; `content-type` = `"application/json"`.
- Body keys (`key?` = sent only in some cases, `...x` = spread, read the function): `channel`, `message_id`, `origin`, `page_size`, `start_from`, `user_data`.
- Response fields read (under `response.data`): `message`, `message.message.content`.
- On failure: shows a toast, returns null.

### POST {HELLO_HOST_URL}/routing-region/

- Function: `getRoutingRegion()`; client: `helloInterceptor`.
- Headers set by the call: `authorization` = ``${getLocalStorage('WidgetId')}``; `content-type` = `"application/json"`.
- Body keys (`key?` = sent only in some cases, `...x` = spread, read the function): `user_data`.
- Response fields read (under `response.data`): none.
- On failure: returns null.

### POST {HELLO_HOST_URL}/widget-info/

- Function: `initializeHelloChat()`; client: `helloInterceptor`.
- Headers set by the call: `authorization` = ``${getLocalStorage('WidgetId')}``; `content-type` = `"application/json"`.
- Body keys (`key?` = sent only in some cases, `...x` = spread, read the function): `user_data`.
- Response fields read (under `response.data`): none.
- On failure: shows a toast, returns null.

### POST {HELLO_HOST_URL}/v2/send/

- Function: `sendMessageToHelloApi()`; client: `helloInterceptor`.
- Headers set by the call: `authorization` = `getAuthorization()`; `content-type` = `"application/json"`.
- Body keys (`key?` = sent only in some cases, `...x` = spread, read the function): `type`, `widget_msg_id`, `trial_company_id?`, `message_type`, `content`, `channelDetail?`, `chat_id`, `replied_on?`, `bot_id?`, `bot_type?`, `session_id?`, `conversations?`, `user_data`, `sessionVariables`.
- Response fields read (under `response.data`): `data`, `data.uuid`.
- On failure: shows a toast, returns null.

### POST {HELLO_HOST_URL}/v2/upload/

- Function: `uploadAttachmentToHello()`; client: `helloInterceptor`.
- Query: `type`, `inbox_id`.
- Headers set by the call: `authorization` = `getAuthorization()`; `content-type` = `'multipart/form-data'`.
- Body keys (`key?` = sent only in some cases, `...x` = spread, read the function): `(variable) formData`.
- Response fields read (under `response.data`): none.
- On failure: shows a toast, returns null.

### GET {HELLO_HOST_URL}/web-rtc/get-client-token/

- Function: `getClientToken()`; client: `helloInterceptor`.
- Headers set by the call: `authorization` = `getAuthorization()`.
- Response fields read (under `response.data`): `data`, `data.jwt_token`.
- On failure: shows a toast, returns null.

### GET {HELLO_HOST_URL}/web-rtc/get-call-token/

- Function: `getCallToken()`; client: `helloInterceptor`.
- Query: `channel`.
- Headers set by the call: `authorization` = `getAuthorization()`.
- Response fields read (under `response.data`): `data`, `data.jwt_token`.
- On failure: shows a toast, returns null.

### PUT {HELLO_HOST_URL}/add-domain/

- Function: `addDomainToHello()`; client: `helloInterceptor`.
- Headers set by the call: `authorization` = `getAuthorization()`; `content-type` = `'application/json'`.
- Body keys (`key?` = sent only in some cases, `...x` = spread, read the function): `dom`, `user_data`, `event_data`.
- Response fields read (under `response.data`): none.
- On failure: returns null.

### DELETE {HELLO_HOST_URL}/read-receipt/{channelId}

- Function: `deleteReadReceipt()`; client: `helloInterceptor`.
- Headers set by the call: `authorization` = `getAuthorization()`; `content-type` = `'application/json'`.
- Response fields read (under `response.data`): none.
- On failure: shows a toast, returns null.

### POST {HELLO_HOST_URL}/receive-feedback/

- Function: `submitFeedback()`; client: `helloInterceptor`.
- Headers set by the call: `authorization` = `getAuthorization()`; `content-type` = `'application/json'`.
- Body keys (`key?` = sent only in some cases, `...x` = spread, read the function): `feedback_msg`, `rating`, `token`, `type`, `id`, `user_data`.
- Response fields read (under `response.data`): none.
- On failure: shows a toast, returns null.

### POST {PUSH_NOTIFICATION_URL}/add-user-fcm-token/

- Function: `subscribeForFCMPushNotification()`; client: `helloInterceptor`.
- Headers set by the call: `authorization` = `jwtToken`; `content-type` = `'application/json'`.
- Body keys (`key?` = sent only in some cases, `...x` = spread, read the function): `(variable) data`.
- Response fields read (under `response.data`): none.
- On failure: rethrows.

## Sockets

### hooks/socketManager.js

- Library: `socket.io-client`; URL from env `NEXT_PUBLIC_SOCKET_URL` unless region routing replaced it (`?env=stage`: `https://stagechat.phone91.com`).
- Connect options: `{ auth: { token: jwtToken }, transports: ['websocket', 'polling'], reconnection: true, timeout: 20000, autoConnect: true, }`.
- Emits: `subscribe`, `unsubscribe`. Listens to: `connect`, `disconnect`, `reconnect`, `connect_error`.

### hooks/notifications/notificationSocketManager.ts

- Library: `socket.io-client`; URL from env `NEXT_PUBLIC_NOTIFICATOIN_SOCKET_URL` (`?env=stage`: `https://notifications.phone91.com`).
- Connect options: `{ auth: { token: jwtToken }, transports: ['websocket', 'polling'], reconnection: true, timeout: 20000, autoConnect: true, }`.
- Emits: `subscribe`, `unsubscribe`. Listens to: `connect`, `disconnect`, `connect_error`.

### hooks/socketEventHandler.ts

- Channel events handled: `NewPublish`, `Typing`.
- Message `type` values handled: `chat`, `assign`, `feedback`, `block`, `new-channel`, `update`, `typing`, `not-typing`.

### components/Interface-Chatbot/Messages/MessageType.ts

- Message content types (`message_type`) the widget handles specially: `video_call`, `interactive`, `attachment`, `text-attachment`, `feedback`, `pushNotification`.
- Video call: a message of type `video_call` carries a meeting link in `content.text` and an expiry time in `content.expiration_time` (milliseconds). The widget opens the link in a new tab (`_blank`) and disables it after expiry. There is no video call started from the widget.

## Hello flow details

Read from the code that calls the API functions above (`components/Chatbot/hooks`, `hooks/`, `types/`).

- Authorization header: the widget token alone (`authorization: <WidgetId>`) before a client id exists and for routing-region, widget-info and anonymous registration; otherwise ``${widgetId}:${clientId}`` where the client id is k_clientId, else a_clientId.
- Stored values (keys): `HelloCallToken`, `HelloClientToken`, `JwtTokenForSocket`, `WidgetId`, `a_clientId`, `client`, `k_clientId`, `userData`.
- `user_data`: the stored user data without falsy values and without `name`.
- History page size: 30; `start_from` is 1-based.
- Send `message_type` values: `text`, `voice_call`, `attachment`, `text-attachment`.
- `channelDetail` keys (sent only for a new chat or a demo widget): `call_enabled`, `uuid`, `unique_id`, `country`, `pseudo_name`, `presence_channel`, `country_iso2`, `chatInputSubmitted`, `is_blocked`, `customer_name`, `customer_number`, `customer_mail`, `team_id`, `new`, `channel_hex`.
- Send response fields the caller reads (under `response.data.data`): `channel`, `id`, `presence_channel`.
- New chat: the client proposes a channel id ``ch-comp-${companyId}.${uuid}``, subscribes to it before sending and waits at most 2000 ms for that subscription.
- Channel list response fields (type `ChannelListData`): `customer_name`, `customer_number`, `customer_mail`, `unique_id`, `uuid`, `channels`, `call_enabled`, `country`, `country_iso2`, `presence_channel`, `pseudo_name`, `city`, `region`, `ip`; each channel: `id`, `channel`, `team_id`, `assigned_to`, `is_closed`, `unread_count`, `widget_unread_count`, `cc_unread_count`, `assigned_id`, `assigned_type`, `last_message`, `total_message_count`, `is_peer_channel`, `is_blocked`, `peer_unread_count`, `channel_peers`.
- Chat socket channels: the user channel ``ch-comp-${company_id}-${clientId}``, plus channels[].channel of the channel list, widget-info event_channels[].
- Notification socket channel: ``ch-comp-${company_id}.${uuid}``.
- Typing emits: events `typing`, `not-typing`, payload keys `channel`, `data` with `data` keys `action`, `channel`; `channel` is the widget-info event_channels[] entry that contains "typing".
- `NewPublish` payload: `response` with `company_id`, `id`, `message`, `timetoken`; message fields read: `assignee_id`, `assignee_type`, `cc_unread_count`, `channel`, `channel_details`, `chat_id`, `client_id`, `client_sender_id`, `content`, `created_at`, `current`, `customer_name`, `id`, `last_message`, `message_type`, `new_event`, `ticket_id`, `timetoken`, `type`, `value`, `widget_unread_count`. Own message: chat_id present and (client_sender_id missing or equal to this client id). A `voice_call` message is shown only with `content.status` `ringing`, `in-progress`, `completed`, `complete`, `ended`, `no_answer`, `failed`, `busy`, `canceled`, `cancelled`, `rejected`.
- `Typing` payload fields read: `channel`, `type`, `action`.

## `POST /widget-info/` fields the widget reads

These are the widget settings that come from the dashboard. A field of the response that is not listed is not used by production.

| Field | Read in |
| --- | --- |
| `bot_id` | `components/Chatbot/hooks/useHelloEffects.ts` |
| `bot_type` | `components/Chatbot/hooks/useHelloEffects.ts` |
| `company_id` | `components/Chatbot/hooks/useHelloEffects.ts`, `components/Chatbot/hooks/useHelloIntegration.ts`, `hooks/HELLO/eventHandlers/embeddingScript/embeddingScriptEventHandler.ts`, `hooks/notifications/notificationSocket.ts`, `hooks/socket.js` |
| `demo_widget` | `components/Chatbot/hooks/useHelloEffects.ts`, `components/Chatbot/hooks/useHelloIntegration.ts` |
| `event_channels` | `hooks/socket.js`, `hooks/socketEventEmitter.ts` |
| `feedback_text` | `components/Hello/RenderHelloFeedbackMessage.tsx` |
| `hide_launcher` | `components/Chatbot/hooks/useHelloEffects.ts` |
| `inbox_id` | `components/Interface-Chatbot/ChatbotTextField.tsx` |
| `launch_widget` | `components/Chatbot/hooks/useHelloEffects.ts` |
| `logo.path` | `components/Hello/RenderHelloFeedbackMessage.tsx` |
| `primary_color` | `components/Chatbot/hooks/useHelloEffects.ts` |
| `show_msg91` | `components/Interface-Chatbot/ChatbotDrawer.tsx` |
| `show_widget_form` | `components/Chatbot/Chatbot.tsx`, `components/Chatbot/hooks/useHelloIntegration.ts` |
| `tagline` | `components/Interface-Chatbot/ChatbotDrawer.tsx` |
| `team.id` | `components/Chatbot/hooks/useReduxManagement.ts` |
| `teams.id` | `components/Chatbot/hooks/useHelloEffects.ts` |
| `voice_call_widget` | `components/Chatbot/hooks/useHelloEffects.ts`, `components/Interface-Chatbot/CallButton.tsx`, `components/Interface-Chatbot/ChatbotDrawer.tsx` |
