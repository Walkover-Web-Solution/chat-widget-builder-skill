<!-- GENERATED FILE. Do not edit by hand.
     Source: Walkover-Web-Solution/chat-widget@test (sourceHash f8410a43c86c3456, a hash of everything extracted from the source).
     Regenerate: npm run skill:sync -- --source <chat-widget checkout> -->

# Embed scripts and the page <-> iframe messages

What a host page can call, pass and receive. Anything not listed here is not part of the widget.

## public/chat-widget.js

- Globals it defines: `__HELLO_WIDGET_LOADED__`, `chatWidget`, `initChatWidget`.
- Methods (on `window.chatWidget[<subdomain>]`): `initChatWidget(data, delay = 0)`, `SendDataToBot(data)`, `addCustomData(data)`, `modifyCustomData(data)`, `addUserEvent(data)`, `open(id = "")`, `openWithMessage(message = "", autoSend = true, alwaysNewChat = true)`, `close()`, `hide()`, `show()`, `toggleWidget()`, `handlePushNotification(data)`, `showTicket(id)`, `getTicketUnreadCount(id)`, `shutdown()`.
- Default layout config: `{ type: 'popup', height: 'min(724px, calc(100% - 40px))', heightUnit: '', width: '440', widthUnit: 'px', buttonName: '' }`.
- Option keys the script itself reads: `askAi`, `config`, `hideCloseButton`, `hide_launcher`, `iconColor`, `icon_bottom_margin`, `icon_position`, `isMobileSDK`, `launch_widget`, `parentId`, `previewLinks`, `starter_question`, `starter_question_text`, `variables`.
- Messages it handles from the iframe: `MINIMIZE_CHATBOT`, `CLOSE_CHATBOT`, `OPEN_CHATBOT`, `ENTER_FULL_SCREEN_CHATBOT`, `EXIT_FULL_SCREEN_CHATBOT`, `interfaceLoaded`, `initializeHelloChat_failed`, `hide_widget`, `launch_widget`, `downloadAttachment`, `setDataInLocal`, `uuid`, `PUSH_NOTIFICATION`, `LAUNCHER_MESSAGE_PREVIEW`, `ENABLE_DOMAIN_TRACKING`, `SET_BADGE_COUNT`, `SHOW_STARTER_QUESTION`, `HIDE_STARTER_QUESTION`, `TICKET_UNREAD_COUNT`, `RELOAD_PARENT`.
- Messages it sends to the iframe: `ADD_COBROWSE_SCRIPT`, `parent-route-changed`, `CHATBOT_OPEN`, `CHATBOT_CLOSE`, `STARTER_QUESTION_OPTION_CLICKED`, `helloData`, `helloRunTimeData`, `askAi`, `SET_VARIABLES_FOR_BOT`, `UPDATE_USER_DATA_SEGMENTO`, `ADD_USER_EVENT_SEGMENTO`, `SEND_INITIAL_MESSAGE`, `SHOW_TICKET`, `GET_TICKET_UNREAD_COUNT`, `SHUTDOWN_CHATBOT`, `OPEN_WITH_NOTIFICATION`.

## Inside the iframe

- Keys read from the `helloData` message (the object passed to `initChatWidget`): `mail`, `name`, `number`, `sdkConfig`, `unique_id`, `user_jwt_token`, `variables`, `widgetToken`. Every other key is stored as-is and sent on as runtime data.
- Keys read from the `helloRunTimeData` message (`SendDataToBot` and later `initChatWidget` data): `fullScreen`, `show_widget_form`, `tagline`, `themeColor`, `variables`.
- `sdkConfig` keys read: `customTheme`, `theme`.

### Message types the iframe handles

| Type | Registered in |
| --- | --- |
| `ADD_COBROWSE_SCRIPT` | `hooks/HELLO/eventHandlers/embeddingScript/embeddingScriptEventHandler.ts` |
| `ADD_USER_EVENT_SEGMENTO` | `hooks/HELLO/eventHandlers/embeddingScript/embeddingScriptEventHandler.ts` |
| `CHATBOT_CLOSE` | `hooks/HELLO/eventHandlers/embeddingScript/embeddingScriptEventHandler.ts` |
| `CHATBOT_OPEN` | `hooks/HELLO/eventHandlers/embeddingScript/embeddingScriptEventHandler.ts` |
| `GET_TICKET_UNREAD_COUNT` | `hooks/HELLO/eventHandlers/embeddingScript/embeddingScriptEventHandler.ts` |
| `OPEN_WITH_NOTIFICATION` | `hooks/HELLO/eventHandlers/embeddingScript/embeddingScriptEventHandler.ts` |
| `SEND_INITIAL_MESSAGE` | `hooks/HELLO/eventHandlers/embeddingScript/embeddingScriptEventHandler.ts` |
| `SET_VARIABLES_FOR_BOT` | `hooks/HELLO/eventHandlers/embeddingScript/embeddingScriptEventHandler.ts` |
| `SHOW_TICKET` | `hooks/HELLO/eventHandlers/embeddingScript/embeddingScriptEventHandler.ts` |
| `SHUTDOWN_CHATBOT` | `hooks/HELLO/eventHandlers/embeddingScript/embeddingScriptEventHandler.ts` |
| `STARTER_QUESTION_OPTION_CLICKED` | `hooks/HELLO/eventHandlers/embeddingScript/embeddingScriptEventHandler.ts` |
| `UPDATE_USER_DATA_SEGMENTO` | `hooks/HELLO/eventHandlers/embeddingScript/embeddingScriptEventHandler.ts` |
| `helloData` | `hooks/HELLO/eventHandlers/embeddingScript/embeddingScriptEventHandler.ts` |
| `helloRunTimeData` | `hooks/HELLO/eventHandlers/embeddingScript/embeddingScriptEventHandler.ts` |
| `parent-route-changed` | `hooks/HELLO/eventHandlers/embeddingScript/embeddingScriptEventHandler.ts` |

### Message types the iframe posts to the parent page

| Type | Posted from |
| --- | --- |
| `CLOSE_CHATBOT` | `app/error.tsx`, `components/Interface-Chatbot/ChatbotDrawer.tsx`, `components/Interface-Chatbot/ChatbotHeader.tsx` |
| `ENABLE_DOMAIN_TRACKING` | `components/Chatbot/hooks/useHelloEffects.ts` |
| `HIDE_STARTER_QUESTION` | `components/Chatbot/hooks/useHelloIntegration.ts` |
| `LAUNCHER_MESSAGE_PREVIEW` | `hooks/notifications/notificationSocketEventHandler.tsx` |
| `MINIMIZE_CHATBOT` | `components/Interface-Chatbot/ChatbotHeader.tsx` |
| `OPEN_CHATBOT` | `components/Chatbot/hooks/HelloVoiceService.ts`, `components/Chatbot/hooks/useHelloEffects.ts` |
| `PUSH_NOTIFICATION` | `hooks/notifications/notificationSocketEventHandler.tsx` |
| `RELOAD_PARENT` | `hooks/CORE/eventHandlers/localStorage/localStorageEventsHandler.ts` |
| `SET_BADGE_COUNT` | `components/Chatbot/hooks/useHelloEffects.ts`, `store/hello/helloReducer.ts` |
| `SHOW_STARTER_QUESTION` | `components/Chatbot/hooks/useHelloEffects.ts` |
| `TICKET_UNREAD_COUNT` | `hooks/HELLO/eventHandlers/embeddingScript/embeddingScriptEventHandler.ts` |
| `downloadAttachment` | `components/Interface-Chatbot/Messages/ImageWithFallback.tsx` |
| `hide_widget` | `components/Chatbot/hooks/useHelloEffects.ts` |
| `initializeHelloChat_failed` | `components/Chatbot/hooks/useHelloEffects.ts` |
| `interfaceLoaded` | `components/Chatbot-Wrapper/ChatbotWrapper.tsx` |
| `launch_widget` | `components/Chatbot/hooks/useHelloEffects.ts` |
| `setDataInLocal` | `components/Chatbot/hooks/useHelloEffects.ts`, `utils/utilities.js` |
| `uuid` | `components/Chatbot/hooks/useHelloEffects.ts` |
