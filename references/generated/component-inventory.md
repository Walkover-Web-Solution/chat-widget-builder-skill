<!-- GENERATED FILE. Do not edit by hand.
     Source: Walkover-Web-Solution/chat-widget@test (sourceHash f8410a43c86c3456, a hash of everything extracted from the source).
     Regenerate: npm run skill:sync -- --source <chat-widget checkout> -->

# Source inventory

What exists in the widget source, for reading how production works. It is a reading aid, not something to rebuild: the skill does not create or change UI. Do not reference a component, hook, action or utility that is not listed.

## Stack

- npm scripts: `dev` = `next dev --turbopack`; `build` = `next build`; `start` = `next start`; `lint` = `next lint`; `build:pages` = `npx @cloudflare/next-on-pages`; `preview` = `npm run pages:build && wrangler pages dev`; `deploy` = `npm run pages:build && wrangler pages deploy`.
- Dependencies: `@emotion/react@^11.14.0`, `@emotion/styled@^11.14.0`, `@mui/icons-material@^6.4.5`, `@mui/material@^6.4.5`, `@reduxjs/toolkit@^2.5.1`, `axios@^1.7.9`, `bson-objectid@^2.0.4`, `copy-to-clipboard@^3.3.3`, `dayjs@^1.11.13`, `frimousse@^0.3.0`, `linkify-html@^4.2.0`, `lodash.debounce@^4.0.8`, `lodash.isplainobject@^4.0.6`, `lucide-react@^0.474.0`, `msg91-webrtc-call@2.0.3-beta.13`, `next@15.1.6`, `react@^19.0.0`, `react-dom@^19.0.0`, `react-infinite-scroll-component@^6.1.0`, `react-markdown@^10.1.0`, `react-redux@^9.2.0`, `react-syntax-highlighter@^15.6.1`, `redux@^5.0.1`, `redux-persist@^6.0.0`, `redux-state-sync@^3.1.4`, `remark-gfm@^4.0.1`, `socket.io-client@^4.8.1`, `uuid@^12.0.0`.

## Routes

| Route | File |
| --- | --- |
| `/chatbot/[chatbotId]` | `app/chatbot/[chatbotId]/page.tsx` |
| `/chatbot` | `app/chatbot/page.tsx` |
| `/` | `app/page.tsx` |

## Components

| File | Exports |
| --- | --- |
| `components/AppWrapper.tsx` | `AppWrapper`, `ThemeContext` |
| `components/Chatbot-Wrapper/ChatbotWrapper.tsx` | `ChatContext` |
| `components/Chatbot/Chatbot.tsx` | (none named) |
| `components/FormComponent.tsx` | (none named) |
| `components/Hello/AppleInteractiveMessage.tsx` | `APPLE_INTERACTIVE_TYPES`, `AppleInteractiveMessage`, `detectAppleInteractiveType`, `getAppleFeatureData`, `getAppleInteractiveData`, `getAppleInteractivePreviewText`, `isSelfContainedAppleMessage` |
| `components/Hello/RenderHelloAttachmentMessage.tsx` | `RenderHelloAttachmentMessage` |
| `components/Hello/RenderHelloFeedbackMessage.tsx` | (none named) |
| `components/Hello/RenderHelloInteractiveMessage.tsx` | `RenderHelloInteractiveMessage` |
| `components/Hello/RenderHelloVedioCallMessage.tsx` | `RenderHelloVedioCallMessage` |
| `components/Hello/callUI.tsx` | `CallUI` |
| `components/Interface-Chatbot/CallButton.tsx` | (none named) |
| `components/Interface-Chatbot/ChatbotDrawer.tsx` | (none named) |
| `components/Interface-Chatbot/ChatbotHeader.tsx` | (none named) |
| `components/Interface-Chatbot/ChatbotTextField.tsx` | (none named) |
| `components/Interface-Chatbot/EmojiSelector.tsx` | `EmojiSelector` |
| `components/Interface-Chatbot/Interface-Markdown/CodeBlock.tsx` | `CodeBlock` |
| `components/Interface-Chatbot/Interface-Markdown/InterfaceMarkdown.tsx` | `InterfaceMarkdown` |
| `components/Interface-Chatbot/Interface-Markdown/MarkdownUtitily.tsx` | `Anchor`, `Code` |
| `components/Interface-Chatbot/InterfaceChatbot.tsx` | `MessageContext` |
| `components/Interface-Chatbot/Messages/DateGroup.tsx` | `DateGroup` |
| `components/Interface-Chatbot/Messages/HumanOrBotMessage.tsx` | `HumanOrBotMessageCard` |
| `components/Interface-Chatbot/Messages/ImageWithFallback.tsx` | `ImageWithFallback` |
| `components/Interface-Chatbot/Messages/Message.tsx` | (none named) |
| `components/Interface-Chatbot/Messages/MessageList.tsx` | (none named) |
| `components/Interface-Chatbot/Messages/MessageTime.tsx` | `MessageTime` |
| `components/Interface-Chatbot/Messages/ReadMoreText.tsx` | (none named) |
| `components/Interface-Chatbot/Messages/RepliedMessage.tsx` | (none named) |
| `components/Interface-Chatbot/Messages/UserMessage.tsx` | (none named) |
| `components/Interface-Chatbot/Messages/VoiceCallMessage.tsx` | `VoiceCallMessage` |
| `components/Interface-Chatbot/MoveToDownButton.tsx` | `MoveToDownButton` |
| `components/Interface-Chatbot/NotificationPage.tsx` | (none named) |
| `components/Interface-Chatbot/QuickActionsMenu.tsx` | `QuickActionsMenu` |
| `components/Interface-Chatbot/ReplyPreview.tsx` | `ReplyPreview` |
| `components/Interface-Chatbot/contexts/ReplyContext.tsx` | `ReplyProvider`, `useReplyContext` |

## Hooks

| File | Exports |
| --- | --- |
| `components/Chatbot/hooks/HelloVoiceService.ts` | `helloVoiceService` |
| `components/Chatbot/hooks/useCallUI.ts` | `useCallUI` |
| `components/Chatbot/hooks/useChatActions.ts` | `useChatActions` |
| `components/Chatbot/hooks/useColor.ts` | `useColor` |
| `components/Chatbot/hooks/useHelloEffects.ts` | `useHelloEffects` |
| `components/Chatbot/hooks/useHelloIntegration.ts` | `useFetchChannels`, `useFetchHelloPreviousHistory`, `useGetMoreHelloChats`, `useHelloContext`, `useHelloMessages`, `useHelloTimeout`, `useOnSendHello`, `useSendMessageToHello` |
| `components/Chatbot/hooks/useReduxEffects.ts` | `useReduxEffects` |
| `components/Chatbot/hooks/useReduxManagement.ts` | `useReduxStateManagement` |
| `components/Chatbot/hooks/useScreenSize.ts` | `useScreenSize` |
| `components/Chatbot/hooks/useTabData.ts` | `useTabData` |
| `components/Chatbot/hooks/useTabVisibility.ts` | `useTabVisibility` |
| `hooks/CORE/eventHandlers/embeddingScript/embeddingScriptEventHandler.ts` | `useEmbeddingScriptEventHandler` |
| `hooks/CORE/eventHandlers/localStorage/localStorageEventsHandler.ts` | `useLocalStorageEventHandler` |
| `hooks/HELLO/eventHandlers/embeddingScript/embeddingScriptEventHandler.ts` | `useHandleHelloEmbeddingScriptEvents` |
| `hooks/HELLO/eventHandlers/localStorage/localStorageEventsHandler.ts` | `useHelloLocalStorageEventHandlers` |
| `hooks/coBrowser/CBManger.ts` | `CBManger` |
| `hooks/notifications/notificationSocket.ts` | `useNotificationSocket` |
| `hooks/notifications/notificationSocketEventHandler.tsx` | `useNotificationSocketEventHandler` |
| `hooks/notifications/notificationSocketManager.ts` | `socketManager` |
| `hooks/socket.js` | `useSocket` |
| `hooks/socketEventEmitter.ts` | `useTypingStatus` |
| `hooks/socketEventHandler.ts` | `useSocketEvents` |
| `hooks/socketManager.js` | `socketManager` |
| `hooks/useTimeUpdate.js` | `useTimeUpdate` |

## Store (Redux Toolkit + Saga)

| File | Exports |
| --- | --- |
| `store/appInfo/appInfoReducer.ts` | `initialState`, `reducers` |
| `store/appInfo/appInfoSlice.ts` | `resetAppInfoReducer`, `setDataInAppInfoReducer` |
| `store/chat/chatReducerV2.ts` | `chatReducerV2`, `initialChatState` |
| `store/chat/chatSlice.ts` | `addNotification`, `moveThreadMessages`, `removeNotification`, `setChatsLoading`, `setData`, `setHelloEventMessage`, `setImages`, `setInitialMessages`, `setLoading`, `setNewMessage`, `setNotifications`, `setOpenHelloForm`, `setPaginateMessages`, `setSubThreadId`, `setToggleDrawer`, `setTyping`, `updateHelloMessage` |
| `store/combineReducer.js` | `rootReducer` |
| `store/draftData/draftDataSlice.ts` | `resetDraftDataReducer`, `setDataInDraftReducer`, `setVariablesForHelloBot` |
| `store/hello/helloReducer.ts` | `initialState`, `reducers` |
| `store/hello/helloSlice.ts` | `addChannel`, `changeChannelAssigned`, `moveChannelToTop`, `setAgentTeams`, `setChannel`, `setChannelBlockedStatus`, `setChannelClosedStatus`, `setChannelListData`, `setGreeting`, `setHelloClientInfo`, `setHelloConfig`, `setHelloKeysData`, `setJwtToken`, `setUnReadCount`, `setWidgetInfo` |
| `store/index.js` | `getInfoParametersFromUrl`, `initializeStore`, `persistor`, `store` |
| `store/useTypedHooks.ts` | `useAppDispatch`, `useAppSelector` |

## Utilities

| File | Exports |
| --- | --- |
| `hoc/addUrlDataHoc.tsx` | `addUrlDataHoc` |
| `hoc/theme.js` | `generateTheme` |
| `utils/ChatbotUtility.ts` | `GetSessionStorageData`, `SetSessionStorage` |
| `utils/appUtility.js` | `CustomSuspense`, `supportsLookbehind` |
| `utils/dataConvertWrappers/makeGenericDataFormatUtility.tsx` | (none named) |
| `utils/deepCheckSelector.ts` | `isEqual`, `useCustomSelector` |
| `utils/emitEventsToParent/emitEventsToParent.tsx` | `emitEventToParent` |
| `utils/enums.ts` | `PAGE_SIZE` |
| `utils/helloInterceptor.ts` | `axios` |
| `utils/middlewareExperiments.ts` | `mwSend`, `mwVariant` |
| `utils/preSubscribedChannels.ts` | `consumePreSubscribed`, `markPreSubscribed` |
| `utils/readMore.ts` | `SHOW_MORE_FIELD`, `extractFullMessageText`, `hasMoreContent`, `readShowMore` |
| `utils/safeStorage.ts` | `safeLocalStorage`, `safeSessionStorage` |
| `utils/storageUtility.ts` | `STORAGE_OPTIONS`, `createNoopStorage`, `createWidgetScopedLocalStorage` |
| `utils/themeUtility.js` | `getGradientBackground`, `isColorLight`, `withAlpha` |
| `utils/utilities.js` | `cleanObject`, `extractSessionId`, `formatTime`, `generateChannelId`, `generateNewId`, `getLocalStorage`, `linkify`, `playMessageRecivedSound`, `removeFromLocalStorage`, `setLocalStorage`, `splitNumber`, `stripHtmlToText` |
